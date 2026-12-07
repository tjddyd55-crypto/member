import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { hasLocalPermission, localMemberGuard, type LocalAccess } from './access.js';
import {
  cancelOpenActiveSuccessorPlansInTx,
  lockEmergencyHandoverLocal,
  lockHandoverLocal,
  transferLocalOwnershipToNomineeInTx,
} from './handover-ownership.js';

type LocalParams = { Params: { localId: string } };
type RequestParams = LocalParams & { Params: { localId: string; id: string } };

const reasonSchema = z.string().trim().min(1).max(500);
const createBodySchema = z
  .object({
    nomineeMembershipId: z.string().cuid(),
    reason: reasonSchema,
  })
  .strict();

const decisionBodySchema = z
  .object({
    decisionNote: reasonSchema,
  })
  .strict();

const listItemSelect = {
  id: true,
  status: true,
  nomineeMembershipId: true,
  requestedAt: true,
  decidedAt: true,
  reason: true,
  decisionNote: true,
} as const;

function notFound() {
  return new AppError(404, 'EMERGENCY_HANDOVER_NOT_FOUND', '비상 인계 요청을 찾을 수 없습니다.');
}

function invalidState() {
  return new AppError(409, 'EMERGENCY_HANDOVER_STATE', '현재 상태에서는 이 작업을 할 수 없습니다.');
}

function selfNominee() {
  return new AppError(409, 'EMERGENCY_HANDOVER_SELF', '본인을 비상 인계 후보로 지정할 수 없습니다.');
}

function duplicateRequest() {
  return new AppError(409, 'EMERGENCY_HANDOVER_EXISTS', '이미 처리 중인 비상 인계 요청이 있습니다.');
}

async function assertOwnerOnly(access: LocalAccess) {
  if (access.role !== 'LOCAL_OWNER') {
    throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
  }
}

async function assertCanReadEmergencyHandovers(access: LocalAccess) {
  if (access.role === 'LOCAL_OWNER') {
    return;
  }
  if (await hasLocalPermission(access, 'positions.manage')) {
    return;
  }
  throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
}

async function validateNominee(localId: string, nomineeMembershipId: string, ownerMembershipId: string) {
  if (nomineeMembershipId === ownerMembershipId) {
    throw selfNominee();
  }
  const membership = await prisma.localMembership.findFirst({
    where: { id: nomineeMembershipId, localId },
    select: { id: true, status: true },
  });
  if (!membership) {
    throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
  }
  if (membership.status !== 'ACTIVE') {
    throw new AppError(409, 'SUCCESSOR_NOT_ACTIVE', '후보는 활성 로컬 멤버십이 있어야 합니다.');
  }
}

export async function createEmergencyHandoverRequest(
  localId: string,
  nomineeMembershipId: string,
  reason: string,
  requestedByUserId: string,
  ownerMembershipId: string,
) {
  await validateNominee(localId, nomineeMembershipId, ownerMembershipId);

  return prisma.$transaction(async (tx) => {
    await lockEmergencyHandoverLocal(tx, localId);

    const pending = await tx.localEmergencyHandover.findFirst({
      where: { localId, status: 'REQUESTED' },
      select: { id: true },
    });
    if (pending) {
      throw duplicateRequest();
    }

    const created = await tx.localEmergencyHandover.create({
      data: {
        localId,
        nomineeMembershipId,
        reason,
        status: 'REQUESTED',
        requestedByUserId,
      },
      select: listItemSelect,
    });

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_EMERGENCY_HANDOVER_REQUESTED',
        localId,
        actorUserId: requestedByUserId,
        targetType: 'LocalEmergencyHandover',
        targetId: created.id,
        metaJson: JSON.stringify({
          id: created.id,
          nomineeMembershipId: created.nomineeMembershipId,
        }),
      },
    });

    return { item: created };
  }, { isolationLevel: 'ReadCommitted' });
}

export async function createEmergencyHandoverRequestByAdmin(
  actor: { id: string; loginId: string },
  localId: string,
  nomineeMembershipId: string,
  reason: string,
) {
  const owner = await prisma.localMembership.findFirst({
    where: { localId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  if (!owner) {
    throw new AppError(409, 'HANDOVER_OWNER_AMBIGUOUS', '현재 로컬 소유자를 하나로 특정할 수 없습니다.');
  }

  await validateNominee(localId, nomineeMembershipId, owner.id);

  return prisma.$transaction(async (tx) => {
    await lockEmergencyHandoverLocal(tx, localId);

    const pending = await tx.localEmergencyHandover.findFirst({
      where: { localId, status: 'REQUESTED' },
      select: { id: true },
    });
    if (pending) {
      throw duplicateRequest();
    }

    const created = await tx.localEmergencyHandover.create({
      data: {
        localId,
        nomineeMembershipId,
        reason,
        status: 'REQUESTED',
        requestedByAdminId: actor.id,
      },
      select: listItemSelect,
    });

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_EMERGENCY_HANDOVER_REQUESTED',
        localId,
        targetType: 'LocalEmergencyHandover',
        targetId: created.id,
        metaJson: JSON.stringify({
          id: created.id,
          nomineeMembershipId: created.nomineeMembershipId,
          requestedByAdminId: actor.id,
        }),
      },
    });

    return { item: created };
  }, { isolationLevel: 'ReadCommitted' });
}

export async function listEmergencyHandovers(localId: string) {
  const items = await prisma.localEmergencyHandover.findMany({
    where: { localId },
    orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
    select: listItemSelect,
  });
  return { items };
}

export async function cancelEmergencyHandoverRequest(
  localId: string,
  requestId: string,
  actorUserId: string,
) {
  return prisma.$transaction(async (tx) => {
    const row = await tx.localEmergencyHandover.findFirst({
      where: { id: requestId, localId },
      select: { id: true, status: true, requestedByUserId: true },
    });
    if (!row) {
      throw notFound();
    }
    if (row.requestedByUserId !== actorUserId) {
      throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
    }

    const cancelledAt = new Date();
    const updated = await tx.localEmergencyHandover.updateMany({
      where: { id: requestId, localId, status: 'REQUESTED' },
      data: { status: 'CANCELLED', decidedAt: cancelledAt },
    });
    if (updated.count !== 1) {
      throw invalidState();
    }

    return { item: { id: requestId, status: 'CANCELLED' as const, decidedAt: cancelledAt } };
  }, { isolationLevel: 'ReadCommitted' });
}

export async function cancelEmergencyHandoverRequestByAdmin(
  actor: { id: string },
  localId: string,
  requestId: string,
) {
  return prisma.$transaction(async (tx) => {
    const row = await tx.localEmergencyHandover.findFirst({
      where: { id: requestId, localId },
      select: { id: true },
    });
    if (!row) {
      throw notFound();
    }

    const cancelledAt = new Date();
    const updated = await tx.localEmergencyHandover.updateMany({
      where: { id: requestId, localId, status: 'REQUESTED' },
      data: { status: 'CANCELLED', decidedAt: cancelledAt, decidedByAdminId: actor.id },
    });
    if (updated.count !== 1) {
      throw invalidState();
    }

    return { item: { id: requestId, status: 'CANCELLED' as const, decidedAt: cancelledAt } };
  }, { isolationLevel: 'ReadCommitted' });
}

export async function rejectEmergencyHandoverRequest(
  actor: { id: string; loginId: string },
  localId: string,
  requestId: string,
  decisionNote: string,
) {
  return prisma.$transaction(async (tx) => {
    const row = await tx.localEmergencyHandover.findFirst({
      where: { id: requestId, localId },
      select: { id: true },
    });
    if (!row) {
      throw notFound();
    }

    const decidedAt = new Date();
    const updated = await tx.localEmergencyHandover.updateMany({
      where: { id: requestId, localId, status: 'REQUESTED' },
      data: {
        status: 'REJECTED',
        decidedAt,
        decidedByAdminId: actor.id,
        decisionNote,
      },
    });
    if (updated.count !== 1) {
      throw invalidState();
    }

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_EMERGENCY_HANDOVER_REJECTED',
        localId,
        targetType: 'LocalEmergencyHandover',
        targetId: requestId,
        metaJson: JSON.stringify({
          requestId,
          decidedByAdminId: actor.id,
        }),
      },
    });

    return { item: { id: requestId, status: 'REJECTED' as const, decidedAt, decisionNote } };
  }, { isolationLevel: 'ReadCommitted' });
}

export async function approveEmergencyHandoverRequest(
  actor: { id: string; loginId: string },
  localId: string,
  requestId: string,
  decisionNote: string,
) {
  return prisma.$transaction(async (tx) => {
    await lockHandoverLocal(tx, localId);

    const row = await tx.localEmergencyHandover.findFirst({
      where: { id: requestId, localId },
      select: { id: true, nomineeMembershipId: true, status: true },
    });
    if (!row) {
      throw notFound();
    }

    const decidedAt = new Date();
    const approved = await tx.localEmergencyHandover.updateMany({
      where: { id: requestId, localId, status: 'REQUESTED' },
      data: {
        status: 'APPROVED',
        decidedAt,
        decidedByAdminId: actor.id,
        decisionNote,
      },
    });
    if (approved.count !== 1) {
      throw invalidState();
    }

    const transfer = await transferLocalOwnershipToNomineeInTx(
      tx,
      localId,
      row.nomineeMembershipId,
      {
        actorAdminId: actor.id,
        actorLabel: actor.loginId,
        note: 'P5-05 emergency handover',
      },
      decidedAt,
    );

    const appliedAt = decidedAt;
    const applied = await tx.localEmergencyHandover.updateMany({
      where: { id: requestId, localId, status: 'APPROVED', appliedAt: null },
      data: {
        appliedAt,
        previousOwnerMembershipId: transfer.ownerChanged ? transfer.previousOwnerMembershipId : null,
      },
    });
    if (applied.count !== 1) {
      throw invalidState();
    }

    await cancelOpenActiveSuccessorPlansInTx(tx, localId, appliedAt);

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_EMERGENCY_HANDOVER_APPROVED',
        localId,
        targetType: 'LocalEmergencyHandover',
        targetId: requestId,
        metaJson: JSON.stringify({
          requestId,
          previousOwnerMembershipId: transfer.previousOwnerMembershipId,
          newOwnerMembershipId: transfer.newOwnerMembershipId,
          decidedByAdminId: actor.id,
        }),
      },
    });

    return {
      item: {
        id: requestId,
        status: 'APPROVED' as const,
        decidedAt,
        decisionNote,
        appliedAt,
        previousOwnerMembershipId: transfer.previousOwnerMembershipId,
        newOwnerMembershipId: transfer.newOwnerMembershipId,
      },
    };
  }, { isolationLevel: 'ReadCommitted' });
}

export const localEmergencyHandoverRoutes: FastifyPluginAsync = async (app) => {
  const base = '/api/local/:localId/emergency-handovers';

  app.post<LocalParams>(base, {
    preHandler: [
      app.authenticateGathering,
      async (request) => {
        await localMemberGuard(request);
        await assertOwnerOnly(request.localAccess!);
      },
    ],
    async handler(request) {
      const { localId, userId, membershipId } = request.localAccess!;
      const body = createBodySchema.parse(request.body);
      return createEmergencyHandoverRequest(
        localId,
        body.nomineeMembershipId,
        body.reason,
        userId,
        membershipId,
      );
    },
  });

  app.get<LocalParams>(base, {
    preHandler: [
      app.authenticateGathering,
      async (request) => {
        await localMemberGuard(request);
        await assertCanReadEmergencyHandovers(request.localAccess!);
      },
    ],
    async handler(request) {
      return listEmergencyHandovers(request.localAccess!.localId);
    },
  });

  app.post<RequestParams>(`${base}/:id/cancel`, {
    preHandler: [
      app.authenticateGathering,
      async (request) => {
        await localMemberGuard(request);
        await assertOwnerOnly(request.localAccess!);
      },
    ],
    async handler(request) {
      const { localId, userId, membershipId } = request.localAccess!;
      return cancelEmergencyHandoverRequest(localId, request.params.id, userId);
    },
  });
};