import type { Prisma } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import {
  GRANTABLE_PERMISSION_KEYS,
  localPermissionGuard,
  type GrantableLocalPermissionKey,
} from './access.js';

type LocalParams = { Params: { localId: string } };
type GrantParams = { Params: { localId: string; grantId: string } };

const grantableKeySchema = z.enum(GRANTABLE_PERMISSION_KEYS);

function parseGrantablePermissionKey(raw: string): GrantableLocalPermissionKey {
  if (raw === 'admin.grant') {
    throw new AppError(400, 'PERMISSION_KEY_NOT_GRANTABLE', '이 권한 키는 부여할 수 없습니다.');
  }
  const parsed = grantableKeySchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(400, 'PERMISSION_KEY_INVALID', '지원하지 않는 권한 키입니다.');
  }
  return parsed.data;
}

const createBodySchema = z
  .object({
    membershipId: z.string().min(1),
    permissionKey: z.string().min(1),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
    note: z.string().trim().max(200).optional(),
  })
  .strict()
  .superRefine((body, ctx) => {
    const startsAt = body.startsAt ?? new Date();
    if (body.endsAt !== undefined) {
      if (body.endsAt <= startsAt) {
        ctx.addIssue({ code: 'custom', message: 'endsAt must be after startsAt', path: ['endsAt'] });
      }
      if (body.endsAt.getTime() <= Date.now()) {
        ctx.addIssue({ code: 'custom', message: 'endsAt must be in the future', path: ['endsAt'] });
      }
    }
  });

const listQuerySchema = z
  .object({
    membershipId: z.string().min(1).optional(),
    includeInactive: z
      .union([z.literal('true'), z.literal('false'), z.boolean()])
      .optional()
      .transform((v) => v === true || v === 'true'),
    cursor: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

function overlappingGrantWhere(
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

function activeOrScheduledGrantWhere(now: Date): Prisma.LocalPermissionGrantWhereInput {
  return {
    revokedAt: null,
    OR: [{ endsAt: null }, { endsAt: { gt: now } }],
  };
}

export type PermissionGrantStatus = 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'REVOKED';

function grantStatus(
  row: { startsAt: Date; endsAt: Date | null; revokedAt: Date | null },
  now: Date,
): PermissionGrantStatus {
  if (row.revokedAt) return 'REVOKED';
  if (row.startsAt > now) return 'SCHEDULED';
  if (row.endsAt && row.endsAt <= now) return 'EXPIRED';
  return 'ACTIVE';
}

function grantNotFound() {
  return new AppError(404, 'PERMISSION_GRANT_NOT_FOUND', '권한 부여 기록을 찾을 수 없습니다.');
}

function membershipNotFound() {
  return new AppError(404, 'LOCAL_MEMBERSHIP_NOT_FOUND', '로컬 멤버십이 없습니다.');
}

type GrantTx = Pick<typeof prisma, 'localPermissionGrant' | 'localMembership' | 'auditLog' | '$executeRaw'>;

async function lockPermissionGrantScope(
  tx: GrantTx,
  localId: string,
  membershipId: string,
  permissionKey: string,
) {
  const scopeKey = `local-perm-grant:${localId}:${membershipId}:${permissionKey}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
}

async function assertGrantTarget(
  tx: GrantTx,
  localId: string,
  membershipId: string,
  actorMembershipId: string,
  allowedRoles: Array<'MEMBER' | 'LOCAL_ADMIN'> = ['MEMBER'],
) {
  const target = await tx.localMembership.findFirst({
    where: { id: membershipId, localId },
    select: { id: true, role: true, status: true },
  });
  if (!target) {
    throw membershipNotFound();
  }
  if (target.status !== 'ACTIVE') {
    throw new AppError(409, 'LOCAL_MEMBER_NOT_ACTIVE', '활성 로컬 회원만 권한을 부여할 수 있습니다.');
  }
  if (!allowedRoles.includes(target.role as 'MEMBER' | 'LOCAL_ADMIN')) {
    throw new AppError(409, 'PERMISSION_GRANT_TARGET_INELIGIBLE', '일반 회원만 권한 부여 대상이 될 수 있습니다.');
  }
  if (target.id === actorMembershipId) {
    throw new AppError(409, 'PERMISSION_GRANT_SELF', '본인에게 권한을 부여할 수 없습니다.');
  }
}

export type PermissionGrantWriterTx = GrantTx;

/** 사무국장 지정 등에서 동일 트랜잭션 내 다건 부여. recordGrantAudit=false 이면 개별 감사로그를 남기지 않는다. */
export async function createMemberPermissionGrantsInTx(
  tx: PermissionGrantWriterTx,
  params: {
    localId: string;
    actorUserId: string;
    actorMembershipId: string;
    membershipId: string;
    permissionKeys: GrantableLocalPermissionKey[];
    recordGrantAudit: boolean;
    startsAt?: Date;
    endsAt?: Date | null;
    note?: string | null;
    /** 인계 적용 등: 겹치는 유효 그랜트가 있으면 생성하지 않음 */
    reuseOverlapping?: boolean;
    allowedTargetRoles?: Array<'MEMBER' | 'LOCAL_ADMIN'>;
  },
): Promise<Array<{ id: string; permissionKey: string }>> {
  const startsAt = params.startsAt ?? new Date();
  const endsAt = params.endsAt ?? null;
  const created: Array<{ id: string; permissionKey: string }> = [];

  await assertGrantTarget(
    tx,
    params.localId,
    params.membershipId,
    params.actorMembershipId,
    params.allowedTargetRoles ?? ['MEMBER'],
  );

  for (const permissionKey of params.permissionKeys) {
    await lockPermissionGrantScope(tx, params.localId, params.membershipId, permissionKey);

    const existing = await tx.localPermissionGrant.findFirst({
      where: overlappingGrantWhere(
        params.localId,
        params.membershipId,
        permissionKey,
        startsAt,
        endsAt,
      ),
      select: { id: true },
    });
    if (existing) {
      if (params.reuseOverlapping) {
        created.push({ id: existing.id, permissionKey });
        continue;
      }
      throw new AppError(409, 'PERMISSION_GRANT_EXISTS', '동일 회원에게 이미 유효한 권한이 있습니다.');
    }

    const grant = await tx.localPermissionGrant.create({
      data: {
        localId: params.localId,
        membershipId: params.membershipId,
        permissionKey,
        grantedByUserId: params.actorUserId,
        startsAt,
        endsAt,
        note: params.note ?? null,
      },
      select: { id: true, permissionKey: true, startsAt: true, endsAt: true },
    });
    created.push({ id: grant.id, permissionKey: grant.permissionKey });

    if (params.recordGrantAudit) {
      await tx.auditLog.create({
        data: {
          action: 'LOCAL_PERMISSION_GRANTED',
          localId: params.localId,
          actorUserId: params.actorUserId,
          targetType: 'LocalPermissionGrant',
          targetId: grant.id,
          metaJson: JSON.stringify({
            grantId: grant.id,
            permissionKey: grant.permissionKey,
            startsAt: grant.startsAt.toISOString(),
            endsAt: grant.endsAt?.toISOString() ?? null,
          }),
        },
      });
    }
  }

  return created;
}

async function createPermissionGrant(
  localId: string,
  actorUserId: string,
  actorMembershipId: string,
  body: z.infer<typeof createBodySchema>,
) {
  const permissionKey = parseGrantablePermissionKey(body.permissionKey);
  const startsAt = body.startsAt ?? new Date();
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const createdGrants = await createMemberPermissionGrantsInTx(tx, {
      localId,
      actorUserId,
      actorMembershipId,
      membershipId: body.membershipId,
      permissionKeys: [permissionKey],
      recordGrantAudit: true,
      startsAt,
      endsAt: body.endsAt ?? null,
      note: body.note ?? null,
    });
    const grant = createdGrants[0]!;

    const row = await tx.localPermissionGrant.findFirstOrThrow({
      where: { id: grant.id },
      select: {
        id: true,
        membershipId: true,
        permissionKey: true,
        startsAt: true,
        endsAt: true,
        revokedAt: true,
        note: true,
        createdAt: true,
      },
    });

    return {
      grant: {
        ...row,
        status: grantStatus(row, now),
      },
    };
  }, { isolationLevel: 'ReadCommitted' });
}

async function revokePermissionGrant(localId: string, grantId: string, actorUserId: string) {
  return prisma.$transaction(async (tx) => {
    const grant = await tx.localPermissionGrant.findFirst({
      where: { id: grantId, localId },
      select: {
        id: true,
        permissionKey: true,
        startsAt: true,
        endsAt: true,
        revokedAt: true,
      },
    });
    if (!grant) {
      throw grantNotFound();
    }
    if (grant.revokedAt) {
      return { grant: { id: grant.id, revokedAt: grant.revokedAt } };
    }

    const revokedAt = new Date();
    const updated = await tx.localPermissionGrant.update({
      where: { id: grant.id },
      data: { revokedAt, revokedByUserId: actorUserId },
      select: { id: true, revokedAt: true },
    });

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_PERMISSION_REVOKED',
        localId,
        actorUserId,
        targetType: 'LocalPermissionGrant',
        targetId: grant.id,
        metaJson: JSON.stringify({
          grantId: grant.id,
          permissionKey: grant.permissionKey,
          startsAt: grant.startsAt.toISOString(),
          endsAt: grant.endsAt?.toISOString() ?? null,
        }),
      },
    });

    return { grant: updated };
  }, { isolationLevel: 'ReadCommitted' });
}

async function listPermissionGrants(
  localId: string,
  query: z.infer<typeof listQuerySchema>,
) {
  const now = new Date();
  const limit = query.limit;
  const where: Prisma.LocalPermissionGrantWhereInput = {
    localId,
    ...(query.membershipId ? { membershipId: query.membershipId } : {}),
    ...(query.includeInactive ? {} : activeOrScheduledGrantWhere(now)),
  };

  const rows = await prisma.localPermissionGrant.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(query.cursor
      ? {
          skip: 1,
          cursor: { id: query.cursor },
        }
      : {}),
    select: {
      id: true,
      membershipId: true,
      permissionKey: true,
      startsAt: true,
      endsAt: true,
      revokedAt: true,
      note: true,
      membership: {
        select: {
          memberProfile: { select: { name: true } },
        },
      },
    },
  });

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;

  const items = page.map((row) => {
    const status = grantStatus(row, now);
    return {
      id: row.id,
      membershipId: row.membershipId,
      memberName: row.membership.memberProfile?.name ?? null,
      permissionKey: row.permissionKey,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      revokedAt: row.revokedAt,
      status,
      note: row.note,
    };
  });

  return {
    items,
    nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
  };
}

export const localPermissionGrantRoutes: FastifyPluginAsync = async (app) => {
  const grantAdmin = { preHandler: [app.authenticateGathering, localPermissionGuard('admin.grant')] };
  const base = '/api/local/:localId/permission-grants';

  app.post<LocalParams>(base, grantAdmin, async (request) => {
    const { localId, userId, membershipId } = request.localAccess!;
    return createPermissionGrant(
      localId,
      userId,
      membershipId,
      createBodySchema.parse(request.body),
    );
  });

  app.delete<GrantParams>(`${base}/:grantId`, grantAdmin, async (request) => {
    const { localId, userId } = request.localAccess!;
    return revokePermissionGrant(localId, request.params.grantId, userId);
  });

  app.get<LocalParams>(base, grantAdmin, async (request) => {
    const localId = request.localAccess!.localId;
    return listPermissionGrants(localId, listQuerySchema.parse(request.query));
  });
};