import type { LocalSuccessorStatus, PositionCategory, PositionOrganization, Prisma } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import {
  hasLocalPermission,
  localMemberGuard,
  localPermissionGuard,
  type LocalAccess,
} from './access.js';
import { findPresidentMasterId } from './president-master.js';

type LocalParams = { Params: { localId: string } };
type PlanParams = LocalParams & { Params: { planId: string } };

const organizationSchema = z.enum(['ACTIVE', 'OB']);

const currentCalendarYear = () => new Date().getFullYear();

const targetYearSchema = z.coerce
  .number()
  .int()
  .refine((y) => y >= currentCalendarYear() && y <= currentCalendarYear() + 5, {
    message: 'targetYear must be within current year through +5',
  });

const createBodySchema = z
  .object({
    organization: organizationSchema.optional(),
    targetYear: targetYearSchema,
    nomineeMemberProfileId: z.string().min(1),
    effectiveDate: z.coerce.date().optional(),
    note: z.string().trim().max(200).optional(),
  })
  .strict();

const patchBodySchema = z
  .object({
    effectiveDate: z.coerce.date().nullable().optional(),
    note: z.string().trim().max(200).nullable().optional(),
  })
  .strict();

const listQuerySchema = z
  .object({
    organization: organizationSchema.optional(),
    targetYear: z.coerce.number().int().optional(),
  })
  .strict();

const OPEN_SUCCESSOR_STATUSES: LocalSuccessorStatus[] = ['NOMINATED', 'ACCEPTED'];

const PREVIEW_CATEGORIES: PositionCategory[] = ['PRESIDIUM', 'SECRETARIAT'];

type PlanTx = Pick<
  typeof prisma,
  | '$executeRaw'
  | 'localSuccessorPlan'
  | 'localMembership'
  | 'memberProfile'
  | 'auditLog'
  | 'memberPositionHistory'
  | 'positionYearSlot'
>;

function planNotFound() {
  return new AppError(404, 'SUCCESSOR_PLAN_NOT_FOUND', '차기 회장 지정 기록을 찾을 수 없습니다.');
}

function invalidState() {
  return new AppError(409, 'SUCCESSOR_PLAN_STATE', '현재 상태에서는 이 작업을 할 수 없습니다.');
}

async function lockSuccessorScope(
  tx: PlanTx,
  localId: string,
  organization: PositionOrganization,
  targetYear: number,
) {
  const scopeKey = `local-successor:${localId}:${organization}:${targetYear}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
}

function auditMeta(plan: {
  id: string;
  status: LocalSuccessorStatus;
  targetYear: number;
  organization: PositionOrganization;
}) {
  return {
    planId: plan.id,
    status: plan.status,
    targetYear: plan.targetYear,
    organization: plan.organization,
  };
}

async function resolveNomineeMembership(
  tx: PlanTx,
  localId: string,
  nomineeMemberProfileId: string,
) {
  const profile = await tx.memberProfile.findFirst({
    where: {
      id: nomineeMemberProfileId,
      localId,
      deletedAt: null,
    },
    select: { id: true, membership: { select: { id: true, status: true, memberProfileId: true } } },
  });
  if (!profile?.membership || profile.membership.memberProfileId !== profile.id) {
    throw new AppError(409, 'SUCCESSOR_NOT_LINKED', '후보 회원이 로컬 멤버십과 연결되어 있지 않습니다.');
  }
  if (profile.membership.status !== 'ACTIVE') {
    throw new AppError(409, 'SUCCESSOR_NOT_ACTIVE', '후보는 활성 로컬 멤버십이 있어야 합니다.');
  }
  return { profileId: profile.id, membershipId: profile.membership.id };
}

async function assertOpenPlanDoesNotExist(
  tx: PlanTx,
  localId: string,
  organization: PositionOrganization,
  targetYear: number,
) {
  const existing = await tx.localSuccessorPlan.findFirst({
    where: {
      localId,
      organization,
      targetYear,
      status: { in: OPEN_SUCCESSOR_STATUSES },
    },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'SUCCESSOR_PLAN_EXISTS', '해당 연도·조직에 이미 진행 중인 차기 회장 지정이 있습니다.');
  }
}

async function assertCanReadSuccessorPlans(access: LocalAccess, plan?: { nomineeMembershipId: string }) {
  if (access.role === 'LOCAL_OWNER') {
    return;
  }
  if (await hasLocalPermission(access, 'positions.manage')) {
    return;
  }
  if (plan) {
    if (plan.nomineeMembershipId === access.membershipId) {
      return;
    }
    throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
  }
  const nomineePlan = await prisma.localSuccessorPlan.findFirst({
    where: { localId: access.localId, nomineeMembershipId: access.membershipId },
    select: { id: true },
  });
  if (nomineePlan) {
    return;
  }
  throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
}

async function loadPlanOrThrow(localId: string, planId: string) {
  const plan = await prisma.localSuccessorPlan.findFirst({
    where: { id: planId, localId },
    select: {
      id: true,
      localId: true,
      organization: true,
      targetYear: true,
      status: true,
      nomineeMemberProfileId: true,
      nomineeMembershipId: true,
      effectiveDate: true,
      nominatedAt: true,
      respondedAt: true,
      note: true,
      nomineeMemberProfile: { select: { name: true } },
    },
  });
  if (!plan) {
    throw planNotFound();
  }
  return plan;
}

type PlanListSource = {
  id: string;
  organization: PositionOrganization;
  targetYear: number;
  status: LocalSuccessorStatus;
  nomineeMemberProfileId: string;
  effectiveDate: Date | null;
  nominatedAt: Date;
  respondedAt: Date | null;
  note: string | null;
  nomineeMemberProfile: { name: string };
};

function toListItem(plan: PlanListSource) {
  return {
    id: plan.id,
    organization: plan.organization,
    targetYear: plan.targetYear,
    status: plan.status,
    nominee: {
      memberProfileId: plan.nomineeMemberProfileId,
      name: plan.nomineeMemberProfile.name,
    },
    effectiveDate: plan.effectiveDate,
    nominatedAt: plan.nominatedAt,
    respondedAt: plan.respondedAt,
    note: plan.note,
  };
}

async function createSuccessorPlan(
  localId: string,
  actorUserId: string,
  body: z.infer<typeof createBodySchema>,
) {
  const organization = body.organization ?? 'ACTIVE';

  return prisma.$transaction(async (tx) => {
    await lockSuccessorScope(tx, localId, organization, body.targetYear);
    await assertOpenPlanDoesNotExist(tx, localId, organization, body.targetYear);

    const nominee = await resolveNomineeMembership(tx, localId, body.nomineeMemberProfileId);

    const plan = await tx.localSuccessorPlan.create({
      data: {
        localId,
        organization,
        targetYear: body.targetYear,
        nomineeMemberProfileId: nominee.profileId,
        nomineeMembershipId: nominee.membershipId,
        status: 'NOMINATED',
        nominatedByUserId: actorUserId,
        effectiveDate: body.effectiveDate ?? null,
        note: body.note ?? null,
      },
      select: {
        id: true,
        organization: true,
        targetYear: true,
        status: true,
        nomineeMemberProfileId: true,
        effectiveDate: true,
        nominatedAt: true,
        respondedAt: true,
        note: true,
        nomineeMemberProfile: { select: { name: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_SUCCESSOR_NOMINATED',
        localId,
        actorUserId,
        targetType: 'LocalSuccessorPlan',
        targetId: plan.id,
        metaJson: JSON.stringify(
          auditMeta({
            id: plan.id,
            status: plan.status,
            targetYear: plan.targetYear,
            organization: plan.organization,
          }),
        ),
      },
    });

    return { plan: toListItem(plan) };
  }, { isolationLevel: 'ReadCommitted' });
}

async function respondSuccessorPlan(
  localId: string,
  planId: string,
  actorUserId: string,
  actorMembershipId: string,
  nextStatus: 'ACCEPTED' | 'DECLINED',
) {
  return prisma.$transaction(async (tx) => {
    const plan = await tx.localSuccessorPlan.findFirst({
      where: { id: planId, localId },
      select: {
        id: true,
        status: true,
        targetYear: true,
        organization: true,
        nomineeMembershipId: true,
      },
    });
    if (!plan) {
      throw planNotFound();
    }
    if (plan.nomineeMembershipId !== actorMembershipId) {
      throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
    }
    if (plan.status !== 'NOMINATED') {
      throw invalidState();
    }

    const respondedAt = new Date();
    const updated = await tx.localSuccessorPlan.updateMany({
      where: { id: plan.id, status: 'NOMINATED' },
      data: {
        status: nextStatus,
        respondedAt,
        respondedByUserId: actorUserId,
      },
    });
    if (updated.count !== 1) {
      throw invalidState();
    }

    const action = nextStatus === 'ACCEPTED' ? 'LOCAL_SUCCESSOR_ACCEPTED' : 'LOCAL_SUCCESSOR_DECLINED';

    await tx.auditLog.create({
      data: {
        action,
        localId,
        actorUserId,
        targetType: 'LocalSuccessorPlan',
        targetId: plan.id,
        metaJson: JSON.stringify(
          auditMeta({
            id: plan.id,
            status: nextStatus,
            targetYear: plan.targetYear,
            organization: plan.organization,
          }),
        ),
      },
    });

    return { plan: { id: plan.id, status: nextStatus, respondedAt } };
  }, { isolationLevel: 'ReadCommitted' });
}

async function listScopeForAccess(access: LocalAccess) {
  if (access.role === 'LOCAL_OWNER') {
    return {};
  }
  if (await hasLocalPermission(access, 'positions.manage')) {
    return {};
  }
  return { nomineeMembershipId: access.membershipId };
}

type SuccessorPlanListScope = { nomineeMembershipId?: string };

async function cancelSuccessorPlan(localId: string, planId: string, actorUserId: string) {
  return prisma.$transaction(async (tx) => {
    const plan = await tx.localSuccessorPlan.findFirst({
      where: { id: planId, localId },
      select: {
        id: true,
        status: true,
        targetYear: true,
        organization: true,
      },
    });
    if (!plan) {
      throw planNotFound();
    }

    const cancelledAt = new Date();
    const updated = await tx.localSuccessorPlan.updateMany({
      where: { id: plan.id, status: { in: OPEN_SUCCESSOR_STATUSES } },
      data: {
        status: 'CANCELLED',
        cancelledAt,
        cancelledByUserId: actorUserId,
      },
    });
    if (updated.count !== 1) {
      throw invalidState();
    }

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_SUCCESSOR_CANCELLED',
        localId,
        actorUserId,
        targetType: 'LocalSuccessorPlan',
        targetId: plan.id,
        metaJson: JSON.stringify(
          auditMeta({
            id: plan.id,
            status: 'CANCELLED',
            targetYear: plan.targetYear,
            organization: plan.organization,
          }),
        ),
      },
    });

    return { plan: { id: plan.id, status: 'CANCELLED' as const, cancelledAt } };
  }, { isolationLevel: 'ReadCommitted' });
}

async function patchSuccessorPlan(
  localId: string,
  planId: string,
  actorUserId: string,
  body: z.infer<typeof patchBodySchema>,
) {
  return prisma.$transaction(async (tx) => {
    const plan = await tx.localSuccessorPlan.findFirst({
      where: { id: planId, localId },
      select: {
        id: true,
        status: true,
        targetYear: true,
        organization: true,
        effectiveDate: true,
        note: true,
      },
    });
    if (!plan) {
      throw planNotFound();
    }

    const data: Prisma.LocalSuccessorPlanUpdateInput = {};
    if (body.effectiveDate !== undefined) {
      data.effectiveDate = body.effectiveDate;
    }
    if (body.note !== undefined) {
      data.note = body.note;
    }
    if (!Object.keys(data).length) {
      if (!OPEN_SUCCESSOR_STATUSES.includes(plan.status)) {
        throw invalidState();
      }
      return { plan: { id: plan.id, effectiveDate: plan.effectiveDate, note: plan.note } };
    }

    const patchResult = await tx.localSuccessorPlan.updateMany({
      where: { id: plan.id, status: { in: OPEN_SUCCESSOR_STATUSES } },
      data,
    });
    if (patchResult.count !== 1) {
      throw invalidState();
    }

    const updated = await tx.localSuccessorPlan.findFirstOrThrow({
      where: { id: plan.id },
      select: {
        id: true,
        status: true,
        targetYear: true,
        organization: true,
        effectiveDate: true,
        note: true,
      },
    });

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_SUCCESSOR_UPDATED',
        localId,
        actorUserId,
        targetType: 'LocalSuccessorPlan',
        targetId: plan.id,
        metaJson: JSON.stringify(auditMeta(updated)),
      },
    });

    return { plan: { id: updated.id, effectiveDate: updated.effectiveDate, note: updated.note } };
  }, { isolationLevel: 'ReadCommitted' });
}

async function listSuccessorPlans(
  localId: string,
  query: z.infer<typeof listQuerySchema>,
  scope: SuccessorPlanListScope = {},
) {
  const rows = await prisma.localSuccessorPlan.findMany({
    where: {
      localId,
      ...(scope.nomineeMembershipId ? { nomineeMembershipId: scope.nomineeMembershipId } : {}),
      ...(query.organization ? { organization: query.organization } : {}),
      ...(query.targetYear !== undefined ? { targetYear: query.targetYear } : {}),
    },
    orderBy: [{ targetYear: 'desc' }, { nominatedAt: 'desc' }, { id: 'desc' }],
    take: 100,
    select: {
      id: true,
      organization: true,
      targetYear: true,
      status: true,
      nomineeMemberProfileId: true,
      effectiveDate: true,
      nominatedAt: true,
      respondedAt: true,
      note: true,
      nomineeMemberProfile: { select: { name: true } },
    },
  });

  return { items: rows.map((row) => toListItem(row)) };
}

async function previewSuccessorPlan(localId: string, planId: string) {
  const plan = await loadPlanOrThrow(localId, planId);

  const slots = await prisma.positionYearSlot.findMany({
    where: {
      localId,
      year: plan.targetYear,
      isActive: true,
      position: {
        isActive: true,
        organization: plan.organization,
        category: { in: PREVIEW_CATEGORIES },
      },
    },
    select: {
      sortOrder: true,
      position: {
        select: { id: true, name: true, category: true },
      },
    },
    orderBy: [{ sortOrder: 'asc' }, { position: { name: 'asc' } }],
  });

  const positionIds = slots.map((s) => s.position.id);
  const histories =
    positionIds.length === 0
      ? []
      : await prisma.memberPositionHistory.findMany({
          where: {
            localId,
            year: plan.targetYear,
            positionMasterId: { in: positionIds },
          },
          select: {
            positionMasterId: true,
            member: { select: { name: true, status: true, deletedAt: true } },
          },
        });

  const activeByPosition = new Map<string, string[]>();
  for (const h of histories) {
    const pid = h.positionMasterId!;
    if (h.member.status === 'ACTIVE' && h.member.deletedAt === null) {
      const names = activeByPosition.get(pid) ?? [];
      names.push(h.member.name);
      activeByPosition.set(pid, names);
    }
  }

  const assignments = slots.map((slot) => {
    const memberNames = activeByPosition.get(slot.position.id) ?? [];
    return {
      positionName: slot.position.name,
      category: slot.position.category,
      memberName: memberNames[0] ?? null,
      memberNames,
    };
  });

  const presidentMasterId = await findPresidentMasterId(localId, plan.organization);
  const presidentRow =
    presidentMasterId === null
      ? null
      : await prisma.memberPositionHistory.findFirst({
          where: {
            localId,
            year: plan.targetYear,
            positionMasterId: presidentMasterId,
            memberProfileId: plan.nomineeMemberProfileId,
          },
          select: { id: true },
        });
  const nomineeIsPresident = presidentRow !== null;

  return {
    plan: toListItem(plan),
    assignments,
    nomineeIsPresident,
  };
}

async function successorPlanReadGuard(request: Parameters<typeof localMemberGuard>[0]) {
  await localMemberGuard(request);
  const access = request.localAccess!;
  const planId = (request.params as { planId?: string }).planId;
  if (planId) {
    const plan = await prisma.localSuccessorPlan.findFirst({
      where: { id: planId, localId: access.localId },
      select: { nomineeMembershipId: true },
    });
    if (!plan) {
      throw planNotFound();
    }
    await assertCanReadSuccessorPlans(access, plan);
    return;
  }
  await assertCanReadSuccessorPlans(access);
}

export const localSuccessorPlanRoutes: FastifyPluginAsync = async (app) => {
  const adminGrant = { preHandler: [app.authenticateGathering, localPermissionGuard('admin.grant')] };
  const member = { preHandler: [app.authenticateGathering, localMemberGuard] };
  const read = { preHandler: [app.authenticateGathering, successorPlanReadGuard] };
  const base = '/api/local/:localId/successor-plans';

  app.post<LocalParams>(base, adminGrant, async (request) => {
    const { localId, userId } = request.localAccess!;
    return createSuccessorPlan(localId, userId, createBodySchema.parse(request.body));
  });

  app.post<PlanParams>(`${base}/:planId/accept`, member, async (request) => {
    const { localId, userId, membershipId } = request.localAccess!;
    return respondSuccessorPlan(
      localId,
      request.params.planId,
      userId,
      membershipId,
      'ACCEPTED',
    );
  });

  app.post<PlanParams>(`${base}/:planId/decline`, member, async (request) => {
    const { localId, userId, membershipId } = request.localAccess!;
    return respondSuccessorPlan(
      localId,
      request.params.planId,
      userId,
      membershipId,
      'DECLINED',
    );
  });

  app.post<PlanParams>(`${base}/:planId/cancel`, adminGrant, async (request) => {
    const { localId, userId } = request.localAccess!;
    return cancelSuccessorPlan(localId, request.params.planId, userId);
  });

  app.patch<PlanParams>(`${base}/:planId`, adminGrant, async (request) => {
    const { localId, userId } = request.localAccess!;
    return patchSuccessorPlan(
      localId,
      request.params.planId,
      userId,
      patchBodySchema.parse(request.body),
    );
  });

  app.get<LocalParams>(base, read, async (request) => {
    const access = request.localAccess!;
    const scope = await listScopeForAccess(access);
    return listSuccessorPlans(access.localId, listQuerySchema.parse(request.query), scope);
  });

  app.get<PlanParams>(`${base}/:planId/preview`, read, async (request) => {
    const localId = request.localAccess!.localId;
    return previewSuccessorPlan(localId, request.params.planId);
  });
};