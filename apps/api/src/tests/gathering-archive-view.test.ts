import { describe, expect, it } from 'vitest';
import type { GatheringFinanceArchiveItem } from '@member/contracts';
import {
  archiveCardCount,
  archiveCardSubtitle,
  archiveYearLedgerHref,
  readOnlyBalanceLabel,
  readOnlyYearLine,
} from '../../../gathering-mobile/src/features/finance/archive-view';

const sampleItem = (finalBalanceWon: number): GatheringFinanceArchiveItem => ({
  yearId: 2024,
  label: '2024년도',
  startsOn: '2024-01-01T00:00:00.000Z',
  endsOn: '2024-12-31T23:59:59.999Z',
  closedAt: '2025-01-02T00:00:00.000Z',
  finalBalanceWon,
});

describe('지난 기록 표시 (HA-12)', () => {
  it('카드 부제에 기간과 최종 잔액을 포함한다', () => {
    const line = archiveCardSubtitle(sampleItem(1_200_000));
    expect(line).toMatch(/최종 잔액/);
    expect(line).toMatch(/1,200,000원/);
  });

  it('finalBalanceWon 0·양수·음수를 금액 문자열로 그대로 표시한다', () => {
    expect(archiveCardSubtitle(sampleItem(0))).toContain('0원');
    expect(archiveCardSubtitle(sampleItem(5000))).toContain('5,000원');
    expect(archiveCardSubtitle(sampleItem(-12000))).toContain('-12,000원');
    expect(archiveCardSubtitle(sampleItem(-12000))).not.toContain('0원 ·');
  });

  it('빈 목록은 카드 수 0', () => {
    expect(archiveCardCount([])).toBe(0);
    expect(archiveCardCount([sampleItem(1)])).toBe(1);
  });

  it('읽기 전용 헤더·잔액 라벨', () => {
    expect(readOnlyYearLine(2023)).toBe('2023년도 · 인계 완료');
    expect(readOnlyBalanceLabel(2023)).toBe('최종 잔액 · 2024년도 이월');
  });

  it('연도 장부 라우트', () => {
    expect(archiveYearLedgerHref('g1', 2022)).toBe('/(app)/groups/g1/finance/years/2022');
  });
});