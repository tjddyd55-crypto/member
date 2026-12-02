import type { Prisma } from '@prisma/client';
import { parseWon, parseWonAllowZero, dueStanding } from '@member/gathering-domain';
import { AppError } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { assertPermission, requireGroupMember } from '../access.js';
import { writeGatheringAudit } from '../audit.js';
import { GatheringAuditAction } from '../constants.js';
import { assertGatheringWritable } from '../entitlement.js';
import { lockGroup } from '../locks.js';
import {
  ensureLegacySnapshotBeforeFirstLedgerPayment,
  recalcDueFromPayments,
} from './due-ledger-recalc.js';
import { lockGroupOpenYear, lockOpenYearById, lockOpenYearForInstant } from './years.js';

export type DueInput = {
  userId?: string;
  membershipId?: string;
  displayName?: string;
  manualPayerName?: string;
  year: number;
  amountWon?: number;
  paidAmountWon: number;
  paidAt?: string | null;
  status?: 'UNPAID' | 'PARTIAL' | 'PAID' | 'WAIVED';
  increment?: boolean;
  idempotencyKey?: string;
};

export async function upsertDue(actorId: string, groupId: string, input: DueInput) {
  const access = await requireGroupMember(actorId, groupId);
  assertPermission(access, 'FINANCE_WRITE');
  if (input.idempotencyKey?.trim()) {
    const existing = await prisma.gatheringMemberDuePayment.findFirst({
      where: { groupId, idempotencyKey: input.idempotencyKey.trim() },
      include: { due: { select: { id: true, status: true } } },
    });
    if (existing) {
      return { id: existing.due.id, status: existing.due.status, transactionId: existing.transactionId };
    }
  }

  const paidAt = parseOptionalDate(input.paidAt);
  const useLedgerPayment = input.increment === true && paidAt != null;

  if (useLedgerPayment) {
    const paymentWon = parseWon(input.paidAmountWon);
    if (!paymentWon.ok) throw new AppError(400, 'INVALID_AMOUNT', paymentWon.message);
    if (paymentWon.value <= 0) {
      throw new AppError(400, 'INVALID_AMOUNT', '납부금액을 입력하세요.');
    }
    return recordLedgerDuePayment(actorId, groupId, access.userId, input, paymentWon.value, paidAt);
  }

  const amount = parseWon(input.amountWon ?? 0);
  const paid = parseWonAllowZero(input.paidAmountWon);
  if (!amount.ok) throw new AppError(400, 'INVALID_AMOUNT', amount.message);
  if (!paid.ok) throw new AppError(400, 'INVALID_AMOUNT', paid.message);
  if (paid.value > amount.value) {
    throw new AppError(400, 'INVALID_AMOUNT', '납부액은 청구액을 넘을 수 없습니다.');
  }
  const status = input.status ?? dueStanding(amount.value, paid.value);
  const saved = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await assertGatheringWritable(tx, groupId);
    const member = await resolveDueMember(tx, groupId, input);
    const identity = {
      groupId,
      OR: [
        { membershipId: member.id },
        ...(member.userId ? [{ membershipId: null, userId: member.userId }] : []),
      ],
    };
    const existing = paidAt
      ? await tx.gatheringMemberDue.findFirst({
          where: { ...identity, paidAt, financeYear: { year: input.year } },
          select: { financeYearId: true },
        })
      : null;
    let year;
    if (existing) {
      year = await lockOpenYearById(tx, groupId, existing.financeYearId);
    } else if (paidAt) {
      year = await lockOpenYearForInstant(tx, groupId, paidAt);
    } else {
      year = await lockGroupOpenYear(tx, groupId, input.year);
    }
    if (year.year !== input.year) {
      throw new AppError(409, 'PAYMENT_YEAR_MISMATCH', '납부일은 그 회계연도에 속해야 합니다.');
    }
    const current = await tx.gatheringMemberDue.findFirst({
      where: { ...identity, financeYearId: year.id },
    });
    if (current) {
      const linked = await tx.gatheringMemberDuePayment.count({ where: { dueId: current.id } });
      if (linked > 0) {
        const paidChanged = paid.value !== current.paidAmountWon;
        const amountChanged = amount.value !== current.amountWon;
        const paidAtChanged =
          (paidAt?.getTime() ?? null) !== (current.paidAt?.getTime() ?? null);
        const statusChanged = status !== current.status;
        if (paidChanged || amountChanged || paidAtChanged || statusChanged) {
          throw new AppError(
            409,
            'DUE_LEDGER_PROTECTED',
            '장부에 연결된 회비 납부는 회원 회비 탭에서 관리하세요.',
          );
        }
      }
    }
    const data = {
      userId: member.userId,
      membershipId: member.id,
      amountWon: amount.value,
      paidAmountWon: paid.value,
      paidAt,
      status,
    };
    return current
      ? tx.gatheringMemberDue.update({ where: { id: current.id }, data })
      : tx.gatheringMemberDue.create({ data: { ...data, groupId, financeYearId: year.id } });
  });
  await writeGatheringAudit(prisma, {
    groupId,
    actorUserId: access.userId,
    action: GatheringAuditAction.DUE_UPSERT,
    targetType: 'GatheringMemberDue',
    targetId: saved.id,
  });
  return { id: saved.id, status: saved.status };
}

async function recordLedgerDuePayment(
  actorId: string,
  groupId: string,
  actorUserId: string,
  input: DueInput,
  paymentWon: number,
  paidAt: Date,
) {
  const saved = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await assertGatheringWritable(tx, groupId);
    const year = await lockOpenYearForInstant(tx, groupId, paidAt);
    if (year.year !== input.year) {
      throw new AppError(409, 'PAYMENT_YEAR_MISMATCH', '납부일은 그 회계연도에 속해야 합니다.');
    }
    const { member, manualName } = await resolvePaymentSubject(tx, groupId, input);
    const trimmedKey = input.idempotencyKey?.trim();
    if (trimmedKey) {
      const replay = await tx.gatheringMemberDuePayment.findFirst({
        where: { groupId, idempotencyKey: trimmedKey },
        include: { due: true },
      });
      if (replay) return { due: replay.due, transactionId: replay.transactionId };
    }
    const due = await findOrCreateDueForPayment(tx, {
      groupId,
      financeYearId: year.id,
      member,
      manualName,
    });
    await ensureLegacySnapshotBeforeFirstLedgerPayment(tx, due);
    const payerLabel =
      manualName ?? (member ? await displayNameForMember(tx, member) : '회원');
    const txn = await tx.gatheringFinanceTransaction.create({
      data: {
        groupId,
        eventId: null,
        financeYearId: year.id,
        direction: 'INCOME',
        kind: 'GENERAL',
        label: `회비 · ${payerLabel}`,
        amountWon: paymentWon,
        paidAt,
        relatedMembershipId: member?.id ?? null,
        counterpartyName: manualName,
        createdByUserId: actorId,
      },
    });
    const payment = await tx.gatheringMemberDuePayment.create({
      data: {
        groupId,
        dueId: due.id,
        transactionId: txn.id,
        idempotencyKey: trimmedKey || null,
        paidAmountWon: paymentWon,
        paidAt,
      },
    });
    await recalcDueFromPayments(tx, due.id);
    const updated = await tx.gatheringMemberDue.findUniqueOrThrow({ where: { id: due.id } });
    await writeGatheringAudit(tx, {
      groupId,
      actorUserId,
      action: GatheringAuditAction.FINANCE_WRITE,
      targetType: 'GatheringFinanceTransaction',
      targetId: txn.id,
      meta: { dueId: due.id, paymentId: payment.id },
    });
    return { due: updated, transactionId: txn.id };
  });
  await writeGatheringAudit(prisma, {
    groupId,
    actorUserId,
    action: GatheringAuditAction.DUE_UPSERT,
    targetType: 'GatheringMemberDue',
    targetId: saved.due.id,
  });
  return { id: saved.due.id, status: saved.due.status, transactionId: saved.transactionId };
}

async function resolvePaymentSubject(
  tx: Prisma.TransactionClient,
  groupId: string,
  input: DueInput,
): Promise<{
  member: { id: string; userId: string | null } | null;
  manualName: string | null;
}> {
  const manual = input.manualPayerName?.trim();
  if (manual) {
    if (input.membershipId || input.userId || input.displayName) {
      throw new AppError(400, 'INVALID_DUE_SUBJECT', '수동 이름과 회원 선택을 동시에 쓸 수 없습니다.');
    }
    return { member: null, manualName: manual };
  }
  const member = await resolveDueMember(tx, groupId, input, { allowPickOnly: true });
  return { member, manualName: null };
}

async function findOrCreateDueForPayment(
  tx: Prisma.TransactionClient,
  input: {
    groupId: string;
    financeYearId: string;
    member: { id: string; userId: string | null } | null;
    manualName: string | null;
  },
) {
  if (input.manualName) {
    const current = await tx.gatheringMemberDue.findFirst({
      where: {
        groupId: input.groupId,
        financeYearId: input.financeYearId,
        manualPayerName: input.manualName,
      },
    });
    if (current) return current;
    return tx.gatheringMemberDue.create({
      data: {
        groupId: input.groupId,
        financeYearId: input.financeYearId,
        manualPayerName: input.manualName,
        amountWon: 0,
        paidAmountWon: 0,
        status: 'UNPAID',
      },
    });
  }
  if (!input.member) throw new AppError(400, 'MEMBER_REQUIRED', '회원을 선택하세요.');
  const identity = {
    groupId: input.groupId,
    OR: [
      { membershipId: input.member.id },
      ...(input.member.userId ? [{ membershipId: null, userId: input.member.userId }] : []),
    ],
    financeYearId: input.financeYearId,
  };
  const current = await tx.gatheringMemberDue.findFirst({ where: identity });
  if (current) {
    if (!current.membershipId && input.member.id) {
      return tx.gatheringMemberDue.update({
        where: { id: current.id },
        data: { membershipId: input.member.id },
      });
    }
    return current;
  }
  return tx.gatheringMemberDue.create({
    data: {
      groupId: input.groupId,
      financeYearId: input.financeYearId,
      membershipId: input.member.id,
      userId: input.member.userId,
      amountWon: 0,
      paidAmountWon: 0,
      status: 'UNPAID',
    },
  });
}

async function displayNameForMember(
  tx: Prisma.TransactionClient,
  member: { id: string; userId: string | null },
) {
  const row = await tx.gatheringMembership.findUnique({
    where: { id: member.id },
    select: {
      manualDisplayName: true,
      user: { select: { gatheringProfile: { select: { displayName: true } } } },
    },
  });
  if (!row) return '회원';
  if (row.user?.gatheringProfile?.displayName) return row.user.gatheringProfile.displayName;
  if (row.manualDisplayName) return row.manualDisplayName;
  return '회원';
}

async function resolveDueMember(
  tx: Prisma.TransactionClient,
  groupId: string,
  input: DueInput,
  opts?: { allowPickOnly?: boolean },
) {
  const where = { groupId, status: 'ACTIVE' as const };
  if (input.membershipId || input.userId) {
    const member = await tx.gatheringMembership.findFirst({
      where: {
        ...where,
        id: input.membershipId,
        ...(input.userId ? { userId: input.userId } : {}),
      },
    });
    if (!member) throw new AppError(404, 'MEMBER_NOT_FOUND', '활동 중인 회원을 찾을 수 없습니다.');
    return member;
  }
  if (opts?.allowPickOnly) {
    throw new AppError(400, 'MEMBER_REQUIRED', '회원을 선택하세요.');
  }
  const name = input.displayName?.trim();
  if (!name) throw new AppError(400, 'MEMBER_REQUIRED', '회원 이름을 입력하세요.');
  const [match, second] = await tx.gatheringMembership.findMany({
    where: {
      ...where,
      OR: [
        { user: { gatheringProfile: { displayName: { contains: name } } } },
        { userId: null, manualDisplayName: { contains: name } },
      ],
    },
    take: 2,
  });
  if (!match) throw new AppError(404, 'MEMBER_NOT_FOUND', '그 이름의 회원을 찾을 수 없습니다.');
  if (second) throw new AppError(409, 'MEMBER_AMBIGUOUS', '같은 이름의 회원이 여러 명입니다. 더 정확히 입력하세요.');
  return match;
}

function parseOptionalDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new AppError(400, 'INVALID_DATE', '납부일이 올바르지 않습니다.');
  return date;
}