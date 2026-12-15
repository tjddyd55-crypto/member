import { randomUUID, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { assertPermission, requireGroupMember } from './access.js';
import { assertGatheringWritable } from './entitlement.js';
import { requireGatheringUserId } from './http.js';

// STEP14 INV-C: JCI → GLOBAL INVITATION 파트너 launch 토큰.
// 토큰은 로그에 남기지 않는다. 파트너 비밀·GI base URL 이 없으면 비활성(503).

export const GI_TEMPLATE_ID = 'ORGANIZATION_02_JCI';
const ISSUER = 'jci-korea';
const AUDIENCE = 'global-invitation';
const LAUNCH_TTL_SECONDS = 300;

type PartnerConfig = { secret: string; baseUrl: string | null };

export function partnerConfig(): PartnerConfig | null {
  const secret = process.env.GI_PARTNER_LAUNCH_SECRET?.trim();
  if (!secret || secret.length < 32) return null;
  const baseUrl = process.env.GI_PARTNER_BASE_URL?.trim().replace(/\/+$/, '') || null;
  return { secret, baseUrl };
}

function requirePartner(): PartnerConfig {
  const cfg = partnerConfig();
  if (!cfg) {
    throw new AppError(503, 'GI_PARTNER_NOT_CONFIGURED', 'GLOBAL INVITATION 연동이 아직 설정되지 않았습니다.');
  }
  return cfg;
}

export type LaunchPrefill = {
  groupName: string;
  title: string | null;
  startsAt: string | null;
  endsAt: string | null;
  place: string | null;
  description: string | null;
};

export type LaunchClaims = {
  iss: string;
  aud: string;
  sub: string;
  jti: string;
  groupId: string;
  eventId: string | null;
  invitationId: string;
  scope: 'invitation:create' | 'invitation:edit';
  templateId: string;
  free: true;
  prefill: LaunchPrefill;
};

const launchBody = z
  .object({
    eventId: z.string().min(1).optional(),
    invitationId: z.string().min(1).optional(),
  })
  .strict();

async function buildPrefill(groupId: string, eventId: string | null): Promise<LaunchPrefill> {
  const group = await prisma.gatheringGroup.findUnique({ where: { id: groupId }, select: { name: true } });
  if (!group) throw new AppError(404, 'GROUP_NOT_FOUND', '모임을 찾을 수 없습니다.');
  const base: LaunchPrefill = {
    groupName: group.name,
    title: null,
    startsAt: null,
    endsAt: null,
    place: null,
    description: null,
  };
  if (!eventId) return base;
  const event = await prisma.gatheringEvent.findFirst({
    where: { id: eventId, groupId, deletedAt: null },
    select: { title: true, startsAt: true, endsAt: true, place: true, description: true },
  });
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', '행사를 찾을 수 없습니다.');
  return {
    ...base,
    title: event.title,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt?.toISOString() ?? null,
    place: event.place,
    description: event.description,
  };
}

export async function createInvitationLaunch(actorId: string, groupId: string, rawBody: unknown) {
  const cfg = requirePartner();
  const body = launchBody.parse(rawBody ?? {});
  const access = await requireGroupMember(actorId, groupId);
  assertPermission(access, 'INVITE_MANAGE');
  await assertGatheringWritable(prisma, groupId);

  let invitationId: string;
  let eventId: string | null = body.eventId ?? null;
  let scope: LaunchClaims['scope'] = 'invitation:create';

  if (body.invitationId) {
    const existing = await prisma.gatheringInvitation.findFirst({
      where: { id: body.invitationId, groupId },
      select: { id: true, eventId: true, status: true },
    });
    if (!existing) throw new AppError(404, 'INVITATION_NOT_FOUND', '초대장을 찾을 수 없습니다.');
    if (existing.status === 'ARCHIVED') throw new AppError(409, 'INVITATION_ARCHIVED', '보관된 초대장입니다.');
    if (body.eventId && existing.eventId && body.eventId !== existing.eventId) {
      throw new AppError(409, 'INVITATION_EVENT_MISMATCH', '초대장이 다른 행사에 연결되어 있습니다.');
    }
    invitationId = existing.id;
    eventId = body.eventId ?? existing.eventId;
    if (body.eventId && !existing.eventId) {
      await buildPrefill(groupId, body.eventId);
      await prisma.gatheringInvitation.update({ where: { id: existing.id }, data: { eventId: body.eventId } });
    }
    scope = 'invitation:edit';
  } else {
    invitationId = '';
  }

  const prefill = await buildPrefill(groupId, eventId);

  if (!invitationId) {
    const created = await prisma.gatheringInvitation.create({
      data: {
        groupId,
        eventId,
        authorUserId: actorId,
        title: prefill.title,
        operatingYear: new Date(Date.now() + 9 * 3600_000).getUTCFullYear(),
      },
      select: { id: true },
    });
    invitationId = created.id;
  }

  const jti = randomUUID();
  const expiresAt = new Date(Date.now() + LAUNCH_TTL_SECONDS * 1000);
  await prisma.gatheringInvitationLaunch.create({
    data: { jti, groupId, eventId, userId: actorId, invitationId, scope, expiresAt },
  });
  await prisma.gatheringAuditLog.create({
    data: {
      groupId,
      actorUserId: actorId,
      action: 'GATHERING_INVITATION_LAUNCH',
      targetType: 'GatheringInvitation',
      targetId: invitationId,
      metaJson: JSON.stringify({ scope, eventId }),
    },
  });

  const claims: Omit<LaunchClaims, 'iss' | 'aud'> = {
    sub: actorId,
    jti,
    groupId,
    eventId,
    invitationId,
    scope,
    templateId: GI_TEMPLATE_ID,
    free: true,
    prefill,
  };
  const token = jwt.sign(claims, cfg.secret, {
    algorithm: 'HS256',
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: LAUNCH_TTL_SECONDS,
  });

  return {
    token,
    expiresAt: expiresAt.toISOString(),
    launchUrl: cfg.baseUrl ? cfg.baseUrl + '/partner/jci' : null,
    templateId: GI_TEMPLATE_ID,
    invitationId,
    scope,
    prefill,
    free: true as const,
  };
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** GI 서버가 호출하는 1회용 토큰 교환. 파트너 비밀 헤더 필요. */
export async function consumeInvitationLaunch(partnerHeader: string | undefined, rawBody: unknown) {
  const cfg = requirePartner();
  if (!partnerHeader || !safeEqual(partnerHeader, cfg.secret)) {
    throw new AppError(401, 'GI_PARTNER_UNAUTHORIZED', '파트너 인증에 실패했습니다.');
  }
  const { token } = z.object({ token: z.string().min(20).max(32000) }).strict().parse(rawBody ?? {});
  let claims: LaunchClaims;
  try {
    claims = jwt.verify(token, cfg.secret, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    }) as LaunchClaims;
  } catch {
    throw new AppError(401, 'GI_LAUNCH_INVALID', '유효하지 않거나 만료된 진입 토큰입니다.');
  }
  const now = new Date();
  const updated = await prisma.gatheringInvitationLaunch.updateMany({
    where: { jti: claims.jti, consumedAt: null, expiresAt: { gt: now } },
    data: { consumedAt: now },
  });
  if (updated.count !== 1) {
    throw new AppError(401, 'GI_LAUNCH_USED', '이미 사용되었거나 만료된 진입 토큰입니다.');
  }
  return {
    jciUserId: claims.sub,
    groupId: claims.groupId,
    eventId: claims.eventId ?? null,
    invitationId: claims.invitationId,
    scope: claims.scope,
    templateId: claims.templateId,
    free: true as const,
    prefill: claims.prefill,
  };
}

function toInvitationView(row: {
  id: string;
  groupId: string;
  eventId: string | null;
  authorUserId: string;
  giInvitationId: string | null;
  title: string | null;
  publicUrl: string | null;
  status: string;
  operatingYear: number | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listGroupInvitations(actorId: string, groupId: string, eventId?: string) {
  const access = await requireGroupMember(actorId, groupId, 'read');
  assertPermission(access, 'INVITE_MANAGE');
  const rows = await prisma.gatheringInvitation.findMany({
    where: { groupId, ...(eventId ? { eventId } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return { items: rows.map(toInvitationView) };
}

export async function getGroupInvitation(actorId: string, groupId: string, invitationId: string) {
  const access = await requireGroupMember(actorId, groupId, 'read');
  assertPermission(access, 'INVITE_MANAGE');
  const row = await prisma.gatheringInvitation.findFirst({ where: { id: invitationId, groupId } });
  if (!row) throw new AppError(404, 'INVITATION_NOT_FOUND', '초대장을 찾을 수 없습니다.');
  return { invitation: toInvitationView(row) };
}

export const gatheringInvitationRoutes: FastifyPluginAsync = async (app) => {
  const auth = { preHandler: [app.authenticateGathering] };
  const groupParams = z.object({ groupId: z.string().min(1) });

  app.post('/api/gathering/groups/:groupId/invitations/launch', auth, async (request) => {
    const { groupId } = groupParams.parse(request.params);
    return createInvitationLaunch(requireGatheringUserId(request), groupId, request.body);
  });

  app.get('/api/gathering/groups/:groupId/invitations', auth, async (request) => {
    const { groupId } = groupParams.parse(request.params);
    const q = z.object({ eventId: z.string().min(1).optional() }).parse(request.query);
    return listGroupInvitations(requireGatheringUserId(request), groupId, q.eventId);
  });

  app.get('/api/gathering/groups/:groupId/invitations/:invitationId', auth, async (request) => {
    const { groupId, invitationId } = z
      .object({ groupId: z.string().min(1), invitationId: z.string().min(1) })
      .parse(request.params);
    return getGroupInvitation(requireGatheringUserId(request), groupId, invitationId);
  });

  app.post('/api/integrations/global-invitation/launch/consume', async (request) => {
    const header = request.headers['x-gi-partner-secret'];
    return consumeInvitationLaunch(typeof header === 'string' ? header : undefined, request.body);
  });
};
