import { describe, expect, it } from 'vitest';
import type { GatheringDueView, GatheringSponsorshipView, GatheringTransactionView } from '@member/contracts';
import {
  assertTransactionNetMatchesBalance,
  countSponsorshipsMissingValue,
  dueOutstandingWon,
  EVENT_SPONSORSHIP_NOTICE,
  eventBalanceWon,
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

  it('찬조 안내 문구를 고정한다', () => {
    expect(EVENT_SPONSORSHIP_NOTICE).toContain('현금 협찬은 수입으로 따로 기록합니다.');
  });
});