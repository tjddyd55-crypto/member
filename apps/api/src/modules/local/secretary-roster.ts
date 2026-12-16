import type { PositionOrganization, Prisma } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import {
  activePermissionGrantWhere,
  GRANTABLE_PERMISSION_KEYS,
  hasLocalPermission,
  localMemberGuard,
  localPermissionGuard,
  requireLocalMember,
  type GrantableLocalPermissionKey,
  type LocalAccess,
} from './access.js';
import { createMemberPermissionGrantsInTx } from './permission-grants.js';
import { findSecretaryMasterId } from './secretary-master.js';

type LocalParams = { Params: { localId: string } };
type ConfirmationParams = LocalParams & { Params: { id: string } };

const organizationSchema = z.enum(['ACTIVE', 'OB']);
const rosterConfirmRequiresSchema = z.enum(['PRESIDENT', 'SECRETARY_GENERAL']);

const currentCalendarYear = () => new Date().getFullYear();

const secretaryYearSchema = z.coerce
  .number()
  .int()
  .refine((y) => y >= currentCalendarYear() - 1 && y <= currentCalendarYear() + 5, {
    message: 'year must be within current year -1 through +5',
  });

const patchSettingsSchema = z
  .object({
    rosterConfirmRequires: rosterConfirmRequiresSchema,
  })
  .strict();

const grantableKeySchema = z.enum(GRANTABLE_PERMISSION_KEYS);

const DEFAULT_SECRETARY_PERMISSION_KEYS: GrantableLocalPermissionKey[] = ['members.manage', 'positions.manage'];

const appointBodySchema = z
  .object({
    organization: organizationSchema.optional(),
    year: secretaryYearSchema,
    memberProfileId: z.string().min(1),
    permissionKeys: z.array(grantableKeySchema).optional(),
  })
  .strict();

const listSecretariesQuerySchema = z
  .object({
    organization: organizationSchema.optional(),
    year: secretaryYearSchema.optional(),
  })
  .strict();

const confirmBodySchema = z
  .object({
    organization: organizationSchema.optional(),
    year: secretaryYearSchema,
    note: z.string().trim().max(200).optional(),
  })
  .strict();

const listConfirmationsQuerySchema = z
  .object({
    organization: organizationSchema.optional(),
    year: z.coerce.number().int().optional(),
  })
  .strict();

type SecretaryTx = Pick<
  typeof prisma,
  | '$executeRaw'
  | 'local'
  | 'localRosterConfirmation'
  | 'memberPositionHistory'
  | 'positionYearSlot'
  | 'positionMaster'
  | 'memberProfile'
  | 'localMembership'
  | 'localPermissionGrant'
  | 'auditLog'
>;

function forbidden() {
  return new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
}

type SecretaryReadScope =
  | { mode: 'any' }
  | { mode: 'scoped'; year: number; organization: PositionOrganization };

function queryHasParam(raw: Record<string, unknown>, key: string) {
  const value = raw[key];
  return value !== undefined && value !== '';
}

function resolveSecretaryReadScope(request: Parameters<typeof localMemberGuard>[0]): SecretaryReadScope {
  const path = request.url.split('?')[0] ?? request.url;
  const raw = request.query as Record<string, unknown>;

  if (path.endsWith('/secretaries')) {
    const parsed = listSecretariesQuerySchema.safeParse(request.query);
    if (parsed.success && queryHasParam(raw, 'year') && queryHasParam(raw, 'organization')) {
      return {
        mode: 'scoped',
        year: parsed.data.year!,
        organization: parsed.data.organization!,
      };
    }
    return { mode: 'any' };
  }

  if (path.endsWith('/roster-confirmations')) {
    const parsed = listConfirmationsQuerySchema.safeParse(request.query);
    if (parsed.success && parsed.data.year !== undefined && queryHasParam(raw, 'organization')) {
      return {
        mode: 'scoped',
        year: parsed.data.year,
        organization: parsed.data.organization!,
      };
    }
    return { mode: 'any' };
  }

  return { mode: 'any' };
}

async function isSecretaryAssignee(
  localId: string,
  organization: PositionOrganization,
  year: number,
  memberProfileId: string | null,
): Promise<boolean> {
  if (!memberProfileId) return false;
  const positionId = await findSecretaryMasterId(localId, organization);
  if (!positionId) return false;
  const row = await prisma.memberPositionHistory.findFirst({
    where: { localId, year, positionMasterId: positionId, memberProfileId },
    select: { id: true },
  });
  return row !== null;
}

async function isAnySecretaryAssignee(localId: string, memberProfileId: string | null): Promise<boolean> {
  if (!memberProfileId) return false;
  for (const organization of ['ACTIVE', 'OB'] as const) {
    const positionId = await findSecretaryMasterId(localId, organization);
    if (!positionId) continue;
    const row = await prisma.memberPositionHistory.findFirst({
      where: { localId, memberProfileId, positionMasterId: positionId },
      select: { id: true },
    });
    if (row) return true;
  }
  return false;
}

async function assertCanReadSecretaryRoster(access: LocalAccess, scope: SecretaryReadScope): Promise<void> {
  if (access.role === 'LOCAL_OWNER') {
    return;
  }
  if (await hasLocalPermission(access, 'positions.manage')) {
    return;
  }
  if (scope.mode === 'scoped') {
    if (await isSecretaryAssignee(access.localId, scope.organization, scope.year, access.memberProfileId)) {
      return;
    }
    throw forbidden();
  }
  if (await isAnySecretaryAssignee(access.localId, access.memberProfileId)) {
    return;
  }
  throw forbidden();
}

async function secretaryRosterReadGuard(
  request: Parameters<typeof localMemberGuard>[0],
): Promise<void> {
  const access = await requireLocalMember(request, request.params.localId);
  await assertCanReadSecretaryRoster(access, resolveSecretaryReadScope(request));
  request.localAccess = access;
}

async function lockYearAssignments(tx: SecretaryTx, localId: string, year: number) {
  const scopeKey = `local-position-year:${localId}:${year}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
}

async function lockRosterConfirmationScope(
  tx: SecretaryTx,
  localId: string,
  organization: PositionOrganization,
  year: number,
) {
  const scopeKey = `local-roster-confirm:${localId}:${organization}:${year}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
}

async function assertActiveSecretarySlot(tx: SecretaryTx, localId: string, year: number, positionId: string) {
  const slot = await tx.positionYearSlot.findFirst({
    where: {
      localId,
      year,
      positionMasterId: positionId,
      isActive: true,
      position: { localId, isActive: true },
    },
    select: { id: true, capacity: true },
  });
  if (!slot) {
    throw new AppError(409, 'SECRETARY_POSITION_MISSING', '사무국장 직책 또는 해당 연도 슬롯이 없습니다.');
  }
  return slot;
}

async function resolveMemberMembership(tx: SecretaryTx, localId: string, memberProfileId: string) {
  const profile = await tx.memberProfile.findFirst({
    where: { id: memberProfileId, localId, deletedAt: null, status: 'ACTIVE' },
    select: {
      id: true,
      name: true,
      membership: { select: { id: true, status: true, role: true, memberProfileId: true } },
    },
  });
  if (!profile?.membership || profile.membership.memberProfileId !== profile.id) {
    throw new AppError(409, 'SECRETARY_NOT_LINKED', '후보 회원이 로컬 멤버십과 연결되어 있지 않습니다.');
  }
  if (profile.membership.status !== 'ACTIVE') {
    throw new AppError(409, 'LOCAL_MEMBER_NOT_ACTIVE', '활성 로컬 회원만 사무국장으로 지정할 수 있습니다.');
  }
  return { profile, membershipId: profile.membership.id, membershipRole: profile.membership.role };
}

function overlappingSecretaryGrantWhere(
  localId: string,
  membershipId: string,
  permissionKey: string,
  newStartsAt: Date,
  newEndsAt: Date | null,
): Prisma.LocalPermissionGrantWhereInput {
  return {
    localId,
    membershipId,
    permissionKey,
    revokedAt: null,
    ...(newEndsAt !== null ? { startsAt: { lt: newEndsAt } } : {}),
    OR: [{ endsAt: null }, { endsAt: { gt: newStartsAt } }],
  };
}

async function resolveSecretaryPermissionGrantsInTx(
  tx: SecretaryTx,
  params: {
    localId: string;
    actorUserId: string;
    actorMembershipId: string;
    membershipId: string;
    permissionKeys: GrantableLocalPermissionKey[];
  },
): Promise<Array<{ id: string; permissionKey: string }>> {
  if (params.permissionKeys.length === 0) {
    return [];
  }

  const startsAt = new Date();
  const endsAt: Date | null = null;
  const resolvedByKey = new Map<string, { id: string; permissionKey: string }>();
  const keysToCreate: GrantableLocalPermissionKey[] = [];

  for (const permissionKey of params.permissionKeys) {
    const existing = await tx.localPermissionGrant.findFirst({
      where: overlappingSecretaryGrantWhere(
        params.localId,
        params.membershipId,
        permissionKey,
        startsAt,
        endsAt,
      ),
      select: { id: true, permissionKey: true },
    });
    if (existing) {
      resolvedByKey.set(permissionKey, existing);
    } else {
      keysToCreate.push(permissionKey);
    }
  }

  if (keysToCreate.length > 0) {
    const created = await createMemberPermissionGrantsInTx(tx, {
      localId: params.localId,
      actorUserId: params.actorUserId,
      actorMembershipId: params.actorMembershipId,
      membershipId: params.membershipId,
      permissionKeys: keysToCreate,
      recordGrantAudit: false,
      startsAt,
      endsAt,
    });
    for (const grant of created) {
      resolvedByKey.set(grant.permissionKey, grant);
    }
  }

  return params.permissionKeys.map((key) => {
    const grant = resolvedByKey.get(key);
    if (!grant) {
      throw new AppError(500, 'INTERNAL', '권한 부여 결과를 확인할 수 없습니다.');
    }
    return grant;
  });
}

async function assertSecretaryCapacity(
  tx: SecretaryTx,
  localId: string,
  year: number,
  positionId: string,
  capacity: number,
) {
  const count = await tx.memberPositionHistory.count({
    where: { localId, year, positionMasterId: positionId },
  });
  if (count >= capacity) {
    throw new AppError(409, 'POSITION_CAPACITY_FULL', '직책 정원이 가득 찼습니다.');
  }
}

async function loadLocalSettings(localId: string) {
  const local = await prisma.local.findFirst({
    where: { id: localId },
    select: { rosterConfirmRequires: true },
  });
  if (!local) {
    throw new AppError(404, 'LOCAL_NOT_FOUND', '로컬을 찾을 수 없습니다.');
  }
  return local;
}

async function patchLocalSettings(localId: string, actorUserId: string, body: z.infer<typeof patchSettingsSchema>) {
  const updated = await prisma.local.update({
    where: { id: localId },
    data: { rosterConfirmRequires: body.rosterConfirmRequires },
    select: { rosterConfirmRequires: true },
  });

  await prisma.auditLog.create({
    data: {
      action: 'LOCAL_SETTINGS_UPDATED',
      localId,
      actorUserId,
      targetType: 'Local',
      targetId: localId,
      metaJson: JSON.stringify({
        localId,
        rosterConfirmRequires: updated.rosterConfirmRequires,
      }),
    },
  });

  return { rosterConfirmRequires: updated.rosterConfirmRequires };
}

async function appointSecretary(
  localId: string,
  actorUserId: string,
  actorMembershipId: string,
  actorRole: LocalAccess['role'],
  actorMemberProfileId: string | null,
  body: z.infer<typeof appointBodySchema>,
) {
  const organization = body.organization ?? 'ACTIVE';
  const permissionKeys =
    body.permissionKeys === undefined ? [...DEFAULT_SECRETARY_PERMISSION_KEYS] : body.permissionKeys;

  return prisma.$transaction(async (tx) => {
    const secretaryPositionId = await findSecretaryMasterId(localId, organization);
    if (!secretaryPositionId) {
      throw new AppError(409, 'SECRETARY_POSITION_MISSING', '사무국장 직책 또는 해당 연도 슬롯이 없습니다.');
    }

    const { profile, membershipId, membershipRole } = await resolveMemberMembership(
      tx,
      localId,
      body.memberProfileId,
    );

    if (actorRole === 'LOCAL_OWNER' && actorMemberProfileId !== null && profile.id === actorMemberProfileId) {
      throw new AppError(409, 'SECRETARY_SELF', '소유자는 본인을 사무국장으로 지정할 수 없습니다.');
    }

    await lockYearAssignments(tx, localId, body.year);
    const slot = await assertActiveSecretarySlot(tx, localId, body.year, secretaryPositionId);

    const duplicate = await tx.memberPositionHistory.findFirst({
      where: {
        localId,
        year: body.year,
        positionMasterId: secretaryPositionId,
        memberProfileId: body.memberProfileId,
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppError(409, 'POSITION_ASSIGNMENT_DUPLICATE', '이미 같은 직책에 배정된 회원입니다.');
    }

    await assertSecretaryCapacity(tx, localId, body.year, secretaryPositionId, slot.capacity);

    const assignment = await tx.memberPositionHistory.create({
      data: {
        localId,
        memberProfileId: body.memberProfileId,
        positionMasterId: secretaryPositionId,
        year: body.year,
      },
      select: { id: true },
    });

    const grants = await resolveSecretaryPermissionGrantsInTx(tx, {
      localId,
      actorUserId,
      actorMembershipId,
      membershipId,
      permissionKeys,
    });

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_SECRETARY_APPOINTED',
        localId,
        actorUserId,
        targetType: 'MemberPositionHistory',
        targetId: assignment.id,
        metaJson: JSON.stringify({
          assignmentId: assignment.id,
          grantIds: grants.map((g) => g.id),
          year: body.year,
          organization,
          permissionKeys,
        }),
      },
    });

    return {
      assignmentId: assignment.id,
      grantIds: grants.map((g) => g.id),
      year: body.year,
      organization,
      permissionKeys,
      memberProfileId: body.memberProfileId,
      membershipRole,
    };
  }, { isolationLevel: 'ReadCommitted' });
}

async function listSecretaries(localId: string, query: z.infer<typeof listSecretariesQuerySchema>) {
  const organization = query.organization ?? 'ACTIVE';
  const year = query.year ?? currentCalendarYear();
  const positionId = await findSecretaryMasterId(localId, organization);
  if (!positionId) {
    return { items: [] as const };
  }

  const assignments = await prisma.memberPositionHistory.findMany({
    where: { localId, year, positionMasterId: positionId },
    select: {
      id: true,
      memberProfileId: true,
      member: { select: { name: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  const now = new Date();
  const items = await Promise.all(
    assignments.map(async (row) => {
      const membership = await prisma.localMembership.findFirst({
        where: { localId, memberProfileId: row.memberProfileId, status: 'ACTIVE' },
        select: { id: true },
      });
      let grantKeys: string[] = [];
      if (membership) {
        const keys = await Promise.all(
          GRANTABLE_PERMISSION_KEYS.map(async (key) => {
            const hit = await prisma.localPermissionGrant.findFirst({
              where: activePermissionGrantWhere(localId, membership.id, key, now),
              select: { permissionKey: true },
            });
            return hit?.permissionKey ?? null;
          }),
        );
        grantKeys = keys.filter((k): k is string => k !== null).sort();
      }

      return {
        year,
        organization,
        memberProfileId: row.memberProfileId,
        memberName: row.member.name,
        assignmentId: row.id,
        grantKeys,
      };
    }),
  );

  return { items };
}

async function assertCanConfirmRoster(
  access: LocalAccess,
  rosterConfirmRequires: 'PRESIDENT' | 'SECRETARY_GENERAL',
  organization: PositionOrganization,
  year: number,
): Promise<void> {
  if (access.role === 'LOCAL_OWNER') {
    return;
  }
  if (rosterConfirmRequires === 'PRESIDENT') {
    throw forbidden();
  }
  if (await isSecretaryAssignee(access.localId, organization, year, access.memberProfileId)) {
    return;
  }
  throw forbidden();
}

async function confirmRoster(localId: string, actorUserId: string, access: LocalAccess, body: z.infer<typeof confirmBodySchema>) {
  const organization = body.organization ?? 'ACTIVE';
  const local = await loadLocalSettings(localId);
  await assertCanConfirmRoster(access, local.rosterConfirmRequires, organization, body.year);

  return prisma.$transaction(async (tx) => {
    await lockRosterConfirmationScope(tx, localId, organization, body.year);

    const existing = await tx.localRosterConfirmation.findUnique({
      where: { localId_organization_year: { localId, organization, year: body.year } },
      select: { id: true, status: true },
    });

    const confirmedAt = new Date();
    if (existing?.status === 'CONFIRMED') {
      return { confirmation: { id: existing.id, status: 'CONFIRMED' as const } };
    }

    let confirmationId: string;
    if (existing) {
      const updated = await tx.localRosterConfirmation.update({
        where: { id: existing.id },
        data: {
          status: 'CONFIRMED',
          confirmedAt,
          confirmedByUserId: actorUserId,
          revokedAt: null,
          revokedByUserId: null,
          note: body.note ?? null,
        },
        select: { id: true, status: true, year: true, organization: true },
      });
      confirmationId = updated.id;
    } else {
      const created = await tx.localRosterConfirmation.create({
        data: {
          localId,
          organization,
          year: body.year,
          status: 'CONFIRMED',
          confirmedAt,
          confirmedByUserId: actorUserId,
          note: body.note ?? null,
        },
        select: { id: true, status: true, year: true, organization: true },
      });
      confirmationId = created.id;
    }

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_ROSTER_CONFIRMED',
        localId,
        actorUserId,
        targetType: 'LocalRosterConfirmation',
        targetId: confirmationId,
        metaJson: JSON.stringify({
          confirmationId,
          year: body.year,
          organization,
        }),
      },
    });

    const row = await tx.localRosterConfirmation.findFirstOrThrow({
      where: { id: confirmationId },
      select: { id: true, status: true, year: true, organization: true },
    });

    return { confirmation: row };
  }, { isolationLevel: 'ReadCommitted' });
}

async function revokeRosterConfirmation(localId: string, confirmationId: string, actorUserId: string) {
  return prisma.$transaction(async (tx) => {
    const row = await tx.localRosterConfirmation.findFirst({
      where: { id: confirmationId, localId },
      select: { id: true, status: true, year: true, organization: true, revokedAt: true },
    });
    if (!row) {
      throw new AppError(404, 'ROSTER_CONFIRMATION_NOT_FOUND', '명부 확정 기록을 찾을 수 없습니다.');
    }
    if (row.status === 'REVOKED' && row.revokedAt) {
      return { confirmation: { id: row.id, status: row.status, revokedAt: row.revokedAt } };
    }

    const revokedAt = new Date();
    const updated = await tx.localRosterConfirmation.update({
      where: { id: row.id },
      data: {
        status: 'REVOKED',
        revokedAt,
        revokedByUserId: actorUserId,
      },
      select: { id: true, status: true, year: true, organization: true, revokedAt: true },
    });

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_ROSTER_CONFIRMATION_REVOKED',
        localId,
        actorUserId,
        targetType: 'LocalRosterConfirmation',
        targetId: row.id,
        metaJson: JSON.stringify({
          confirmationId: row.id,
          year: row.year,
          organization: row.organization,
        }),
      },
    });

    return { confirmation: updated };
  }, { isolationLevel: 'ReadCommitted' });
}

async function listRosterConfirmations(localId: string, query: z.infer<typeof listConfirmationsQuerySchema>) {
  const where: Prisma.LocalRosterConfirmationWhereInput = {
    localId,
    ...(query.organization ? { organization: query.organization } : {}),
    ...(query.year !== undefined ? { year: query.year } : {}),
  };

  const rows = await prisma.localRosterConfirmation.findMany({
    where,
    orderBy: [{ year: 'desc' }, { organization: 'asc' }],
    select: {
      id: true,
      organization: true,
      year: true,
      status: true,
      confirmedAt: true,
      revokedAt: true,
      note: true,
    },
  });

  return {
    items: rows.map((row) => ({
      id: row.id,
      organization: row.organization,
      year: row.year,
      status: row.status,
      confirmedAt: row.confirmedAt,
      revokedAt: row.revokedAt,
      note: row.note,
    })),
  };
}

export const localSecretaryRosterRoutes: FastifyPluginAsync = async (app) => {
  const memberAuth = { preHandler: [app.authenticateGathering, localMemberGuard] };
  const readAuth = { preHandler: [app.authenticateGathering, secretaryRosterReadGuard] };
  const ownerOnly = { preHandler: [app.authenticateGathering, localPermissionGuard('admin.grant')] };

  app.get<LocalParams>('/api/local/:localId/local-settings', readAuth, async (request) => {
    const localId = request.localAccess!.localId;
    return loadLocalSettings(localId);
  });

  app.patch<LocalParams>('/api/local/:localId/local-settings', ownerOnly, async (request) => {
    const { localId, userId } = request.localAccess!;
    return patchLocalSettings(localId, userId, patchSettingsSchema.parse(request.body));
  });

  app.post<LocalParams>('/api/local/:localId/secretaries', ownerOnly, async (request, reply) => {
    const access = request.localAccess!;
    const body = appointBodySchema.parse(request.body);
    const result = await appointSecretary(
      access.localId,
      access.userId,
      access.membershipId,
      access.role,
      access.memberProfileId,
      body,
    );
    return reply.code(201).send(result);
  });

  app.get<LocalParams>('/api/local/:localId/secretaries', readAuth, async (request) => {
    const localId = request.localAccess!.localId;
    return listSecretaries(localId, listSecretariesQuerySchema.parse(request.query));
  });

  app.post<LocalParams>('/api/local/:localId/roster-confirmations', memberAuth, async (request) => {
    const access = request.localAccess!;
    const body = confirmBodySchema.parse(request.body);
    return confirmRoster(access.localId, access.userId, access, body);
  });

  app.post<ConfirmationParams>('/api/local/:localId/roster-confirmations/:id/revoke', ownerOnly, async (request) => {
    const { localId, userId } = request.localAccess!;
    return revokeRosterConfirmation(localId, request.params.id, userId);
  });

  app.get<LocalParams>('/api/local/:localId/roster-confirmations', readAuth, async (request) => {
    const localId = request.localAccess!.localId;
    return listRosterConfirmations(localId, listConfirmationsQuerySchema.parse(request.query));
  });
};