import type { PositionOrganization } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import {
  hasLocalPermission,
  localMemberGuard,
  type LocalAccess,
} from './access.js';
import {
  type HandoverOwnershipTx,
  lockHandoverLocal,
  transferLocalOwnershipToNomineeInTx,
} from './handover-ownership.js';

type LocalParams = { Params: { localId: string } };
type PlanParams = LocalParams & { Params: { localId: string; planId: string } };

type HandoverTx = HandoverOwnershipTx;

function planNotFound() {
  return new AppError(404, 'SUCCESSOR_PLAN_NOT_FOUND', '차기 회장 지정 기록을 찾을 수 없습니다.');
}

function invalidPlanState() {
  return new AppError(409, 'SUCCESSOR_PLAN_STATE', '현재 상태에서는 이 작업을 할 수 없습니다.');
}

async function assertNomineeStillValid(
  tx: HandoverTx,
  localId: string,
  plan: {
    nomineeMemberProfileId: string;
    nomineeMembershipId: string;
  },
) {
  const profile = await tx.memberProfile.findFirst({
    where: {
      id: plan.nomineeMemberProfileId,
      localId,
      deletedAt: null,
    },
    select: { id: true, membership: { select: { id: true, status: true, memberProfileId: true } } },
  });
  if (!profile?.membership || profile.membership.memberProfileId !== profile.id) {
    throw new AppError(409, 'SUCCESSOR_NOT_LINKED', '후보 회원이 로컬 멤버십과 연결되어 있지 않습니다.');
  }
  if (profile.membership.id !== plan.nomineeMembershipId) {
    throw new AppError(409, 'SUCCESSOR_NOT_LINKED', '후보 회원이 로컬 멤버십과 연결되어 있지 않습니다.');
  }
  if (profile.membership.status !== 'ACTIVE') {
    throw new AppError(409, 'SUCCESSOR_NOT_ACTIVE', '후보는 활성 로컬 멤버십이 있어야 합니다.');
  }
}

function assertEffectiveDateDue(effectiveDate: Date | null, now: Date) {
  if (!effectiveDate) {
    throw new AppError(409, 'HANDOVER_EFFECTIVE_DATE_REQUIRED', '효력일이 설정되어 있어야 합니다.');
  }
  if (effectiveDate.getTime() > now.getTime()) {
    throw new AppError(409, 'HANDOVER_NOT_DUE', '아직 효력일이 도래하지 않았습니다.');
  }
}

/** 인계 적용 시 ACCEPTED→APPLIED 전환 updateMany 조건 (테스트 고정용) */
export function acceptedDueSuccessorPlanApplyWhere(planId: string, now: Date) {
  return {
    id: planId,
    status: 'ACCEPTED' as const,
    effectiveDate: { lte: now },
  };
}

export type ApplyHandoverResult = {
  plan: {
    id: string;
    status: 'APPLIED';
    appliedAt: Date;
    organization: PositionOrganization;
    targetYear: number;
  };
  ownerChanged: boolean;
  previousOwnerMembershipId: string | null;
  newOwnerMembershipId: string;
};

export async function applyHandoverPlanInTransaction(
  localId: string,
  planId: string,
  actorUserId: string,
  _actorMembershipId: string,
  now = new Date(),
): Promise<ApplyHandoverResult> {
  return prisma.$transaction(async (tx) => {
    await lockHandoverLocal(tx, localId);

    const plan = await tx.localSuccessorPlan.findFirst({
      where: { id: planId, localId },
      select: {
        id: true,
        status: true,
        organization: true,
        targetYear: true,
        effectiveDate: true,
        nomineeMemberProfileId: true,
        nomineeMembershipId: true,
      },
    });
    if (!plan) {
      throw planNotFound();
    }

    if (plan.status === 'APPLIED') {
      const applied = await tx.localSuccessorPlan.findFirstOrThrow({
        where: { id: plan.id },
        select: { id: true, appliedAt: true, organization: true, targetYear: true },
      });
      return {
        plan: {
          id: applied.id,
          status: 'APPLIED',
          appliedAt: applied.appliedAt ?? now,
          organization: applied.organization,
          targetYear: applied.targetYear,
        },
        ownerChanged: false,
        previousOwnerMembershipId: null,
        newOwnerMembershipId: plan.nomineeMembershipId,
      };
    }

    if (plan.status !== 'ACCEPTED') {
      throw invalidPlanState();
    }

    assertEffectiveDateDue(plan.effectiveDate, now);
    await assertNomineeStillValid(tx, localId, plan);

    if (plan.organization !== 'ACTIVE') {
      throw new AppError(
        409,
        'HANDOVER_ORGANIZATION_NOT_OWNER',
        '소유권 이전은 ACTIVE 조직의 차기 회장 지정에만 적용됩니다.',
      );
    }

    const transfer = await transferLocalOwnershipToNomineeInTx(
      tx,
      localId,
      plan.nomineeMembershipId,
      {
        actorAdminId: actorUserId,
        actorLabel: 'local-handover',
        note: 'P5-04 handover',
      },
      now,
    );

    const appliedAt = now;
    const applied = await tx.localSuccessorPlan.updateMany({
      where: acceptedDueSuccessorPlanApplyWhere(plan.id, now),
      data: {
        status: 'APPLIED',
        appliedAt,
        appliedByUserId: actorUserId,
        previousOwnerMembershipId: transfer.ownerChanged ? transfer.previousOwnerMembershipId : null,
      },
    });
    if (applied.count !== 1) {
      throw invalidPlanState();
    }

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_HANDOVER_APPLIED',
        localId,
        actorUserId,
        targetType: 'LocalSuccessorPlan',
        targetId: plan.id,
        metaJson: JSON.stringify({
          planId: plan.id,
          previousOwnerMembershipId: transfer.previousOwnerMembershipId,
          newOwnerMembershipId: transfer.newOwnerMembershipId,
          targetYear: plan.targetYear,
          organization: plan.organization,
          grantsEnforced: transfer.grantsEnforcedActivated,
        }),
      },
    });

    return {
      plan: {
        id: plan.id,
        status: 'APPLIED' as const,
        appliedAt,
        organization: plan.organization,
        targetYear: plan.targetYear,
      },
      ownerChanged: transfer.ownerChanged,
      previousOwnerMembershipId: transfer.previousOwnerMembershipId,
      newOwnerMembershipId: transfer.newOwnerMembershipId,
    };
  }, { isolationLevel: 'ReadCommitted' });
}

async function assertCanApplyHandover(access: LocalAccess, planId: string) {
  if (access.role === 'LOCAL_OWNER') {
    return;
  }
  const plan = await prisma.localSuccessorPlan.findFirst({
    where: { id: planId, localId: access.localId },
    select: { nomineeMembershipId: true },
  });
  if (!plan) {
    throw planNotFound();
  }
  if (plan.nomineeMembershipId === access.membershipId) {
    return;
  }
  throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
}

async function handoverApplyGuard(request: Parameters<typeof localMemberGuard>[0] & { params: { planId: string } }) {
  await localMemberGuard(request);
  await assertCanApplyHandover(request.localAccess!, request.params.planId);
}

async function findDueActiveAcceptedPlan(localId: string, now: Date) {
  return prisma.localSuccessorPlan.findFirst({
    where: {
      localId,
      organization: 'ACTIVE',
      status: 'ACCEPTED',
      effectiveDate: { lte: now },
    },
    orderBy: [{ effectiveDate: 'asc' }, { id: 'asc' }],
    select: { id: true, nomineeMembershipId: true },
  });
}

async function assertCanEvaluateHandover(access: LocalAccess, now: Date) {
  if (access.role === 'LOCAL_OWNER') {
    return;
  }
  const due = await findDueActiveAcceptedPlan(access.localId, now);
  if (due && due.nomineeMembershipId === access.membershipId) {
    return;
  }
  throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
}

async function assertCanReadHandoverStatus(access: LocalAccess) {
  if (access.role === 'LOCAL_OWNER') {
    return;
  }
  if (await hasLocalPermission(access, 'positions.manage')) {
    return;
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

async function handoverStatusGuard(request: Parameters<typeof localMemberGuard>[0]) {
  await localMemberGuard(request);
  await assertCanReadHandoverStatus(request.localAccess!);
}

async function evaluateDueHandovers(localId: string, actorUserId: string, actorMembershipId: string, now = new Date()) {
  const due = await findDueActiveAcceptedPlan(localId, now);
  if (!due) {
    return { applied: [] as ApplyHandoverResult[] };
  }
  const result = await applyHandoverPlanInTransaction(localId, due.id, actorUserId, actorMembershipId, now);
  return { applied: [result] };
}

async function getHandoverStatus(localId: string, now = new Date()) {
  const local = await prisma.local.findUniqueOrThrow({
    where: { id: localId },
    select: { permissionGrantsEnforced: true },
  });
  const duePlans = await prisma.localSuccessorPlan.findMany({
    where: {
      localId,
      status: 'ACCEPTED',
      effectiveDate: { lte: now },
    },
    orderBy: [{ effectiveDate: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      targetYear: true,
      effectiveDate: true,
      status: true,
      organization: true,
    },
  });
  return {
    permissionGrantsEnforced: local.permissionGrantsEnforced,
    duePlans: duePlans.map((p) => ({
      id: p.id,
      targetYear: p.targetYear,
      effectiveDate: p.effectiveDate,
      status: p.status,
      organization: p.organization,
    })),
  };
}

export const localHandoverApplyRoutes: FastifyPluginAsync = async (app) => {
  app.post<PlanParams>(
    '/api/local/:localId/successor-plans/:planId/apply',
    { preHandler: [app.authenticateGathering, handoverApplyGuard] },
    async (request) => {
      const { localId, userId, membershipId } = request.localAccess!;
      return applyHandoverPlanInTransaction(localId, request.params.planId, userId, membershipId);
    },
  );

  app.post<LocalParams>(
    '/api/local/:localId/handovers/evaluate',
    {
      preHandler: [
        app.authenticateGathering,
        async (request) => {
          await localMemberGuard(request);
          await assertCanEvaluateHandover(request.localAccess!, new Date());
        },
      ],
    },
    async (request) => {
      const { localId, userId, membershipId } = request.localAccess!;
      return evaluateDueHandovers(localId, userId, membershipId);
    },
  );

  app.get<LocalParams>(
    '/api/local/:localId/handovers/status',
    { preHandler: [app.authenticateGathering, handoverStatusGuard] },
    async (request) => {
      const localId = request.localAccess!.localId;
      return getHandoverStatus(localId);
    },
  );
};