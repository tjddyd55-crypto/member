export type LedgerDirection = 'INCOME' | 'EXPENSE';

export type LedgerEntry = {
  direction: LedgerDirection;
  amountWon: number;
};

export type LedgerTotals = {
  incomeWon: number;
  expenseWon: number;
  balanceWon: number;
};

export type LedgerTransactionKind = 'GENERAL' | 'CARRY_OVER';

export type PresentYearEntry = LedgerEntry & {
  eventId?: string | null;
  kind?: LedgerTransactionKind;
};

export type PresentYearSponsorship = {
  valueWon?: number | null;
};

export type PresentYearTotalsInput = {
  openingBalanceWon: number;
  entries: readonly PresentYearEntry[];
  duesPaidWon: number;
  sponsorships?: readonly PresentYearSponsorship[];
};

export type PresentYearTotals = {
  carryOverIncomeWon: number;
  deficitCarryOverWon: number;
  incomeWon: number;
  expenseWon: number;
  duesWon: number;
  totalIncomeWon: number;
  totalExpenseWon: number;
  balanceWon: number;
};

export type LedgerLineEntryType =
  | 'TRANSACTION'
  | 'SPONSORSHIP'
  | 'CARRY_OVER_HANDOVER'
  | 'DEFICIT_CARRY_OVER'
  | 'DUES_TOTAL';

export type LedgerLine = {
  entryType: LedgerLineEntryType;
  affectsBalance: boolean;
  direction: LedgerDirection;
  amountWon: number;
  eventId?: string | null;
  kind?: LedgerTransactionKind;
};

/** 회비 납부액은 행사 수입과 따로 한 번만 합계에 넣는다. */
export function summarizeFinance(input: {
  openingBalanceWon: number;
  entries: readonly (LedgerEntry & { eventId?: string | null })[];
  duesPaidWon: number;
}): LedgerTotals & { eventIncomeWon: number; generalIncomeWon: number; generalExpenseWon: number; duesWon: number } {
  const ledger = summarizeLedger(input.openingBalanceWon, input.entries);
  const general = summarizeLedger(0, input.entries.filter((entry) => entry.eventId === null));
  return {
    eventIncomeWon: ledger.incomeWon - general.incomeWon,
    generalIncomeWon: general.incomeWon,
    generalExpenseWon: general.expenseWon,
    duesWon: input.duesPaidWon,
    incomeWon: ledger.incomeWon + input.duesPaidWon,
    expenseWon: ledger.expenseWon,
    balanceWon: ledger.balanceWon + input.duesPaidWon,
  };
}

export function summarizeLedger(openingBalanceWon: number, entries: readonly LedgerEntry[]): LedgerTotals {
  const incomeWon = sum(entries, 'INCOME');
  const expenseWon = sum(entries, 'EXPENSE');
  return {
    incomeWon,
    expenseWon,
    balanceWon: openingBalanceWon + incomeWon - expenseWon,
  };
}

/**
 * 화면용 연간 합계. 찬조·협찬은 입력에 있어도 합계에 넣지 않는다.
 * `balanceWon`은 `summarizeFinance`와 항상 같다(기초잔액을 이월 줄로 분해해 표시만 달라짐).
 */
export function presentYearTotals(input: PresentYearTotalsInput): PresentYearTotals {
  const incomeWon = sum(input.entries, 'INCOME');
  const expenseWon = sum(input.entries, 'EXPENSE');
  const duesWon = input.duesPaidWon;
  const carryOverIncomeWon = input.openingBalanceWon > 0 ? input.openingBalanceWon : 0;
  const deficitCarryOverWon = input.openingBalanceWon < 0 ? -input.openingBalanceWon : 0;
  const totalIncomeWon = incomeWon + duesWon + carryOverIncomeWon;
  const totalExpenseWon = expenseWon + deficitCarryOverWon;
  const balanceWon = totalIncomeWon - totalExpenseWon;
  return {
    carryOverIncomeWon,
    deficitCarryOverWon,
    incomeWon,
    expenseWon,
    duesWon,
    totalIncomeWon,
    totalExpenseWon,
    balanceWon,
  };
}

/** 통합 장부 표시용 줄 목록(이월·회비 합계는 읽기 전용). 찬조는 `affectsBalance: false`. */
export function ledgerLines(input: PresentYearTotalsInput): LedgerLine[] {
  const totals = presentYearTotals(input);
  const lines: LedgerLine[] = [];

  if (totals.carryOverIncomeWon > 0) {
    lines.push({
      entryType: 'CARRY_OVER_HANDOVER',
      affectsBalance: true,
      direction: 'INCOME',
      amountWon: totals.carryOverIncomeWon,
    });
  }
  if (totals.deficitCarryOverWon > 0) {
    lines.push({
      entryType: 'DEFICIT_CARRY_OVER',
      affectsBalance: true,
      direction: 'EXPENSE',
      amountWon: totals.deficitCarryOverWon,
    });
  }
  for (const entry of input.entries) {
    lines.push({
      entryType: 'TRANSACTION',
      affectsBalance: true,
      direction: entry.direction,
      amountWon: entry.amountWon,
      eventId: entry.eventId,
      kind: entry.kind,
    });
  }
  if (totals.duesWon > 0) {
    lines.push({
      entryType: 'DUES_TOTAL',
      affectsBalance: true,
      direction: 'INCOME',
      amountWon: totals.duesWon,
    });
  }
  for (const sponsorship of input.sponsorships ?? []) {
    lines.push({
      entryType: 'SPONSORSHIP',
      affectsBalance: false,
      direction: 'INCOME',
      amountWon: sponsorship.valueWon ?? 0,
    });
  }
  return lines;
}

export function dueStanding(amountWon: number, paidAmountWon: number): 'UNPAID' | 'PARTIAL' | 'PAID' {
  if (paidAmountWon <= 0) return 'UNPAID';
  if (paidAmountWon < amountWon) return 'PARTIAL';
  return 'PAID';
}

function sum(entries: readonly LedgerEntry[], direction: LedgerDirection) {
  return entries.reduce((total, entry) => (entry.direction === direction ? total + entry.amountWon : total), 0);
}