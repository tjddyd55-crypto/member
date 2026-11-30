import { describe, expect, it } from 'vitest';
import type { GatheringDueView, GatheringLedgerItem, GatheringSponsorshipView, GatheringTransactionView } from '@member/contracts';
import {
  assertTransactionNetMatchesBalance,
  countSponsorshipsMissingValue,
  dueOutstandingWon,
  EVENT_SPONSORSHIP_NOTICE,
  eventBalanceWon,
  receiptLinkCandidates,
  sumDueOutstanding,
  transactionNetWon,
} from '../../../gathering-mobile/src/features/finance/event-ledger-view';

describe('행사 장부 표시 (HA-10)', () => {
  it('S5: 수입·지출·잔액은 찬조·협찬에 영향받지 않는다', () => {
    const incomeWon = 50_000;
    const expenseWon = 20_000;
    const balanceWon = eventBalanceWon(incomeWon, expenseWon);
    expect(balanceWon).toBe(30_000);

    const transactions: GatheringTransactionView[] = [
      {
        id: 't1',
        eventId: 'e1',
        direction: 'INCOME',
        label: '행사 수입',
        amountWon: 50_000,
        paidAt: '2026-05-01T00:00:00.000Z',
        note: null,
        adjustment: false,
        fiscalYear: 2026,
      },
      {
        id: 't2',
        eventId: 'e1',
        direction: 'EXPENSE',
        label: '행사 지출',
        amountWon: 20_000,
        paidAt: '2026-05-02T00:00:00.000Z',
        note: null,
        adjustment: false,
        fiscalYear: 2026,
      },
    ];

    const sponsorships: GatheringSponsorshipView[] = [
      {
        id: 's1',
        kind: 'CHANJO',
        title: '찬조 물품',
        description: null,
        valueWon: 300_000,
        quantity: null,
        note: null,
        occurredAt: '2026-05-03T00:00:00.000Z',
        eventId: 'e1',
        providerMembershipId: null,
        providerUserId: null,
        providerName: '외부 업체 가',
        createdAt: '2026-05-03T00:00:00.000Z',
        updatedAt: '2026-05-03T00:00:00.000Z',
      },
      {
        id: 's2',
        kind: 'HYEOPCHAN',
        title: '협찬',
        description: null,
        valueWon: null,
        quantity: '2개',
        note: null,
        occurredAt: '2026-05-04T00:00:00.000Z',
        eventId: 'e1',
        providerMembershipId: null,
        providerUserId: null,
        providerName: '회원 A',
        createdAt: '2026-05-04T00:00:00.000Z',
        updatedAt: '2026-05-04T00:00:00.000Z',
      },
    ];

    expect(assertTransactionNetMatchesBalance(transactions, incomeWon, expenseWon, balanceWon)).toBe(true);
    expect(sponsorships.length).toBe(2);
    expect(countSponsorshipsMissingValue(sponsorships)).toBe(1);
    expect(transactionNetWon(transactions)).toBe(balanceWon);
  });

  it('회비 미납 계산과 합계', () => {
    const dues: GatheringDueView[] = [
      {
        id: 'd1',
        userId: 'u1',
        membershipId: 'm1',
        displayName: '회원 A',
        amountWon: 40_000,
        paidAmountWon: 10_000,
        paidAt: null,
        status: 'PARTIAL',
      },
      {
        id: 'd2',
        userId: 'u2',
        membershipId: 'm2',
        displayName: '회원 B',
        amountWon: 40_000,
        paidAmountWon: 50_000,
        paidAt: null,
        status: 'PAID',
      },
    ];
    expect(dueOutstandingWon(40_000, 10_000)).toBe(30_000);
    expect(dueOutstandingWon(40_000, 50_000)).toBe(0);
    expect(sumDueOutstanding(dues)).toBe(30_000);
  });


  it('회비 미납 가장자리: 완납·초과·0·비정상 값은 0', () => {
    expect(dueOutstandingWon(40_000, 40_000)).toBe(0);
    expect(dueOutstandingWon(0, 0)).toBe(0);
    expect(dueOutstandingWon(-1, 0)).toBe(0);
    expect(dueOutstandingWon(10_000, Number.NaN)).toBe(0);
    expect(dueOutstandingWon(Number.POSITIVE_INFINITY, 0)).toBe(0);
  });

  it('영수증 연결 후보는 연도 전체 거래(행사 거래 포함)이고, 행사 영수증은 해당 행사만', () => {
    const base = {
      direction: 'INCOME' as const,
      label: '항목',
      amountWon: 1,
      paidAt: '2026-05-01T00:00:00.000Z',
      note: null,
      adjustment: false,
      fiscalYear: 2026,
    };
    const general: GatheringTransactionView = { ...base, id: 'g1', eventId: null };
    const eventTx: GatheringTransactionView = { ...base, id: 'e1', eventId: 'ev1', label: '행사 수입' };
    const otherEvent: GatheringTransactionView = { ...base, id: 'e2', eventId: 'ev2' };
    const items = [
      { id: 'g1', entryType: 'TRANSACTION', affectsBalance: true, direction: 'INCOME', amountWon: 1, occurredAt: general.paidAt, label: '항목', eventId: null, transaction: general },
      { id: 'e1', entryType: 'TRANSACTION', affectsBalance: true, direction: 'INCOME', amountWon: 1, occurredAt: eventTx.paidAt, label: '행사 수입', eventId: 'ev1', transaction: eventTx },
      { id: 'e2', entryType: 'TRANSACTION', affectsBalance: true, direction: 'INCOME', amountWon: 1, occurredAt: otherEvent.paidAt, label: '항목', eventId: 'ev2', transaction: otherEvent },
      { id: 's1', entryType: 'SPONSORSHIP', affectsBalance: false, direction: 'INCOME', amountWon: 0, occurredAt: general.paidAt, label: '찬조' },
    ] as GatheringLedgerItem[];
    expect(receiptLinkCandidates(items).map((row) => row.id)).toEqual(['g1', 'e1', 'e2']);
    expect(receiptLinkCandidates(items, 'ev1').map((row) => row.id)).toEqual(['e1']);
  });

  it('찬조 안내 문구를 고정한다', () => {
    expect(EVENT_SPONSORSHIP_NOTICE).toContain('현금 협찬은 수입으로 따로 기록합니다.');
  });
});