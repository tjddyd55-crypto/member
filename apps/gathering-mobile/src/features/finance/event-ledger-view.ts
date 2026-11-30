import type {
  GatheringDueView,
  GatheringLedgerItem,
  GatheringSponsorshipView,
  GatheringTransactionView,
} from '@member/contracts';

export const EVENT_SPONSORSHIP_NOTICE =
  '찬조·협찬은 기록용이며 수입·지출·잔액에 포함되지 않습니다. 현금 협찬은 수입으로 따로 기록합니다.';

export function eventBalanceWon(incomeWon: number, expenseWon: number): number {
  return incomeWon - expenseWon;
}

export function transactionNetWon(transactions: readonly GatheringTransactionView[]): number {
  let net = 0;
  for (const row of transactions) {
    if (row.direction === 'INCOME') net += row.amountWon;
    else net -= row.amountWon;
  }
  return net;
}

export function assertTransactionNetMatchesBalance(
  transactions: readonly GatheringTransactionView[],
  incomeWon: number,
  expenseWon: number,
  balanceWon: number,
): boolean {
  return incomeWon - expenseWon === balanceWon && transactionNetWon(transactions) === balanceWon;
}

export function dueOutstandingWon(amountWon: number, paidAmountWon: number): number {
  const raw = amountWon - paidAmountWon;
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return raw;
}

export function sumDueOutstanding(dues: readonly GatheringDueView[]): number {
  return dues.reduce((sum, row) => sum + dueOutstandingWon(row.amountWon, row.paidAmountWon), 0);
}

export function countSponsorshipsMissingValue(sponsorships: readonly GatheringSponsorshipView[]): number {
  return sponsorships.filter((row) => row.valueWon == null || row.valueWon <= 0).length;
}

export function formatEventCardMeta(event: {
  sponsorshipCount?: number;
  receiptCount?: number;
}): string | null {
  const parts: string[] = [];
  if (typeof event.sponsorshipCount === 'number' && event.sponsorshipCount > 0) {
    parts.push(`찬조 ${event.sponsorshipCount}건`);
  }
  if (typeof event.receiptCount === 'number' && event.receiptCount > 0) {
    parts.push(`영수증 ${event.receiptCount}장`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}
export function receiptLinkCandidates(
  items: readonly GatheringLedgerItem[],
  receiptEventId?: string | null,
): GatheringTransactionView[] {
  const transactions = items.flatMap((item) =>
    item.entryType === 'TRANSACTION' && item.transaction ? [item.transaction] : [],
  );
  if (receiptEventId) {
    return transactions.filter((row) => row.eventId === receiptEventId);
  }
  return transactions;
}
