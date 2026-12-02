/** 장부 거래로 이미 반영된 납부액을 제외한, 구형(거래 미연동) 회비 합계. */
export function legacyDuesPaidWon(
  dues: ReadonlyArray<{
    id: string;
    paidAmountWon: number;
    legacyPaidAmountWon?: number | null;
  }>,
  payments: ReadonlyArray<{ dueId: string; paidAmountWon: number }>,
): number {
  const linked = new Map<string, number>();
  for (const row of payments) {
    linked.set(row.dueId, (linked.get(row.dueId) ?? 0) + row.paidAmountWon);
  }
  let sum = 0;
  for (const due of dues) {
    const linkedPaid = linked.get(due.id) ?? 0;
    const legacyPaid =
      due.legacyPaidAmountWon != null
        ? due.legacyPaidAmountWon
        : Math.max(0, due.paidAmountWon - linkedPaid);
    if (legacyPaid > 0) sum += legacyPaid;
  }
  return sum;
}