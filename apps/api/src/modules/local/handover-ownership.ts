import type { LocalOwnerAssignmentAction } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import {
  GRANTABLE_PERMISSION_KEYS,
  type GrantableLocalPermissionKey,
} from './access.js';
import { createMemberPermissionGrantsInTx } from './permission-grants.js';

export type HandoverOwnershipTx = Pick<
  typeof import('../../lib/prisma.js').prisma,
  | '$executeRaw'
  | 'localSuccessorPlan'
  | 'localMembership'
  | 'local'
  | 'memberProfile'
  | 'localOwnerAssignment'
  | 'localPermissionGrant'
  | 'auditLog'
>;

export async function lockHandoverLocal(tx: HandoverOwnershipTx, localId: string) {
  const scopeKey = `local-handover:${localId}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
}

export async function lockEmergencyHandoverLocal(tx: HandoverOwnershipTx, localId: string) {
  const scopeKey = `local-emergency-handover:${localId}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
}

export async function recordOwnerAssignmentInTx(
  tx: HandoverOwnershipTx,
  localId: string,
  membershipId: string,
  action: LocalOwnerAssignmentAction,
  actorAdminId: string,
  actorLabel: string,
  note: string,
) {
  await tx.localOwnerAssignment.create({
    data: {
      localId,
      membershipId,
      action,
      actorAdminId,
      actorLabel,
      note,
    },
  });
}

export async function assertSingleActiveOwnerInTx(tx: HandoverOwnershipTx, localId: string) {
  const owners = await tx.localMembership.findMany({
    where: { localId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  if (owners.length !== 1) {
    throw new AppError(409, 'HANDOVER_OWNER_AMBIGUOUS', '현재 로컬 소유자를 하나로 특정할 수 없습니다.');
  }
  return owners[0]!.id;
}

async function findActivePermissionGrant(
  tx: HandoverOwnershipTx,
  localId: string,
  membershipId: string,
  permissionKey: string,
  now: Date,
) {
  return tx.localPermissionGrant.findFirst({
    where: {
      localId,
      membershipId,
      permissionKey,
      revokedAt: null,
      startsAt: { lte: now },
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
    },
    select: { id: true },
  });
}

async function findEarliestScheduledPermissionGrant(
  tx: HandoverOwnershipTx,
  localId: string,
  membershipId: string,
  permissionKey: string,
  now: Date,
) {
  return tx.localPermissionGrant.findFirst({
    where: {
      localId,
      membershipId,
      permissionKey,
      revokedAt: null,
      startsAt: { gt: now },
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
    },
    orderBy: { startsAt: 'asc' },
    select: { id: true, startsAt: true },
  });
}

export async function backfillLocalAdminGrantsInTx(
  tx: HandoverOwnershipTx,
  localId: string,
  actorUserId: string,
  actorMembershipId: string,
  excludeMembershipId: string,
  now: Date,
) {
  const admins = await tx.localMembership.findMany({
    where: {
      localId,
      status: 'ACTIVE',
      role: 'LOCAL_ADMIN',
      id: { not: excludeMembershipId },
    },
    select: { id: true },
  });

  for (const admin of admins) {
    const missingKeys: GrantableLocalPermissionKey[] = [];
    for (const permissionKey of GRANTABLE_PERMISSION_KEYS) {
      const active = await findActivePermissionGrant(tx, localId, admin.id, permissionKey, now);
      if (active) {
        continue;
      }

      const scheduled = await findEarliestScheduledPermissionGrant(
        tx,
        localId,
        admin.id,
        permissionKey,
        now,
      );
      if (scheduled) {
        await tx.localPermissionGrant.create({
          data: {
            localId,
            membershipId: admin.id,
            permissionKey,
            grantedByUserId: actorUserId,
            startsAt: now,
            endsAt: scheduled.startsAt,
            note: 'P5-04 handover admin grant bridge until scheduled',
          },
        });
        continue;
      }

      missingKeys.push(permissionKey);
    }
    if (missingKeys.length === 0) {
      continue;
    }
    await createMemberPermissionGrantsInTx(tx, {
      localId,
      actorUserId,
      actorMembershipId,
      membershipId: admin.id,
      permissionKeys: missingKeys,
      recordGrantAudit: false,
      startsAt: now,
      endsAt: null,
      note: 'P5-04 handover admin grant backfill',
      reuseOverlapping: true,
      allowedTargetRoles: ['LOCAL_ADMIN'],
    });
  }
}

export async function assertActiveNomineeMembershipInTx(
  tx: HandoverOwnershipTx,
  localId: string,
  nomineeMembershipId: string,
) {
  const membership = await tx.localMembership.findFirst({
    where: { id: nomineeMembershipId, localId },
    select: { id: true, status: true },
  });
  if (!membership || membership.status !== 'ACTIVE') {
    throw new AppError(409, 'SUCCESSOR_NOT_ACTIVE', '후보는 활성 로컬 멤버십이 있어야 합니다.');
  }
}

export type OwnershipTransferAssignmentActor = {
  actorAdminId: string;
  actorLabel: string;
  note: string;
};

export type TransferLocalOwnershipResult = {
  ownerChanged: boolean;
  previousOwnerMembershipId: string | null;
  newOwnerMembershipId: string;
  grantsEnforcedActivated: boolean;
  enforcementActorUserId: string;
  enforcementActorMembershipId: string;
};

export async function transferLocalOwnershipToNomineeInTx(
  tx: HandoverOwnershipTx,
  localId: string,
  nomineeMembershipId: string,
  assignmentActor: OwnershipTransferAssignmentActor,
  now: Date,
): Promise<TransferLocalOwnershipResult> {
  await assertActiveNomineeMembershipInTx(tx, localId, nomineeMembershipId);

  const currentOwnerId = await assertSingleActiveOwnerInTx(tx, localId);
  const nomineeIsOwner = currentOwnerId === nomineeMembershipId;
  let previousOwnerMembershipId: string | null = null;
  let ownerChanged = false;

  if (!nomineeIsOwner) {
    previousOwnerMembershipId = currentOwnerId;
    const revoked = await tx.localMembership.updateMany({
      where: { id: currentOwnerId, localId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
      data: { role: 'MEMBER' },
    });
    if (revoked.count !== 1) {
      throw new AppError(409, 'HANDOVER_OWNER_AMBIGUOUS', '현재 로컬 소유자를 하나로 특정할 수 없습니다.');
    }
    await recordOwnerAssignmentInTx(
      tx,
      localId,
      currentOwnerId,
      'REVOKED',
      assignmentActor.actorAdminId,
      assignmentActor.actorLabel,
      assignmentActor.note,
    );

    const appointed = await tx.localMembership.updateMany({
      where: { id: nomineeMembershipId, localId, status: 'ACTIVE' },
      data: { role: 'LOCAL_OWNER' },
    });
    if (appointed.count !== 1) {
      throw new AppError(409, 'SUCCESSOR_NOT_ACTIVE', '후보는 활성 로컬 멤버십이 있어야 합니다.');
    }
    await recordOwnerAssignmentInTx(
      tx,
      localId,
      nomineeMembershipId,
      'APPOINTED',
      assignmentActor.actorAdminId,
      assignmentActor.actorLabel,
      assignmentActor.note,
    );
    ownerChanged = true;
  }

  const newOwnerMembershipId = nomineeIsOwner ? currentOwnerId : nomineeMembershipId;
  const newOwner = await tx.localMembership.findUniqueOrThrow({
    where: { id: newOwnerMembershipId },
    select: { userId: true },
  });

  const localBeforeEnforce = await tx.local.findUniqueOrThrow({
    where: { id: localId },
    select: { permissionGrantsEnforced: true },
  });
  const grantsEnforcedActivated = !localBeforeEnforce.permissionGrantsEnforced;

  if (grantsEnforcedActivated) {
    await tx.local.update({
      where: { id: localId },
      data: { permissionGrantsEnforced: true },
    });
    await backfillLocalAdminGrantsInTx(
      tx,
      localId,
      newOwner.userId,
      newOwnerMembershipId,
      newOwnerMembershipId,
      now,
    );
  }

  return {
    ownerChanged,
    previousOwnerMembershipId,
    newOwnerMembershipId,
    grantsEnforcedActivated,
    enforcementActorUserId: newOwner.userId,
    enforcementActorMembershipId: newOwnerMembershipId,
  };
}

const OPEN_ACTIVE_SUCCESSOR_STATUSES = ['NOMINATED', 'ACCEPTED'] as const;

export async function cancelOpenActiveSuccessorPlansInTx(
  tx: HandoverOwnershipTx,
  localId: string,
  now: Date,
  cancelledByUserId?: string,
) {
  await tx.localSuccessorPlan.updateMany({
    where: {
      localId,
      organization: 'ACTIVE',
      status: { in: [...OPEN_ACTIVE_SUCCESSOR_STATUSES] },
    },
    data: {
      status: 'CANCELLED',
      cancelledAt: now,
      ...(cancelledByUserId ? { cancelledByUserId } : {}),
    },
  });
}