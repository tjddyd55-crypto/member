import type {
  GatheringEntryDirection,
  GatheringFinanceTransaction,
  GatheringTransactionKind,
  Prisma,
} from '@prisma/client';
import { Prisma as PrismaRuntime } from '@prisma/client';
import { dueStanding, parseWon } from '@member/gathering-domain';
import { AppError } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { assertPermission, requireGroupMember } from '../access.js';
import { writeGatheringAudit } from '../audit.js';
import { GatheringAuditAction } from '../constants.js';
import { assertGatheringWritable } from '../entitlement.js';
import { lockGroup } from '../locks.js';
import { findYearContaining, lockGroupOpenYear, lockOpenYearById, lockOpenYearForInstant } from './years.js';

export type TransactionInput = {
  direction: GatheringEntryDirection;
  label: string;
  amountWon: number;
  paidAt: string;
  note?: string | null;
  adjustment?: boolean;
  year?: number;
  kind?: GatheringTransactionKind;
  carryOverSourceYear?: number;
  relatedMembershipId?: string | null;
  counterpartyName?: string | null;
};

export async function createTransaction(
  userId: string,
  groupId: string,
  eventId: string | null,
  input: TransactionInput,
) {
  const access = await requireGroupMember(userId, groupId);
  assertPermission(access, 'FINANCE_WRITE');
  const parsed = parseTransaction(input);
  if (eventId !== null) await requireEvent(groupId, eventId);
  if (parsed.kind === 'CARRY_OVER' && eventId !== null) {
    throw new AppError(400, 'CARRY_OVER_EVENT_FORBIDDEN', '이월 수입은 행사에 연결할 수 없습니다.');
  }
  const created = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await assertGatheringWritable(tx, groupId);
    const year = await lockOpenYearForInstant(tx, groupId, parsed.paidAt);
    assertSelectedYear(year.year, eventId === null ? input.year : undefined);
    await assertCarryOverAllowed(tx, groupId, year, parsed, eventId);
    if (parsed.relatedMembershipId) {
      await requireMembership(tx, groupId, parsed.relatedMembershipId);
    }
    let row: GatheringFinanceTransaction;
    try {
      row = await tx.gatheringFinanceTransaction.create({
      data: {
        groupId,
        eventId,
        financeYearId: year.id,
        direction: parsed.direction,
        kind: parsed.kind,
        label: parsed.label,
        amountWon: parsed.amountWon,
        paidAt: parsed.paidAt,
        note: parsed.note,
        adjustment: parsed.adjustment,
        carryOverSourceYear: parsed.carryOverSourceYear,
        relatedMembershipId: parsed.relatedMembershipId,
        counterpartyName: parsed.counterpartyName,
        createdByUserId: userId,
      },
      });
    } catch (error) {
      if (
        error instanceof PrismaRuntime.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        parsed.kind === 'CARRY_OVER'
      ) {
        throw new AppError(409, 'CARRY_OVER_DUPLICATE', '이 연도에 이미 수동 이월 수입이 있습니다.');
      }
      throw error;
    }
    await writeGatheringAudit(tx, {
      groupId,
      actorUserId: access.userId,
      action: GatheringAuditAction.FINANCE_WRITE,
      targetType: 'GatheringFinanceTransaction',
      targetId: row.id,
    });
    return { row, fiscalYear: year.year };
  });
  return presentTransaction(created.row, created.fiscalYear);
}

export async function updateTransaction(
  userId: string,
  groupId: string,
  transactionId: string,
  input: TransactionInput,
) {
  const access = await requireGroupMember(userId, groupId);
  assertPermission(access, 'FINANCE_WRITE');
  const updated = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await assertGatheringWritable(tx, groupId);
    const current = await requireMutable(tx, groupId, transactionId);
    const duePayment = await tx.gatheringMemberDuePayment.findUnique({
      where: { transactionId: current.id },
    });
    if (input.kind !== undefined && input.kind !== current.kind) {
      if (duePayment) {
        throw new AppError(
          409,
          'DUE_LINKED_TRANSACTION',
          '회비 거래는 회원 회비 탭에서 관리하세요.',
        );
      }
      throw new AppError(400, 'TRANSACTION_KIND_IMMUTABLE', '거래 종류는 수정할 수 없습니다.');
    }
    const carryOverSourceYear =
      input.carryOverSourceYear !== undefined
        ? input.carryOverSourceYear
        : (current.carryOverSourceYear ?? undefined);
    const parsed = parseTransaction({ ...input, kind: current.kind, carryOverSourceYear });
    if (duePayment) {
      if (parsed.direction !== 'INCOME' || current.direction !== 'INCOME' || current.eventId !== null) {
        throw new AppError(409, 'DUE_LINKED_TRANSACTION', dueLinkedMessage);
      }
      if (parsed.paidAt.getTime() !== current.paidAt.getTime()) {
        const containing = await findYearContaining(tx, groupId, parsed.paidAt);
        if (!containing || containing.id !== current.financeYearId) {
          throw new AppError(409, 'DUE_LINKED_TRANSACTION', dueLinkedMessage);
        }
      }
    }
    let year = await lockOpenYearById(tx, groupId, current.financeYearId);
    if (parsed.paidAt.getTime() !== current.paidAt.getTime()) {
      year = await lockOpenYearForInstant(tx, groupId, parsed.paidAt);
      assertSelectedYear(year.year, current.eventId === null ? input.year : undefined);
    }
    const eventId = current.eventId;
    if (parsed.kind === 'CARRY_OVER' && eventId !== null) {
      throw new AppError(400, 'CARRY_OVER_EVENT_FORBIDDEN', '이월 수입은 행사에 연결할 수 없습니다.');
    }
    await assertCarryOverAllowed(tx, groupId, year, parsed, eventId, current.id);
    if (parsed.relatedMembershipId) {
      await requireMembership(tx, groupId, parsed.relatedMembershipId);
    }
    let row: GatheringFinanceTransaction;
    try {
      row = await tx.gatheringFinanceTransaction.update({
        where: { id: current.id },
        data: {
          financeYearId: year.id,
          direction: parsed.direction,
          kind: parsed.kind,
          label: parsed.label,
          amountWon: parsed.amountWon,
          paidAt: parsed.paidAt,
          note: parsed.note,
          adjustment: parsed.adjustment,
          carryOverSourceYear: parsed.carryOverSourceYear,
          relatedMembershipId: parsed.relatedMembershipId,
          counterpartyName: parsed.counterpartyName,
        },
      });
    } catch (error) {
      if (
        error instanceof PrismaRuntime.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        parsed.kind === 'CARRY_OVER'
      ) {
        throw new AppError(409, 'CARRY_OVER_DUPLICATE', '이 연도에 이미 수동 이월 수입이 있습니다.');
      }
      throw error;
    }
    if (duePayment) {
      await syncDueOnLinkedUpdate(tx, duePayment, current, parsed);
    }
    await writeGatheringAudit(tx, {
      groupId,
      actorUserId: access.userId,
      action: GatheringAuditAction.FINANCE_WRITE,
      targetType: 'GatheringFinanceTransaction',
      targetId: row.id,
    });
    return { row, fiscalYear: year.year };
  });
  return presentTransaction(updated.row, updated.fiscalYear);
}

export async function deleteTransaction(userId: string, groupId: string, transactionId: string) {
  const access = await requireGroupMember(userId, groupId);
  assertPermission(access, 'FINANCE_WRITE');
  await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await assertGatheringWritable(tx, groupId);
    const current = await requireMutable(tx, groupId, transactionId);
    assertYearOpen(current.financeYear.status);
    await lockGroupOpenYear(tx, groupId, current.financeYear.year);
    const duePayment = await tx.gatheringMemberDuePayment.findUnique({
      where: { transactionId: current.id },
    });
    if (duePayment) {
      const legacyPaidWon = await legacyPaidPartOfDue(tx, duePayment.dueId);
      await tx.gatheringMemberDuePayment.delete({ where: { id: duePayment.id } });
      await recalcDueFromPayments(tx, duePayment.dueId, legacyPaidWon);
    }
    await tx.gatheringFinanceTransaction.delete({ where: { id: current.id } });
    await writeGatheringAudit(tx, {
      groupId,
      actorUserId: access.userId,
      action: GatheringAuditAction.FINANCE_DELETE,
      targetType: 'GatheringFinanceTransaction',
      targetId: current.id,
    });
  });
  return { ok: true as const };
}

export async function listEventTransactions(userId: string, groupId: string, eventId: string) {
  await requireGroupMember(userId, groupId, 'read');
  await requireEvent(groupId, eventId);
  const rows = await prisma.gatheringFinanceTransaction.findMany({
    where: { groupId, eventId },
    include: { financeYear: { select: { year: true, status: true } } },
    orderBy: [{ paidAt: 'asc' }, { id: 'asc' }],
  });
  return {
    items: rows.map((row) => ({
      ...presentTransaction(row, row.financeYear.year),
      locked: row.financeYear.status === 'CLOSED',
    })),
  };
}

export function presentTransaction(row: GatheringFinanceTransaction, fiscalYear: number) {
  return {
    id: row.id,
    eventId: row.eventId,
    direction: row.direction,
    kind: row.kind,
    label: row.label,
    amountWon: row.amountWon,
    paidAt: row.paidAt.toISOString(),
    note: row.note,
    adjustment: row.adjustment,
    carryOverSourceYear: row.carryOverSourceYear,
    relatedMembershipId: row.relatedMembershipId,
    counterpartyName: row.counterpartyName,
    fiscalYear,
  };
}

function assertSelectedYear(year: number, selectedYear?: number) {
  if (selectedYear !== undefined && year !== selectedYear) {
    throw new AppError(400, 'FINANCE_YEAR_MISMATCH', '거래 날짜가 선택한 회계연도에 속하지 않습니다.');
  }
}

function parseTransaction(input: TransactionInput) {
  const amount = parseWon(input.amountWon);
  if (!amount.ok) throw new AppError(400, 'INVALID_AMOUNT', amount.message);
  const paidAt = new Date(input.paidAt);
  if (Number.isNaN(paidAt.getTime()))
    throw new AppError(400, 'INVALID_DATE', '결제일이 올바르지 않습니다.');
  const note = input.note?.trim() ? input.note.trim() : null;
  const adjustment = input.adjustment === true;
  if (adjustment && !note) {
    throw new AppError(400, 'ADJUSTMENT_NOTE_REQUIRED', '정정 거래에는 비고가 필요합니다.');
  }
  const kind: GatheringTransactionKind = input.kind === 'CARRY_OVER' ? 'CARRY_OVER' : 'GENERAL';
  if (kind === 'CARRY_OVER') {
    if (input.direction !== 'INCOME') {
      throw new AppError(400, 'CARRY_OVER_INCOME_ONLY', '이월 수입은 수입만 가능합니다.');
    }
    if (input.carryOverSourceYear != null && !Number.isInteger(input.carryOverSourceYear)) {
      throw new AppError(400, 'INVALID_CARRY_OVER_YEAR', '이월 원천 연도가 올바르지 않습니다.');
    }
  } else if (input.kind != null && input.kind !== 'GENERAL') {
    throw new AppError(400, 'INVALID_TRANSACTION_KIND', '거래 종류가 올바르지 않습니다.');
  }
  const counterpartyName = input.counterpartyName?.trim() ? input.counterpartyName.trim() : null;
  if (counterpartyName && counterpartyName.length > 60) {
    throw new AppError(400, 'COUNTERPARTY_TOO_LONG', '지급 대상 이름은 60자 이하여야 합니다.');
  }
  const relatedMembershipId = input.relatedMembershipId ?? null;
  return {
    direction: input.direction,
    label: input.label.trim(),
    amountWon: amount.value,
    paidAt,
    note,
    adjustment,
    kind,
    carryOverSourceYear: kind === 'CARRY_OVER' ? (input.carryOverSourceYear ?? null) : null,
    relatedMembershipId,
    counterpartyName,
  };
}

async function assertCarryOverAllowed(
  tx: Prisma.TransactionClient,
  groupId: string,
  financeYear: { id: string; year: number; openingBalanceWon: number },
  parsed: ReturnType<typeof parseTransaction>,
  eventId: string | null,
  excludeTransactionId?: string,
) {
  if (parsed.kind !== 'CARRY_OVER') return;
  if (parsed.direction !== 'INCOME' || eventId !== null) {
    throw new AppError(400, 'CARRY_OVER_INCOME_ONLY', '이월 수입은 수입만 가능합니다.');
  }
  if (financeYear.openingBalanceWon !== 0) {
    throw new AppError(409, 'CARRY_OVER_USE_HANDOVER', '인계로 받은 기초잔액이 있으면 수동 이월을 쓸 수 없습니다.');
  }
  const prior = await tx.gatheringFinanceYear.findFirst({
    where: { groupId, year: { lt: financeYear.year } },
    select: { id: true },
  });
  if (prior) {
    throw new AppError(
      409,
      'CARRY_OVER_ALREADY_APPLIED',
      '이전 회계연도 기록이 있으면 인계로 잔액을 넘겨야 합니다.',
    );
  }
  if (parsed.carryOverSourceYear != null && parsed.carryOverSourceYear >= financeYear.year) {
    throw new AppError(400, 'INVALID_CARRY_OVER_YEAR', '이월 원천 연도는 현재 연도보다 이전이어야 합니다.');
  }
  const existing = await tx.gatheringFinanceTransaction.findFirst({
    where: {
      financeYearId: financeYear.id,
      kind: 'CARRY_OVER',
      ...(excludeTransactionId ? { id: { not: excludeTransactionId } } : {}),
    },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'CARRY_OVER_DUPLICATE', '이 연도에 이미 수동 이월 수입이 있습니다.');
  }
}

async function requireMembership(tx: Prisma.TransactionClient, groupId: string, membershipId: string) {
  const row = await tx.gatheringMembership.findFirst({
    where: { id: membershipId, groupId },
    select: { id: true },
  });
  if (!row) throw new AppError(404, 'MEMBERSHIP_NOT_FOUND', '회원을 찾을 수 없습니다.');
}

async function requireEvent(groupId: string, eventId: string) {
  const event = await prisma.gatheringEvent.findFirst({
    where: { id: eventId, groupId, deletedAt: null },
    select: { id: true, startsAt: true },
  });
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', '행사를 찾을 수 없습니다.');
  return event;
}

function assertYearOpen(status: string) {
  if (status !== 'OPEN') {
    throw new AppError(409, 'FINANCE_YEAR_CLOSED', '마감된 회계연도는 수정할 수 없습니다.');
  }
}

async function requireMutable(
  tx: Prisma.TransactionClient,
  groupId: string,
  transactionId: string,
) {
  const current = await tx.gatheringFinanceTransaction.findFirst({
    where: { id: transactionId, groupId },
    include: { financeYear: true },
  });
  if (!current) throw new AppError(404, 'TRANSACTION_NOT_FOUND', '장부 항목을 찾을 수 없습니다.');
  return current;
}

const dueLinkedMessage = '회비 거래는 회원 회비 탭에서 관리하세요.';

/** Paid amount on the due that predates ledger-linked payments (legacy absolute input). */
async function legacyPaidPartOfDue(tx: Prisma.TransactionClient, dueId: string) {
  const [due, linked] = await Promise.all([
    tx.gatheringMemberDue.findUniqueOrThrow({ where: { id: dueId } }),
    tx.gatheringMemberDuePayment.aggregate({ where: { dueId }, _sum: { paidAmountWon: true } }),
  ]);
  return Math.max(0, due.paidAmountWon - (linked._sum.paidAmountWon ?? 0));
}

/** Rebuild the due from its legacy part plus remaining linked payments (legacy part is preserved). */
async function recalcDueFromPayments(
  tx: Prisma.TransactionClient,
  dueId: string,
  legacyPaidWon: number,
) {
  const [due, payments] = await Promise.all([
    tx.gatheringMemberDue.findUniqueOrThrow({ where: { id: dueId } }),
    tx.gatheringMemberDuePayment.findMany({
      where: { dueId },
      orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
    }),
  ]);
  const nextPaid = legacyPaidWon + payments.reduce((sum, row) => sum + row.paidAmountWon, 0);
  const latestPaidAt = payments[0]?.paidAt ?? (legacyPaidWon > 0 ? due.paidAt : null);
  const amountWon = Math.max(due.amountWon, nextPaid);
  const status = dueStanding(amountWon, nextPaid);
  await tx.gatheringMemberDue.update({
    where: { id: dueId },
    data: { paidAmountWon: nextPaid, paidAt: latestPaidAt, amountWon, status },
  });
}

async function syncDueOnLinkedUpdate(
  tx: Prisma.TransactionClient,
  duePayment: { id: string; dueId: string; paidAmountWon: number },
  current: { amountWon: number; paidAt: Date },
  parsed: ReturnType<typeof parseTransaction>,
) {
  const amountChanged = parsed.amountWon !== current.amountWon;
  const paidAtChanged = parsed.paidAt.getTime() !== current.paidAt.getTime();
  if (!amountChanged && !paidAtChanged) return;
  const legacyPaidWon = await legacyPaidPartOfDue(tx, duePayment.dueId);
  await tx.gatheringMemberDuePayment.update({
    where: { id: duePayment.id },
    data: {
      paidAmountWon: parsed.amountWon,
      ...(paidAtChanged ? { paidAt: parsed.paidAt } : {}),
    },
  });
  await recalcDueFromPayments(tx, duePayment.dueId, legacyPaidWon);
}
