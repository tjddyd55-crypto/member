import { describe, expect, it } from 'vitest';
import { legacyDuesPaidWon } from '../modules/gathering/finance/dues-balance.js';

describe('legacyDuesPaidWon', () => {
  it('장부 연동 납부는 잔액 합계에서 제외한다', () => {
    const total = legacyDuesPaidWon(
      [{ id: 'd1', paidAmountWon: 10_000 }],
      [{ dueId: 'd1', paidAmountWon: 6_000 }],
    );
    expect(total).toBe(4_000);
  });

  it('연동이 없으면 전액 합산한다', () => {
    expect(legacyDuesPaidWon([{ id: 'd1', paidAmountWon: 3_000 }], [])).toBe(3_000);
  });

  it('스냅샷 legacyPaidAmountWon이 있으면 이중 집계하지 않는다', () => {
    const total = legacyDuesPaidWon(
      [{ id: 'd1', paidAmountWon: 15_000, legacyPaidAmountWon: 10_000 }],
      [{ dueId: 'd1', paidAmountWon: 5_000 }],
    );
    expect(total).toBe(10_000);
  });
});