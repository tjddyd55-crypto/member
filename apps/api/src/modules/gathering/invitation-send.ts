import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { assertPermission, requireGroupMember, type GroupAccess } from './access.js';
import { assertGatheringWritable } from './entitlement.js';
import { requireGatheringUserId } from './http.js';
import { partnerConfig } from './invitation-partner.js';
import {
  giGetPublicLink,
  giGroupStorage,
  giPartnerApiConfig,
  giRegisterRecipients,
  giRevokeRecipient,
  requireGiPartnerApi,
  safeEqualSecret,
} from './invitation-gi-api.js';
import { getInvitationSmsAdapter } from './invitation-sms-adapter.js';
import { shouldApplyRsvpRevision, verifyGiWebhookSignature } from './invitation-rsvp-verify.js';

function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `****${digits.slice(-4)}`;
}

function memberDisplayName(row: {
  userId: string | null;
  manualDisplayName: string | null;
  user: { phone: string | null; gatheringProfile: { displayName: string } | null; status?: string } | null;
}): string {
  if (row.userId === null) return row.manualDisplayName ?? '이름 없음';
  return (
    row.user?.gatheringProfile?.displayName ?? (row.user?.status === 'DELETED' ? '탈퇴한 회원' : '이름 없음')
  );
}

function memberPhone(row: {
  userId: string | null;
  manualPhone: string | null;
  user: { phone: string | null } | null;
}): string | null {
  return row.userId === null ? row.manualPhone : (row.user?.phone ?? null);
}

async function requireInvitation(groupId: string, invitationId: string) {
  const row = await prisma.gatheringInvitation.findFirst({ where: { id: invitationId, groupId } });
  if (!row) throw new AppError(404, 'INVITATION_NOT_FOUND', '초대장을 찾을 수 없습니다.');
  if (row.status === 'ARCHIVED') throw new AppError(409, 'INVITATION_ARCHIVED', '보관된 초대장입니다.');
  return row;
}

function assertInviteManage(access: GroupAccess) {
  assertPermission(access, 'INVITE_MANAGE');
}

function assertInviteManageOrGroupSettings(access: GroupAccess) {
  if (access.permissions.includes('INVITE_MANAGE') || access.permissions.includes('GROUP_SETTINGS')) return;
  throw new AppError(403, 'FORBIDDEN', '이 모임에서 해당 작업을 할 권한이 없습니다.');
}

/// STEP14: GI 파트너 공개 링크 조회로 publicUrl이 비어 있으면 자동 저장한다. 기존(수동) 값은 덮어쓰지 않는다.
async function autoSyncPublicUrl<T extends { id: string; publicUrl: string | null; status: string }>(invitation: T): Promise<T> {
  if (invitation.publicUrl?.trim()) return invitation;
  const cfg = giPartnerApiConfig();
  if (!cfg?.publicBaseUrl) return invitation;
  let link;
  try {
    link = await giGetPublicLink(cfg, invitation.id);
  } catch {
    return invitation;
  }
  if (!link?.published || !link.sharePath) return invitation;
  let candidate: string;
  try {
    candidate = validatePublicUrlInput(cfg.publicBaseUrl + link.sharePath);
  } catch {
    return invitation;
  }
  const publish = invitation.status === 'DRAFT' || invitation.status === 'LINKED';
  const res = await prisma.gatheringInvitation.updateMany({
    where: { id: invitation.id, OR: [{ publicUrl: null }, { publicUrl: '' }] },
    data: { publicUrl: candidate, ...(publish ? { status: 'PUBLISHED' as const } : {}) },
  });
  if (res.count === 0) {
    const fresh = await prisma.gatheringInvitation.findUnique({ where: { id: invitation.id } });
    return (fresh as unknown as T) ?? invitation;
  }
  return { ...invitation, publicUrl: candidate, status: publish ? 'PUBLISHED' : invitation.status };
}

function appendTokenToPublicUrl(publicUrl: string, token: string): string {
  const url = new URL(publicUrl);
  url.searchParams.set('t', token);
  return url.toString();
}

function validatePublicUrlInput(publicUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(publicUrl);
  } catch {
    throw new AppError(400, 'INVALID_PUBLIC_URL', '공개 링크 형식이 올바르지 않습니다.');
  }
  if (parsed.protocol !== 'https:') {
    throw new AppError(400, 'INVALID_PUBLIC_URL', 'https 링크만 저장할 수 있습니다.');
  }
  const base = partnerConfig()?.baseUrl?.replace(/\/+$/, '');
  if (!base) {
    throw new AppError(503, 'GI_PARTNER_NOT_CONFIGURED', 'GLOBAL INVITATION 연동이 아직 설정되지 않았습니다.');
  }
  const allowedHost = new URL(base).host;
  if (parsed.host !== allowedHost) {
    throw new AppError(400, 'INVALID_PUBLIC_URL', '허용되지 않은 초대장 호스트입니다.');
  }
  return parsed.toString();
}

const inviteParams = z.object({
  groupId: z.string().min(1),
  invitationId: z.string().min(1),
});

const recipientParams = inviteParams.extend({ recipientId: z.string().min(1) });

export async function listRecipientCandidates(actorId: string, groupId: string, invitationId: string) {
  const access = await requireGroupMember(actorId, groupId, 'read');
  assertInviteManage(access);
  await requireInvitation(groupId, invitationId);
  const rows = await prisma.gatheringMembership.findMany({
    where: { groupId, status: 'ACTIVE' },
    include: {
      user: { select: { phone: true, status: true, gatheringProfile: { select: { displayName: true } } } },
    },
    orderBy: { approvedAt: 'asc' },
  });
  return {
    items: rows.map((row) => {
      const phone = memberPhone(row);
      return {
        membershipId: row.id,
        displayName: memberDisplayName(row),
        phoneMasked: maskPhone(phone),
        hasPhone: Boolean(phone?.trim()),
      };
    }),
  };
}

const addRecipientsBody = z
  .object({
    all: z.literal(true).optional(),
    membershipIds: z.array(z.string().min(1)).optional(),
    externals: z.array(z.object({ name: z.string().trim().min(1).max(80) }).strict()).optional(),
  })
  .strict();

export async function addInvitationRecipients(actorId: string, groupId: string, invitationId: string, raw: unknown) {
  const access = await requireGroupMember(actorId, groupId);
  assertInviteManage(access);
  await assertGatheringWritable(prisma, groupId);
  await requireInvitation(groupId, invitationId);
  const body = addRecipientsBody.parse(raw ?? {});

  let membershipIds = body.membershipIds ?? [];
  if (body.all) {
    const approved = await prisma.gatheringMembership.findMany({
      where: { groupId, status: 'ACTIVE' },
      select: { id: true },
    });
    membershipIds = approved.map((m) => m.id);
  }

  const created: string[] = [];
  for (const membershipId of membershipIds) {
    const member = await prisma.gatheringMembership.findFirst({
      where: { id: membershipId, groupId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!member) continue;
    const existing = await prisma.gatheringInvitationRecipient.findFirst({
      where: { invitationId, membershipId },
      select: { id: true },
    });
    if (existing) continue;
    const row = await prisma.gatheringInvitationRecipient.create({
      data: {
        invitationId,
        groupId,
        membershipId,
        kind: 'MEMBER',
        createdByUserId: actorId,
      },
      select: { id: true },
    });
    created.push(row.id);
  }

  for (const ext of body.externals ?? []) {
    const dup = await prisma.gatheringInvitationRecipient.findFirst({
      where: { invitationId, kind: 'EXTERNAL', externalName: ext.name, revokedAt: null },
      select: { id: true },
    });
    if (dup) continue;
    const row = await prisma.gatheringInvitationRecipient.create({
      data: {
        invitationId,
        groupId,
        externalName: ext.name,
        kind: 'EXTERNAL',
        createdByUserId: actorId,
      },
      select: { id: true },
    });
    created.push(row.id);
  }

  return { createdCount: created.length, createdIds: created };
}

async function latestRsvpByRecipient(invitationId: string, recipientIds: string[]) {
  if (recipientIds.length === 0) return new Map<string, { attendance: string; guestCount: number }>();
  const rows = await prisma.gatheringInvitationRsvp.findMany({
    where: { invitationId, recipientId: { in: recipientIds } },
    orderBy: { revision: 'desc' },
    select: { recipientId: true, attendance: true, guestCount: true, revision: true },
  });
  const map = new Map<string, { attendance: string; guestCount: number }>();
  for (const row of rows) {
    if (!row.recipientId || map.has(row.recipientId)) continue;
    map.set(row.recipientId, { attendance: row.attendance, guestCount: row.guestCount });
  }
  return map;
}

export async function listInvitationRecipients(actorId: string, groupId: string, invitationId: string) {
  const access = await requireGroupMember(actorId, groupId, 'read');
  assertInviteManage(access);
  await requireInvitation(groupId, invitationId);
  const rows = await prisma.gatheringInvitationRecipient.findMany({
    where: { invitationId },
    orderBy: { createdAt: 'asc' },
    include: {
      membership: {
        include: {
          user: { select: { phone: true, status: true, gatheringProfile: { select: { displayName: true } } } },
        },
      },
    },
  });
  const rsvpMap = await latestRsvpByRecipient(
    invitationId,
    rows.map((r) => r.id),
  );
  return {
    items: rows.map((row) => {
      const rsvp = rsvpMap.get(row.id);
      const displayName =
        row.kind === 'EXTERNAL'
          ? (row.externalName ?? '외부인')
          : row.membership
            ? memberDisplayName(row.membership)
            : '회원';
      return {
        id: row.id,
        kind: row.kind,
        displayName,
        membershipId: row.membershipId,
        giRecipientId: row.giRecipientId,
        revokedAt: row.revokedAt?.toISOString() ?? null,
        tokenIssuedAt: row.tokenIssuedAt?.toISOString() ?? null,
        hasResponded: Boolean(rsvp),
        attendance: rsvp?.attendance ?? null,
        guestCount: rsvp?.guestCount ?? null,
        createdAt: row.createdAt.toISOString(),
      };
    }),
  };
}

export async function createRecipientLinks(actorId: string, groupId: string, invitationId: string) {
  const access = await requireGroupMember(actorId, groupId);
  assertInviteManage(access);
  await assertGatheringWritable(prisma, groupId);
  const invitation = await autoSyncPublicUrl(await requireInvitation(groupId, invitationId));
  if (!invitation.publicUrl?.trim()) {
    throw new AppError(409, 'INVITATION_NOT_PUBLISHED', '공개 링크가 있어야 수신자 링크를 만들 수 있습니다.');
  }
  const publicUrl = invitation.publicUrl.trim();
  const cfg = requireGiPartnerApi();
  const recipients = await prisma.gatheringInvitationRecipient.findMany({
    where: { invitationId, revokedAt: null },
    orderBy: { createdAt: 'asc' },
  });
  if (recipients.length === 0) {
    return { items: [] as Array<{ recipientId: string; link: string | null; skipped: string | null }> };
  }
  const payload = recipients.map((r) => ({
    recipientRef: r.id,
    kind: r.kind as 'MEMBER' | 'EXTERNAL',
  }));
  const upstream = await giRegisterRecipients(cfg, invitation.id, payload, true);
  const byRef = new Map(upstream.items.map((i) => [i.recipientRef, i]));
  const items: Array<{ recipientId: string; link: string | null; skipped: string | null }> = [];
  const now = new Date();
  for (const row of recipients) {
    const gi = byRef.get(row.id);
    if (!gi) {
      items.push({ recipientId: row.id, link: null, skipped: 'GI_MISSING' });
      continue;
    }
    await prisma.gatheringInvitationRecipient.update({
      where: { id: row.id },
      data: {
        giRecipientId: gi.recipientId,
        tokenIssuedAt: gi.token ? now : row.tokenIssuedAt,
      },
    });
    if (!gi.token) {
      items.push({ recipientId: row.id, link: null, skipped: 'NO_TOKEN' });
      continue;
    }
    items.push({
      recipientId: row.id,
      link: appendTokenToPublicUrl(publicUrl, gi.token),
      skipped: null,
    });
  }
  return { items };
}

export async function revokeInvitationRecipient(
  actorId: string,
  groupId: string,
  invitationId: string,
  recipientId: string,
) {
  const access = await requireGroupMember(actorId, groupId);
  assertInviteManage(access);
  await assertGatheringWritable(prisma, groupId);
  await requireInvitation(groupId, invitationId);
  const recipient = await prisma.gatheringInvitationRecipient.findFirst({
    where: { id: recipientId, invitationId, groupId },
  });
  if (!recipient) throw new AppError(404, 'RECIPIENT_NOT_FOUND', '수신자를 찾을 수 없습니다.');
  if (recipient.revokedAt) return { ok: true as const, alreadyRevoked: true };
  if (recipient.giRecipientId) {
    const cfg = requireGiPartnerApi();
    await giRevokeRecipient(cfg, recipient.giRecipientId);
  }
  await prisma.gatheringInvitationRecipient.update({
    where: { id: recipient.id },
    data: { revokedAt: new Date() },
  });
  return { ok: true as const, alreadyRevoked: false };
}

export async function getInvitationShare(actorId: string, groupId: string, invitationId: string) {
  const access = await requireGroupMember(actorId, groupId, 'read');
  assertInviteManage(access);
  const invitation = await autoSyncPublicUrl(await requireInvitation(groupId, invitationId));
  const publicUrl = invitation.publicUrl?.trim() || null;
  const shareText = publicUrl
    ? `모임 초대장을 확인해 주세요.\n${publicUrl}`
    : '아직 공개 링크가 없습니다. GLOBAL INVITATION에서 게시하거나 공개 링크를 붙여넣어 주세요.';
  return { publicUrl, shareText };
}

const shareLogBody = z.object({ channel: z.literal('LINK') }).strict();

export async function logInvitationShare(actorId: string, groupId: string, invitationId: string, raw: unknown) {
  const access = await requireGroupMember(actorId, groupId);
  assertInviteManage(access);
  await assertGatheringWritable(prisma, groupId);
  await requireInvitation(groupId, invitationId);
  shareLogBody.parse(raw ?? {});
  await prisma.gatheringInvitationSendLog.create({
    data: {
      invitationId,
      groupId,
      channel: 'LINK',
      recipientCount: 0,
      status: 'RECORDED',
      createdByUserId: actorId,
    },
  });
  return { ok: true as const };
}

const publicUrlBody = z.object({ publicUrl: z.string().trim().min(8).max(2048) }).strict();

export async function putInvitationPublicUrl(actorId: string, groupId: string, invitationId: string, raw: unknown) {
  const access = await requireGroupMember(actorId, groupId);
  assertInviteManage(access);
  await assertGatheringWritable(prisma, groupId);
  await requireInvitation(groupId, invitationId);
  const body = publicUrlBody.parse(raw ?? {});
  const normalized = validatePublicUrlInput(body.publicUrl);
  const updated = await prisma.gatheringInvitation.update({
    where: { id: invitationId },
    data: { publicUrl: normalized, status: 'PUBLISHED' },
    select: { publicUrl: true },
  });
  return { publicUrl: updated.publicUrl };
}

async function loadRecipientsForSms(groupId: string, invitationId: string, recipientIds: string[]) {
  return prisma.gatheringInvitationRecipient.findMany({
    where: { id: { in: recipientIds }, invitationId, groupId },
    include: {
      membership: {
        include: { user: { select: { phone: true } } },
      },
    },
  });
}

function recipientHasPhone(row: Awaited<ReturnType<typeof loadRecipientsForSms>>[number]): boolean {
  if (row.revokedAt) return false;
  if (row.kind === 'EXTERNAL') return false;
  if (!row.membership) return false;
  return Boolean(memberPhone(row.membership)?.trim());
}

export async function quoteInvitationSms(actorId: string, groupId: string, invitationId: string, raw: unknown) {
  const access = await requireGroupMember(actorId, groupId, 'read');
  assertInviteManage(access);
  await requireInvitation(groupId, invitationId);
  const body = z.object({ recipientIds: z.array(z.string().min(1)).min(1) }).strict().parse(raw ?? {});
  const adapter = getInvitationSmsAdapter();
  const rows = await loadRecipientsForSms(groupId, invitationId, body.recipientIds);
  const excluded: Array<{ recipientId: string; reason: string }> = [];
  let billableCount = 0;
  for (const id of body.recipientIds) {
    const row = rows.find((r) => r.id === id);
    if (!row) {
      excluded.push({ recipientId: id, reason: 'NOT_FOUND' });
      continue;
    }
    if (row.revokedAt) {
      excluded.push({ recipientId: id, reason: 'REVOKED' });
      continue;
    }
    if (!recipientHasPhone(row)) {
      excluded.push({ recipientId: id, reason: 'NO_PHONE' });
      continue;
    }
    billableCount += 1;
  }
  return {
    billableCount,
    excluded,
    estimatedCost: null,
    costNote: '문자 발송 비용은 통신사·건수 기준으로 별도 과금됩니다. 이 화면은 안내·견적용입니다.',
    provider: adapter.name,
  };
}

export async function sendInvitationSms(actorId: string, groupId: string, invitationId: string, raw: unknown) {
  const access = await requireGroupMember(actorId, groupId);
  assertInviteManage(access);
  await assertGatheringWritable(prisma, groupId);
  await requireInvitation(groupId, invitationId);
  const body = z
    .object({ recipientIds: z.array(z.string().min(1)).min(1), confirmed: z.literal(true) })
    .strict()
    .parse(raw ?? {});
  const adapter = getInvitationSmsAdapter();
  if (!adapter.enabled) {
    throw new AppError(503, 'SMS_DISABLED', '문자 발송이 비활성화되어 있습니다.');
  }
  const quote = await quoteInvitationSms(actorId, groupId, invitationId, { recipientIds: body.recipientIds });
  if (quote.billableCount === 0) {
    throw new AppError(400, 'SMS_NO_TARGETS', '발송 가능한 수신자가 없습니다.');
  }
  await adapter.send({ invitationId, recipientIds: body.recipientIds });
  await prisma.gatheringInvitationSendLog.create({
    data: {
      invitationId,
      groupId,
      channel: 'SMS_MOCK',
      recipientCount: quote.billableCount,
      status: 'MOCK_SENT',
      createdByUserId: actorId,
    },
  });
  return { status: 'MOCK_SENT' as const, billableCount: quote.billableCount, provider: adapter.name };
}

function computeRsvpSummary(
  rsvps: Array<{ attendance: string; source: string; recipientId: string | null }>,
  invitedRecipientCount: number,
) {
  let yes = 0;
  let no = 0;
  let maybe = 0;
  let publicResponded = 0;
  const invitedRecipientIds = new Set<string>();
  for (const row of rsvps) {
    if (row.attendance === 'yes') yes += 1;
    else if (row.attendance === 'no') no += 1;
    else maybe += 1;
    if (row.source === 'public') publicResponded += 1;
    else if (row.recipientId) invitedRecipientIds.add(row.recipientId);
  }
  const invitedResponded = invitedRecipientIds.size;
  const invitedPending = Math.max(0, invitedRecipientCount - invitedResponded);
  return { yes, no, maybe, invitedResponded, invitedPending, publicResponded };
}

export async function getInvitationRsvpSummary(actorId: string, groupId: string, invitationId: string) {
  const access = await requireGroupMember(actorId, groupId, 'read');
  assertInviteManage(access);
  await requireInvitation(groupId, invitationId);
  const [rsvps, invitedCount, latest] = await Promise.all([
    prisma.gatheringInvitationRsvp.findMany({
      where: { invitationId },
      select: { attendance: true, source: true, recipientId: true, updatedAt: true },
    }),
    prisma.gatheringInvitationRecipient.count({ where: { invitationId, revokedAt: null } }),
    prisma.gatheringInvitationRsvp.findFirst({
      where: { invitationId },
      orderBy: { updatedAt: 'desc' },
      select: { updatedAt: true },
    }),
  ]);
  const summary = computeRsvpSummary(
    rsvps.map((r) => ({ ...r, source: r.source })),
    invitedCount,
  );
  return { ...summary, updatedAt: latest?.updatedAt.toISOString() ?? null };
}

export async function getEventInvitationRsvpSummary(actorId: string, groupId: string, eventId: string) {
  const access = await requireGroupMember(actorId, groupId, 'read');
  assertInviteManage(access);
  const event = await prisma.gatheringEvent.findFirst({
    where: { id: eventId, groupId, deletedAt: null },
    select: { id: true },
  });
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', '행사를 찾을 수 없습니다.');
  const [rsvps, invitedCount, latest] = await Promise.all([
    prisma.gatheringInvitationRsvp.findMany({
      where: { groupId, eventId },
      select: { attendance: true, source: true, recipientId: true, updatedAt: true },
    }),
    prisma.gatheringInvitationRecipient.count({
      where: { groupId, invitation: { eventId }, revokedAt: null },
    }),
    prisma.gatheringInvitationRsvp.findFirst({
      where: { groupId, eventId },
      orderBy: { updatedAt: 'desc' },
      select: { updatedAt: true },
    }),
  ]);
  const summary = computeRsvpSummary(rsvps, invitedCount);
  return { ...summary, updatedAt: latest?.updatedAt.toISOString() ?? null };
}

export async function refreshInvitationStorage(actorId: string, groupId: string) {
  const access = await requireGroupMember(actorId, groupId);
  assertInviteManageOrGroupSettings(access);
  await assertGatheringWritable(prisma, groupId);
  const cfg = requireGiPartnerApi();
  const report = await giGroupStorage(cfg, groupId);
  const saved = await prisma.gatheringInvitationStorageReport.upsert({
    where: { groupId },
    create: {
      groupId,
      bytes: BigInt(report.bytes),
      fileCount: report.fileCount,
      reportedAt: new Date(report.reportedAt),
    },
    update: {
      bytes: BigInt(report.bytes),
      fileCount: report.fileCount,
      reportedAt: new Date(report.reportedAt),
    },
  });
  return {
    groupId,
    bytes: Number(saved.bytes),
    fileCount: saved.fileCount,
    reportedAt: saved.reportedAt.toISOString(),
  };
}

const rsvpWebhookBody = z
  .object({
    idempotencyKey: z.string().min(1).max(200),
    rsvpId: z.string().min(1),
    revision: z.number().int().nonnegative(),
    jciInvitationId: z.string().min(1),
    giInvitationId: z.string().min(1).optional(),
    groupId: z.string().min(1),
    eventId: z.string().min(1).nullable().optional(),
    recipientId: z.string().min(1).nullable().optional(),
    recipientRef: z.string().min(1).nullable().optional(),
    attendance: z.enum(['yes', 'no', 'maybe']),
    guestCount: z.number().int().nonnegative(),
    occurredAt: z.string().datetime(),
    source: z.enum(['recipient', 'public']),
  })
  .strict();

export async function handleGiRsvpWebhook(partnerHeader: string | undefined, signature: string | undefined, rawBody: string) {
  const cfg = partnerConfig();
  if (!cfg || !partnerHeader || !safeEqualSecret(partnerHeader, cfg.secret)) {
    throw new AppError(401, 'GI_PARTNER_UNAUTHORIZED', '파트너 인증에 실패했습니다.');
  }
  if (!verifyGiWebhookSignature(cfg.secret, rawBody, signature)) {
    throw new AppError(401, 'GI_SIGNATURE_INVALID', '웹훅 서명이 올바르지 않습니다.');
  }
  const parsed = rsvpWebhookBody.parse(JSON.parse(rawBody));
  const invitation = await prisma.gatheringInvitation.findFirst({
    where: { id: parsed.jciInvitationId },
    select: { id: true, groupId: true, eventId: true },
  });
  if (!invitation) throw new AppError(404, 'INVITATION_NOT_FOUND', '초대장을 찾을 수 없습니다.');
  if (invitation.groupId !== parsed.groupId) {
    throw new AppError(409, 'INVITATION_GROUP_MISMATCH', '단체 정보가 일치하지 않습니다.');
  }

  let recipientLocalId: string | null = null;
  if (parsed.recipientRef) {
    const recip = await prisma.gatheringInvitationRecipient.findFirst({
      where: { id: parsed.recipientRef, invitationId: invitation.id },
      select: { id: true },
    });
    recipientLocalId = recip?.id ?? null;
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.gatheringInvitationRsvpEvent.create({
        data: {
          idempotencyKey: parsed.idempotencyKey,
          giRsvpId: parsed.rsvpId,
          revision: parsed.revision,
        },
      });
      const existing = await tx.gatheringInvitationRsvp.findUnique({
        where: { giRsvpId: parsed.rsvpId },
        select: { revision: true },
      });
      if (!shouldApplyRsvpRevision(existing?.revision, parsed.revision)) return;
      const eventId = parsed.eventId ?? invitation.eventId;
      const data = {
        invitationId: invitation.id,
        groupId: invitation.groupId,
        eventId,
        recipientId: recipientLocalId,
        source: parsed.source,
        attendance: parsed.attendance,
        guestCount: parsed.guestCount,
        revision: parsed.revision,
        occurredAt: new Date(parsed.occurredAt),
      };
      await tx.gatheringInvitationRsvp.upsert({
        where: { giRsvpId: parsed.rsvpId },
        create: { giRsvpId: parsed.rsvpId, ...data },
        update: data,
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { ok: true as const, duplicate: true };
    }
    throw error;
  }
  return { ok: true as const, duplicate: false };
}

export const gatheringInvitationSendRoutes: FastifyPluginAsync = async (app) => {
  const auth = { preHandler: [app.authenticateGathering] };

  app.get('/api/gathering/groups/:groupId/invitations/:invitationId/recipients/candidates', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    return listRecipientCandidates(requireGatheringUserId(request), p.groupId, p.invitationId);
  });

  app.post('/api/gathering/groups/:groupId/invitations/:invitationId/recipients', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    return addInvitationRecipients(requireGatheringUserId(request), p.groupId, p.invitationId, request.body);
  });

  app.get('/api/gathering/groups/:groupId/invitations/:invitationId/recipients', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    return listInvitationRecipients(requireGatheringUserId(request), p.groupId, p.invitationId);
  });

  app.post('/api/gathering/groups/:groupId/invitations/:invitationId/recipients/links', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    return createRecipientLinks(requireGatheringUserId(request), p.groupId, p.invitationId);
  });

  app.post('/api/gathering/groups/:groupId/invitations/:invitationId/recipients/:recipientId/revoke', auth, async (request) => {
    const p = recipientParams.parse(request.params);
    return revokeInvitationRecipient(requireGatheringUserId(request), p.groupId, p.invitationId, p.recipientId);
  });

  app.get('/api/gathering/groups/:groupId/invitations/:invitationId/share', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    return getInvitationShare(requireGatheringUserId(request), p.groupId, p.invitationId);
  });

  app.post('/api/gathering/groups/:groupId/invitations/:invitationId/share/log', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    return logInvitationShare(requireGatheringUserId(request), p.groupId, p.invitationId, request.body);
  });

  app.post('/api/gathering/groups/:groupId/invitations/:invitationId/public-url/sync', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    const actorId = requireGatheringUserId(request);
    const access = await requireGroupMember(actorId, p.groupId);
    assertInviteManage(access);
    await assertGatheringWritable(prisma, p.groupId);
    const invitation = await autoSyncPublicUrl(await requireInvitation(p.groupId, p.invitationId));
    return { publicUrl: invitation.publicUrl?.trim() || null };
  });

  app.put('/api/gathering/groups/:groupId/invitations/:invitationId/public-url', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    return putInvitationPublicUrl(requireGatheringUserId(request), p.groupId, p.invitationId, request.body);
  });

  app.post('/api/gathering/groups/:groupId/invitations/:invitationId/sms/quote', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    return quoteInvitationSms(requireGatheringUserId(request), p.groupId, p.invitationId, request.body);
  });

  app.post('/api/gathering/groups/:groupId/invitations/:invitationId/sms/send', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    return sendInvitationSms(requireGatheringUserId(request), p.groupId, p.invitationId, request.body);
  });

  app.get('/api/gathering/groups/:groupId/invitations/:invitationId/rsvp-summary', auth, async (request) => {
    const p = inviteParams.parse(request.params);
    return getInvitationRsvpSummary(requireGatheringUserId(request), p.groupId, p.invitationId);
  });

  app.get('/api/gathering/groups/:groupId/events/:eventId/invitation-rsvp-summary', auth, async (request) => {
    const { groupId, eventId } = z.object({ groupId: z.string().min(1), eventId: z.string().min(1) }).parse(request.params);
    return getEventInvitationRsvpSummary(requireGatheringUserId(request), groupId, eventId);
  });

  app.post('/api/gathering/groups/:groupId/invitations/storage/refresh', auth, async (request) => {
    const { groupId } = z.object({ groupId: z.string().min(1) }).parse(request.params);
    return refreshInvitationStorage(requireGatheringUserId(request), groupId);
  });
};