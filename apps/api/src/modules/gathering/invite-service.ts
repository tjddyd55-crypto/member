import { timingSafeEqual } from 'node:crypto';
import type { GatheringInvite, Prisma } from '@prisma/client';
import type { GatheringInviteCreated } from '@member/contracts';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { assertPermission, requireGroupMember } from './access.js';
import { writeGatheringAudit } from './audit.js';
import {
  DEFAULT_INVITE_HOURS,
  GatheringAuditAction,
  STABLE_INVITE_EXPIRES_AT,
} from './constants.js';
import {
  inviteLink,
  isStableGatheringInvite,
  randomToken,
  gatheringJoinCode,
  sha256,
  stableGatheringInviteToken,
} from './crypto.js';
import { lockGroup } from './locks.js';
import { toInviteView } from './presenters/group.js';

type InviteInput = {
  expiresInHours?: number;
  requiresApproval?: boolean;
  maxUses?: number | null;
  revokeInviteId?: string;
};

export async function createGatheringInvite(
  actorId: string,
  groupId: string,
  input: InviteInput,
): Promise<GatheringInviteCreated> {
  const access = await requireGroupMember(actorId, groupId);
  assertPermission(access, 'INVITE_MANAGE');
  const group = await prisma.gatheringGroup.findUnique({ where: { id: groupId } });
  if (!group) throw new AppError(404, 'GROUP_NOT_FOUND', '모임을 찾을 수 없습니다.');
  const token = randomToken(32);
  const invite = await prisma.$transaction((tx) =>
    insertInvite(tx, {
      actorId,
      groupId,
      token,
      input,
      fallbackApproval: group.inviteRequiresApproval,
    }),
  );
  return { invite: toInviteView(invite), token, link: inviteLink(token) };
}

async function insertInvite(
  tx: Prisma.TransactionClient,
  args: {
    actorId: string;
    groupId: string;
    token: string;
    input: InviteInput;
    fallbackApproval: boolean;
  },
) {
  if (args.input.revokeInviteId)
    await revokeInside(tx, args.groupId, args.input.revokeInviteId, args.actorId);
  const hours = args.input.expiresInHours ?? DEFAULT_INVITE_HOURS;
  const invite = await tx.gatheringInvite.create({
    data: {
      groupId: args.groupId,
      tokenHash: sha256(args.token),
      expiresAt: new Date(Date.now() + hours * 60 * 60 * 1000),
      requiresApproval: args.input.requiresApproval ?? args.fallbackApproval,
      maxUses: args.input.maxUses ?? null,
      createdByUserId: args.actorId,
    },
  });
  await writeGatheringAudit(tx, {
    groupId: args.groupId,
    actorUserId: args.actorId,
    action: GatheringAuditAction.INVITE_CREATE,
    targetType: 'GatheringInvite',
    targetId: invite.id,
  });
  return invite;
}

async function revokeInside(
  tx: Prisma.TransactionClient,
  groupId: string,
  inviteId: string,
  actorId: string,
) {
  const revoked = await tx.gatheringInvite.updateMany({
    where: { id: inviteId, groupId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (revoked.count !== 1) {
    throw new AppError(404, 'INVITE_NOT_FOUND', '폐기할 초대 링크를 찾을 수 없습니다.');
  }
  await writeGatheringAudit(tx, {
    groupId,
    actorUserId: actorId,
    action: GatheringAuditAction.INVITE_REVOKE,
    targetType: 'GatheringInvite',
    targetId: inviteId,
  });
}

function pickUsableStableInvite(
  invites: GatheringInvite[],
  now = Date.now(),
): GatheringInvite | null {
  for (const invite of invites) {
    if (!isStableGatheringInvite(invite)) continue;
    if (invite.revokedAt) continue;
    if (invite.expiresAt.getTime() <= now) continue;
    if (invite.maxUses != null && invite.useCount >= invite.maxUses) continue;
    return invite;
  }
  return null;
}

type InviteDb = Pick<typeof prisma, 'gatheringInvite'>;

async function findUsableStableInvite(groupId: string, client: InviteDb = prisma) {
  const invites = await client.gatheringInvite.findMany({
    where: { groupId },
    orderBy: { createdAt: 'desc' },
  });
  return pickUsableStableInvite(invites);
}

export async function getOrCreateGatheringInviteLink(actorId: string, groupId: string) {
  const access = await requireGroupMember(actorId, groupId);
  assertPermission(access, 'INVITE_MANAGE');
  const group = await prisma.gatheringGroup.findUnique({ where: { id: groupId } });
  if (!group) throw new AppError(404, 'GROUP_NOT_FOUND', '모임을 찾을 수 없습니다.');

  const existing = await findUsableStableInvite(groupId);
  if (existing) {
    return { url: inviteLink(stableGatheringInviteToken(existing.id)) };
  }

  const created = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    const again = await findUsableStableInvite(groupId, tx);
    if (again) return again;
    const placeholder = randomToken(32);
    const invite = await tx.gatheringInvite.create({
      data: {
        groupId,
        tokenHash: sha256(placeholder),
        expiresAt: STABLE_INVITE_EXPIRES_AT,
        requiresApproval: group.inviteRequiresApproval,
        maxUses: null,
        createdByUserId: actorId,
      },
    });
    const token = stableGatheringInviteToken(invite.id);
    const updated = await tx.gatheringInvite.update({
      where: { id: invite.id },
      data: { tokenHash: sha256(token) },
    });
    await writeGatheringAudit(tx, {
      groupId,
      actorUserId: actorId,
      action: GatheringAuditAction.INVITE_CREATE,
      targetType: 'GatheringInvite',
      targetId: invite.id,
    });
    return updated;
  });
  return { url: inviteLink(stableGatheringInviteToken(created.id)) };
}

export async function listGatheringInvites(actorId: string, groupId: string) {
  const access = await requireGroupMember(actorId, groupId);
  assertPermission(access, 'INVITE_MANAGE');
  const invites = await prisma.gatheringInvite.findMany({
    where: { groupId },
    orderBy: { createdAt: 'desc' },
  });
  return invites.map(toInviteView);
}

export async function revokeGatheringInvite(actorId: string, groupId: string, inviteId: string) {
  const access = await requireGroupMember(actorId, groupId);
  assertPermission(access, 'INVITE_MANAGE');
  await prisma.$transaction((tx) => revokeInside(tx, groupId, inviteId, actorId));
  return { ok: true as const };
}

export async function previewGatheringInvite(token: string) {
  const invite = await loadUsableInvite(token);
  const group = await prisma.gatheringGroup.findUnique({ where: { id: invite.groupId } });
  if (!group) throw new AppError(400, 'INVITE_INVALID', '초대 링크가 유효하지 않습니다.');
  return {
    groupName: group.name,
    requiresApproval: effectiveInviteRequiresApproval(invite, group),
    expiresAt: invite.expiresAt.toISOString(),
  };
}

/** Stable one-tap links follow the group's current approval setting; legacy invites keep their snapshot. */
export function effectiveInviteRequiresApproval(
  invite: { id: string; tokenHash: string; requiresApproval: boolean },
  group: { inviteRequiresApproval: boolean },
) {
  return isStableGatheringInvite(invite) ? group.inviteRequiresApproval : invite.requiresApproval;
}

export async function loadUsableInvite(token: string) {
  const invite = await prisma.gatheringInvite.findUnique({ where: { tokenHash: sha256(token) } });
  assertInviteUsable(invite);
  return invite;
}

export function assertInviteUsable(
  invite: GatheringInvite | null,
): asserts invite is GatheringInvite {
  if (!invite) throw new AppError(400, 'INVITE_INVALID', '초대 링크가 유효하지 않습니다.');
  if (invite.revokedAt) throw new AppError(400, 'INVITE_REVOKED', '폐기된 초대 링크입니다.');
  if (invite.expiresAt.getTime() <= Date.now()) {
    throw new AppError(400, 'INVITE_EXPIRED', '만료된 초대 링크입니다.');
  }
  if (invite.maxUses != null && invite.useCount >= invite.maxUses) {
    throw new AppError(400, 'INVITE_EXHAUSTED', '초대 인원을 모두 사용했습니다.');
  }
}

export async function resolveGatheringCode(code: string) {
  const invalid = () => new AppError(400, 'INVITE_INVALID', '모임 코드를 확인하거나 새 초대를 요청해 주세요.');
  if (!/^[A-F0-9]{4}(-[A-F0-9]{4}){3}$/.test(code)) throw invalid();
  const candidates = await prisma.gatheringInvite.findMany({
    where: {
      tokenHash: { startsWith: code.slice(0, 4).toLowerCase() },
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    take: 65,
  });
  if (candidates.length > 64) throw invalid();
  const matches = candidates.filter((item) =>
    isStableGatheringInvite(item) && timingSafeEqual(
      Buffer.from(gatheringJoinCode(stableGatheringInviteToken(item.id))),
      Buffer.from(code),
    ),
  );
  const invite = matches[0];
  if (matches.length !== 1 || !invite) throw invalid();
  assertInviteUsable(invite);
  return { token: stableGatheringInviteToken(invite.id) };
}
