import type { Prisma } from '@prisma/client';
import { dueStanding } from '@member/gathering-domain';

type DueLedgerRow = {
  id: string;
  amountWon: number;
  paidAmountWon: number;
  paidAt: Date | null;
  legacyAmountWon: number | null;
  legacyPaidAmountWon: number | null;
  legacyPaidAt: Date | null;
};

function legacySnapshotPart(due: DueLedgerRow) {
  return {
    amountWon: due.legacyAmountWon ?? 0,
    paidAmountWon: due.legacyPaidAmountWon ?? 0,
    paidAt: due.legacyPaidAt ?? null,
  };
}

function maxPaidAt(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

/** 첫 장부 연동 결제 직전, 연동 이전 Due 상태를 스냅샷으로 고정한다. */
export async function ensureLegacySnapshotBeforeFirstLedgerPayment(
  tx: Prisma.TransactionClient,
  due: DueLedgerRow,
) {
  const linked = await tx.gatheringMemberDuePayment.count({ where: { dueId: due.id } });
  if (linked > 0) return;
  if (
    due.legacyAmountWon !== null ||
    due.legacyPaidAmountWon !== null ||
    due.legacyPaidAt !== null
  ) {
    return;
  }
  await tx.gatheringMemberDue.update({
    where: { id: due.id },
    data: {
      legacyAmountWon: due.amountWon,
      legacyPaidAmountWon: due.paidAmountWon,
      legacyPaidAt: due.paidAt,
    },
  });
}

/** 구형 스냅샷 + 연동 결제 목록으로 Due 합계·상태를 재계산한다. */
export async function recalcDueFromPayments(tx: Prisma.TransactionClient, dueId: string) {
  const [due, payments] = await Promise.all([
    tx.gatheringMemberDue.findUniqueOrThrow({ where: { id: dueId } }),
    tx.gatheringMemberDuePayment.findMany({
      where: { dueId },
      orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
    }),
  ]);
  const legacy = legacySnapshotPart(due);
  const linkedPaid = payments.reduce((sum, row) => sum + row.paidAmountWon, 0);
  const nextPaid = legacy.paidAmountWon + linkedPaid;
  const linkedLatest = payments[0]?.paidAt ?? null;
  const nextPaidAt = maxPaidAt(legacy.paidAt, linkedLatest);
  const amountWon = Math.max(legacy.amountWon, nextPaid);
  const status = dueStanding(amountWon, nextPaid);
  await tx.gatheringMemberDue.update({
    where: { id: dueId },
    data: { paidAmountWon: nextPaid, paidAt: nextPaidAt, amountWon, status },
  });
}