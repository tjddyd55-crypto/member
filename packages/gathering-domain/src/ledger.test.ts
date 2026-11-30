import { describe, expect, it } from 'vitest';
import {
  dueStanding,
  ledgerLines,
  presentYearTotals,
  summarizeFinance,
  summarizeLedger,
  type PresentYearTotalsInput,
} from './ledger.js';
import { parseWonAllowZero } from './money.js';
import { validateReceiptUpload } from './receipt-policy.js';

describe('행사 장부 합계', () => {
  it('기초잔액에 수입을 더하고 지출을 뺀다', () => {
    expect(
      summarizeLedger(1000, [
        { direction: 'INCOME', amountWon: 5000 },
        { direction: 'EXPENSE', amountWon: 700 },
      ]),
    ).toEqual({ incomeWon: 5000, expenseWon: 700, balanceWon: 5300 });
  });

  it('회비 납부액은 행사 수입과 겹치지 않게 합계에 한 번만 들어간다', () => {
    const totals = summarizeFinance({
      openingBalanceWon: 0,
      entries: [{ direction: 'INCOME', amountWon: 3000 }],
      duesPaidWon: 10000,
    });
    expect(totals.eventIncomeWon).toBe(3000);
    expect(totals.duesWon).toBe(10000);
    expect(totals.incomeWon).toBe(13000);
    expect(totals.balanceWon).toBe(13000);
  });

  it('납부액으로 회비 상태를 나누고 0원을 납부액으로만 허용한다', () => {
    expect(dueStanding(10000, 0)).toBe('UNPAID');
    expect(dueStanding(10000, 4000)).toBe('PARTIAL');
    expect(dueStanding(10000, 10000)).toBe('PAID');
    expect(parseWonAllowZero(0)).toEqual({ ok: true, value: 0 });
    expect(parseWonAllowZero(1500)).toEqual({ ok: true, value: 1500 });
    expect(parseWonAllowZero(1.5).ok).toBe(false);
  });
});

describe('영수증 형식', () => {
  it('이미지와 PDF만 크기 안에서 받는다', () => {
    expect(validateReceiptUpload({ mimeType: 'application/pdf', sizeBytes: 1000 })).toEqual({ ok: true });
    expect(validateReceiptUpload({ mimeType: 'image/gif', sizeBytes: 1000 }).ok).toBe(false);
    expect(validateReceiptUpload({ mimeType: 'application/pdf', sizeBytes: 20_000_001 }).ok).toBe(false);
  });
});

const E1 = 'event-e1';

function financeInput(input: PresentYearTotalsInput) {
  return {
    openingBalanceWon: input.openingBalanceWon,
    entries: input.entries,
    duesPaidWon: input.duesPaidWon,
  };
}

function signedBalanceFromLines(input: PresentYearTotalsInput) {
  return ledgerLines(input).reduce((total, line) => {
    if (!line.affectsBalance) return total;
    return line.direction === 'INCOME' ? total + line.amountWon : total - line.amountWon;
  }, 0);
}

describe('presentYearTotals — 합성 픽스처', () => {
  it('S1: 기본 연도 합계와 행사 E1 부분집합', () => {
    const input: PresentYearTotalsInput = {
      openingBalanceWon: 0,
      duesPaidWon: 40_000,
      entries: [
        { direction: 'INCOME', amountWon: 100_000, eventId: null },
        { direction: 'INCOME', amountWon: 50_000, eventId: E1 },
        { direction: 'EXPENSE', amountWon: 30_000, eventId: null },
        { direction: 'EXPENSE', amountWon: 20_000, eventId: E1 },
      ],
    };
    const presented = presentYearTotals(input);
    expect(presented).toMatchObject({
      carryOverIncomeWon: 0,
      deficitCarryOverWon: 0,
      incomeWon: 150_000,
      expenseWon: 50_000,
      duesWon: 40_000,
      totalIncomeWon: 190_000,
      totalExpenseWon: 50_000,
      balanceWon: 140_000,
    });
    expect(presented.balanceWon).toBe(summarizeFinance(financeInput(input)).balanceWon);

    const e1Ledger = summarizeLedger(
      0,
      input.entries.filter((entry) => entry.eventId === E1),
    );
    expect(e1Ledger).toEqual({ incomeWon: 50_000, expenseWon: 20_000, balanceWon: 30_000 });
  });

  it('S2: 인계 이월(양수 기초잔액)이 총수입에 포함되고 잔액은 summarizeFinance 와 같다', () => {
    const input: PresentYearTotalsInput = {
      openingBalanceWon: 300_000,
      duesPaidWon: 0,
      entries: [
        { direction: 'INCOME', amountWon: 100_000, eventId: null },
        { direction: 'EXPENSE', amountWon: 50_000, eventId: null },
      ],
    };
    const presented = presentYearTotals(input);
    expect(presented).toMatchObject({
      carryOverIncomeWon: 300_000,
      deficitCarryOverWon: 0,
      totalIncomeWon: 400_000,
      totalExpenseWon: 50_000,
      balanceWon: 350_000,
    });
    expect(presented.balanceWon).toBe(summarizeFinance(financeInput(input)).balanceWon);
  });

  it('S3: 결손 이월(음수 기초잔액)이 총지출 줄로 표시된다', () => {
    const input: PresentYearTotalsInput = {
      openingBalanceWon: -50_000,
      duesPaidWon: 0,
      entries: [],
    };
    const presented = presentYearTotals(input);
    expect(presented).toMatchObject({
      carryOverIncomeWon: 0,
      deficitCarryOverWon: 50_000,
      incomeWon: 0,
      expenseWon: 0,
      totalIncomeWon: 0,
      totalExpenseWon: 50_000,
      balanceWon: -50_000,
    });
    expect(presented.balanceWon).toBe(summarizeFinance(financeInput(input)).balanceWon);

    const lines = ledgerLines(input);
    expect(lines).toEqual([
      { entryType: 'DEFICIT_CARRY_OVER', affectsBalance: true, direction: 'EXPENSE', amountWon: 50_000 },
    ]);
  });

  it('S5: 찬조·협찬은 합계·잔액·행사 장부에 영향을 주지 않는다', () => {
    const base: PresentYearTotalsInput = {
      openingBalanceWon: 0,
      duesPaidWon: 40_000,
      entries: [
        { direction: 'INCOME', amountWon: 100_000, eventId: null },
        { direction: 'INCOME', amountWon: 50_000, eventId: E1 },
        { direction: 'EXPENSE', amountWon: 30_000, eventId: null },
        { direction: 'EXPENSE', amountWon: 20_000, eventId: E1 },
      ],
    };
    const withSponsorship: PresentYearTotalsInput = {
      ...base,
      sponsorships: [{ valueWon: 300_000 }, { valueWon: null }],
    };
    const s1 = presentYearTotals(base);
    const s5 = presentYearTotals(withSponsorship);
    expect(s5).toEqual(s1);

    const sponsorshipLines = ledgerLines(withSponsorship).filter((line) => line.entryType === 'SPONSORSHIP');
    expect(sponsorshipLines).toHaveLength(2);
    expect(sponsorshipLines.every((line) => line.affectsBalance === false)).toBe(true);

    const e1Ledger = summarizeLedger(
      0,
      base.entries.filter((entry) => entry.eventId === E1),
    );
    expect(e1Ledger.balanceWon).toBe(30_000);
  });

  it('S7: 회비는 총수입에 1회, DUES_TOTAL 줄과 affectsBalance 합이 맞는다', () => {
    const input: PresentYearTotalsInput = {
      openingBalanceWon: 0,
      duesPaidWon: 40_000,
      entries: [
        { direction: 'INCOME', amountWon: 100_000, eventId: null },
        { direction: 'EXPENSE', amountWon: 30_000, eventId: null },
      ],
    };
    const presented = presentYearTotals(input);
    expect(presented.duesWon).toBe(40_000);
    expect(presented.totalIncomeWon).toBe(presented.incomeWon + presented.duesWon);

    const duesLine = ledgerLines(input).find((line) => line.entryType === 'DUES_TOTAL');
    expect(duesLine).toMatchObject({ affectsBalance: true, direction: 'INCOME', amountWon: 40_000 });
    expect(signedBalanceFromLines(input)).toBe(presented.balanceWon);
    expect(presented.totalIncomeWon - presented.totalExpenseWon).toBe(presented.balanceWon);
  });
});

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('presentYearTotals — 속성 테스트 P', () => {
  const rand = mulberry32(0x503032026);

  for (let caseIndex = 0; caseIndex < 200; caseIndex += 1) {
    it(`케이스 ${caseIndex + 1}: balance 동치, 찬조 무관, 장부 줄 합`, () => {
      const openingBalanceWon = Math.floor(rand() * 400_001) - 200_000;
      const entryCount = Math.floor(rand() * 8);
      const entries = Array.from({ length: entryCount }, () => ({
        direction: rand() < 0.55 ? ('INCOME' as const) : ('EXPENSE' as const),
        amountWon: Math.floor(rand() * 50_000) + 1,
        eventId: rand() < 0.4 ? E1 : null,
        kind: rand() < 0.05 ? ('CARRY_OVER' as const) : ('GENERAL' as const),
      }));
      const duesPaidWon = Math.floor(rand() * 100_001);
      const withSponsorship = rand() < 0.5;
      const sponsorships = withSponsorship
        ? Array.from({ length: Math.floor(rand() * 4) }, () => ({
            valueWon: rand() < 0.3 ? null : Math.floor(rand() * 20_000),
          }))
        : undefined;

      const input: PresentYearTotalsInput = { openingBalanceWon, entries, duesPaidWon, sponsorships };
      const presented = presentYearTotals(input);
      const legacy = summarizeFinance(financeInput(input));

      expect(presented.balanceWon).toBe(legacy.balanceWon);

      const withoutSponsorship = presentYearTotals({ openingBalanceWon, entries, duesPaidWon });
      expect(presentYearTotals(input)).toEqual(withoutSponsorship);

      expect(signedBalanceFromLines(input)).toBe(presented.balanceWon);
    });
  }
});