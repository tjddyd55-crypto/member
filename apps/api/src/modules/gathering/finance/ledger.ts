import { presentYearTotals, summarizeLedger, type LedgerLineEntryType } from '@member/gathering-domain';
import { AppError } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { requireGroupMember } from '../access.js';
import { presentSponsorship, summarizeSponsorshipRows } from './sponsorships.js';
import { presentTransaction } from './transactions.js';
import { legacyDuesPaidWon } from './dues-balance.js';
import { duesCountInBalance } from './summary-helpers.js';

export type LedgerQuery = {
  type?: 'all' | 'income' | 'expense' | 'sponsorship';
  eventId?: string;
  cursor?: string;
  limit?: number;
};

type LedgerItem = {
  id: string;
  entryType: LedgerLineEntryType;
  affectsBalance: boolean;
  direction: 'INCOME' | 'EXPENSE';
  amountWon: number;
  occurredAt: string;
  label: string;
  eventId?: string | null;
  kind?: 'GENERAL' | 'CARRY_OVER';
  transactionId?: string;
  sponsorshipId?: string;
  transaction?: ReturnType<typeof presentTransaction>;
  sponsorship?: ReturnType<typeof presentSponsorship>;
};

const DEFAULT_LIMIT = 30;

export async function listYearLedger(userId: string, groupId: string, year: number, query: LedgerQuery) {
  await requireGroupMember(userId, groupId, 'read');
  const financeYear = await requireFinanceYear(groupId, year);
  if (query.eventId) await requireEvent(groupId, query.eventId);
  const items = await buildLedgerItems(financeYear, groupId, query.eventId);
  const filtered = filterLedgerItems(items, query.type ?? 'all');
  const limit = query.limit ?? DEFAULT_LIMIT;
  const page = paginateLedger(filtered, query.cursor, limit);
  const input = await loadPresentInput(financeYear);
  return {
    year,
    presentTotals: presentYearTotals(input),
    ...page,
  };
}

export async function eventYearLedger(userId: string, groupId: string, year: number, eventId: string) {
  await requireGroupMember(userId, groupId, 'read');
  const financeYear = await requireFinanceYear(groupId, year);
  const event = await prisma.gatheringEvent.findFirst({
    where: { id: eventId, groupId, deletedAt: null },
    select: { id: true, title: true, startsAt: true, place: true },
  });
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', '행사를 찾을 수 없습니다.');
  const [transactions, sponsorships, receiptCount] = await Promise.all([
    prisma.gatheringFinanceTransaction.findMany({
      where: { financeYearId: financeYear.id, eventId },
      orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.gatheringSponsorship.findMany({
      where: { financeYearId: financeYear.id, eventId, deletedAt: null },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.gatheringReceiptAsset.count({
      where: {
        financeYearId: financeYear.id,
        deletedAt: null,
        status: 'READY',
        OR: [{ eventId }, { transaction: { eventId } }],
      },
    }),
  ]);
  const totals = summarizeLedger(0, transactions);
  return {
    year,
    event: {
      id: event.id,
      title: event.title,
      startsAt: event.startsAt.toISOString(),
      place: event.place,
    },
    incomeWon: totals.incomeWon,
    expenseWon: totals.expenseWon,
    balanceWon: totals.balanceWon,
    transactions: transactions.map((row) => ({
      ...presentTransaction(row, year),
      locked: financeYear.status === 'CLOSED',
    })),
    sponsorships: sponsorships.map(presentSponsorship),
    sponsorshipSummary: summarizeSponsorshipRows(sponsorships),
    receiptCount,
  };
}

export async function financeArchive(userId: string, groupId: string) {
  await requireGroupMember(userId, groupId, 'read');
  const rows = await prisma.gatheringFinanceYear.findMany({
    where: {
      groupId,
      status: 'CLOSED',
      snapshot: { isNot: null },
      handovers: { some: { status: 'FINALIZED' } },
    },
    orderBy: { year: 'desc' },
    include: {
      snapshot: { select: { createdAt: true, payloadJson: true } },
    },
  });
  return {
    items: rows.map((row) => {
      const snapshot = row.snapshot;
      const payload = snapshot
        ? (JSON.parse(snapshot.payloadJson) as { closingBalanceWon?: number })
        : {};
      return {
        yearId: row.year,
        label: `${row.year}년도`,
        startsOn: row.startsAt.toISOString(),
        endsOn: row.endsAt.toISOString(),
        closedAt: row.closedAt?.toISOString() ?? snapshot?.createdAt.toISOString() ?? null,
        finalBalanceWon: payload.closingBalanceWon ?? 0,
      };
    }),
  };
}

export async function loadPresentInput(financeYear: {
  id: string;
  openingBalanceWon: number;
  status: string;
}) {
  const [transactions, dues, payments, sponsorships] = await Promise.all([
    prisma.gatheringFinanceTransaction.findMany({ where: { financeYearId: financeYear.id } }),
    prisma.gatheringMemberDue.findMany({ where: { financeYearId: financeYear.id } }),
    prisma.gatheringMemberDuePayment.findMany({
      where: { due: { financeYearId: financeYear.id } },
      select: { dueId: true, paidAmountWon: true },
    }),
    prisma.gatheringSponsorship.findMany({
      where: { financeYearId: financeYear.id, deletedAt: null },
      select: { valueWon: true },
    }),
  ]);
  const duesPaidWon = legacyDuesPaidWon(dues, payments);
  const includeDues = await duesCountInBalance(financeYear.id, financeYear.status);
  return {
    openingBalanceWon: financeYear.openingBalanceWon,
    entries: transactions.map((row) => ({
      direction: row.direction,
      amountWon: row.amountWon,
      eventId: row.eventId,
      kind: row.kind,
    })),
    duesPaidWon: includeDues ? duesPaidWon : 0,
    sponsorships,
  };
}

async function buildLedgerItems(
  financeYear: { id: string; year: number; openingBalanceWon: number; status: string; startsAt: Date },
  groupId: string,
  eventFilter?: string,
): Promise<LedgerItem[]> {
  const [transactions, dues, payments, sponsorships] = await Promise.all([
    prisma.gatheringFinanceTransaction.findMany({
      where: {
        financeYearId: financeYear.id,
        ...(eventFilter ? { eventId: eventFilter } : {}),
      },
      include: { event: { select: { id: true, title: true } } },
    }),
    prisma.gatheringMemberDue.findMany({ where: { financeYearId: financeYear.id } }),
    prisma.gatheringMemberDuePayment.findMany({
      where: { due: { financeYearId: financeYear.id } },
      select: { dueId: true, paidAmountWon: true },
    }),
    prisma.gatheringSponsorship.findMany({
      where: {
        financeYearId: financeYear.id,
        deletedAt: null,
        ...(eventFilter ? { eventId: eventFilter } : {}),
      },
    }),
  ]);
  const duesPaidWon = legacyDuesPaidWon(dues, payments);
  const includeDues = await duesCountInBalance(financeYear.id, financeYear.status);
  const domainInput = {
    openingBalanceWon: financeYear.openingBalanceWon,
    entries: transactions.map((row) => ({
      direction: row.direction,
      amountWon: row.amountWon,
      eventId: row.eventId,
      kind: row.kind,
    })),
    duesPaidWon: includeDues ? duesPaidWon : 0,
    sponsorships: sponsorships.map((row) => ({ valueWon: row.valueWon })),
  };
  const totals = presentYearTotals(domainInput);
  const items: LedgerItem[] = [];
  for (const row of transactions) {
    items.push({
      id: row.id,
      entryType: 'TRANSACTION',
      affectsBalance: true,
      direction: row.direction,
      amountWon: row.amountWon,
      occurredAt: row.paidAt.toISOString(),
      label: row.label,
      eventId: row.eventId,
      kind: row.kind,
      transactionId: row.id,
      transaction: presentTransaction(row, financeYear.year),
    });
  }
  for (const row of sponsorships) {
    items.push({
      id: row.id,
      entryType: 'SPONSORSHIP',
      affectsBalance: false,
      direction: 'INCOME',
      amountWon: row.valueWon ?? 0,
      occurredAt: row.occurredAt.toISOString(),
      label: row.title,
      eventId: row.eventId,
      sponsorshipId: row.id,
      sponsorship: presentSponsorship(row),
    });
  }
  if (!eventFilter) {
    if (totals.carryOverIncomeWon > 0) {
      items.push({
        id: `carry-over-handover-${financeYear.year}`,
        entryType: 'CARRY_OVER_HANDOVER',
        affectsBalance: true,
        direction: 'INCOME',
        amountWon: totals.carryOverIncomeWon,
        occurredAt: financeYear.startsAt.toISOString(),
        label: '잔액 이월(인계)',
      });
    }
    if (totals.deficitCarryOverWon > 0) {
      items.push({
        id: `deficit-carry-over-${financeYear.year}`,
        entryType: 'DEFICIT_CARRY_OVER',
        affectsBalance: true,
        direction: 'EXPENSE',
        amountWon: totals.deficitCarryOverWon,
        occurredAt: financeYear.startsAt.toISOString(),
        label: '결손 이월(인계)',
      });
    }
    if (totals.duesWon > 0) {
      const duesLatest = dues.reduce<Date | null>((latest, row) => {
        if (!row.paidAt) return latest;
        if (!latest || row.paidAt > latest) return row.paidAt;
        return latest;
      }, null);
      items.push({
        id: `dues-total-${financeYear.year}`,
        entryType: 'DUES_TOTAL',
        affectsBalance: true,
        direction: 'INCOME',
        amountWon: totals.duesWon,
        occurredAt: (duesLatest ?? financeYear.startsAt).toISOString(),
        label: '회비 납부 합계',
      });
    }
  }
  items.sort((a, b) => {
    const at = Date.parse(a.occurredAt);
    const bt = Date.parse(b.occurredAt);
    if (bt !== at) return bt - at;
    return b.id.localeCompare(a.id);
  });
  return items;
}

function filterLedgerItems(items: LedgerItem[], type: LedgerQuery['type']) {
  if (type === 'all' || !type) return items;
  if (type === 'sponsorship') return items.filter((item) => item.entryType === 'SPONSORSHIP');
  if (type === 'income') {
    return items.filter(
      (item) => item.direction === 'INCOME' && item.entryType !== 'SPONSORSHIP' && item.affectsBalance,
    );
  }
  return items.filter(
    (item) => item.direction === 'EXPENSE' && item.entryType !== 'SPONSORSHIP' && item.affectsBalance,
  );
}

function paginateLedger(items: LedgerItem[], cursor: string | undefined, limit: number) {
  const decoded = cursor ? decodeLedgerCursor(cursor) : null;
  if (cursor && !decoded) throw new AppError(400, 'INVALID_CURSOR', '목록 위치가 올바르지 않습니다.');
  const start = decoded
    ? items.findIndex((item) => {
        const at = Date.parse(item.occurredAt);
        const boundary = decoded.occurredAt.getTime();
        return at < boundary || (at === boundary && item.id < decoded.id);
      })
    : 0;
  const slice = start < 0 ? [] : items.slice(start, start + limit + 1);
  const page = slice.length > limit ? slice.slice(0, limit) : slice;
  const last = page.at(-1);
  return {
    items: page,
    nextCursor:
      slice.length > limit && last
        ? encodeLedgerCursor(new Date(last.occurredAt), last.id)
        : null,
  };
}

function encodeLedgerCursor(occurredAt: Date, id: string) {
  return Buffer.from(`${occurredAt.toISOString()}:${id}`, 'utf8').toString('base64url');
}

function decodeLedgerCursor(cursor: string) {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const split = raw.lastIndexOf(':');
    if (split <= 0) return null;
    const occurredAt = new Date(raw.slice(0, split));
    const id = raw.slice(split + 1);
    if (!id || Number.isNaN(occurredAt.getTime())) return null;
    return { occurredAt, id };
  } catch {
    return null;
  }
}

async function requireFinanceYear(groupId: string, year: number) {
  const row = await prisma.gatheringFinanceYear.findUnique({
    where: { groupId_year: { groupId, year } },
  });
  if (!row) throw new AppError(404, 'FINANCE_YEAR_NOT_FOUND', '회계연도를 찾을 수 없습니다.');
  return row;
}

async function requireEvent(groupId: string, eventId: string) {
  const event = await prisma.gatheringEvent.findFirst({
    where: { id: eventId, groupId, deletedAt: null },
    select: { id: true },
  });
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', '행사를 찾을 수 없습니다.');
}
