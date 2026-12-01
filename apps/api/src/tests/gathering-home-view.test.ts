import { describe, expect, it } from 'vitest';
import {
  balanceCardDisplay,
  featuredEventSection,
  homeYearStatusLabel,
  quickActionTiles,
} from '../../../gathering-mobile/src/features/group/home-view';

describe('홈 표시 로직 (HA-11)', () => {
  it('연도 상태 칩 문구를 매핑한다', () => {
    expect(homeYearStatusLabel('OPEN')).toBe('운영 중');
    expect(homeYearStatusLabel('CLOSED')).toBe('마감');
  });

  it('balanceWon null이면 권한 없음, 0원·음수는 금액으로 표시한다', () => {
    expect(balanceCardDisplay(null)).toEqual({ mode: 'denied' });
    expect(balanceCardDisplay(null, true)).toEqual({ mode: 'denied' });
    expect(balanceCardDisplay(null, false)).toEqual({ mode: 'hidden' });
    expect(balanceCardDisplay(0)).toEqual({ mode: 'value', amountWon: 0 });
    expect(balanceCardDisplay(-50000)).toEqual({ mode: 'value', amountWon: -50000 });
    expect(balanceCardDisplay(12000)).toEqual({ mode: 'value', amountWon: 12000 });
  });

  it('nextEvent 우선, 없으면 recentEvent와 "최근 행사" 제목', () => {
    const next = { id: 'e1', title: '다음', startsAt: '2026-06-01T00:00:00.000Z', place: null };
    const recent = {
      id: 'e2',
      title: '지난',
      startsAt: '2026-03-01T00:00:00.000Z',
      place: '예시',
    };
    expect(featuredEventSection(next, recent)).toEqual({
      title: '다가오는 행사',
      event: next,
    });
    expect(featuredEventSection(null, recent)).toEqual({
      title: '최근 행사',
      event: recent,
    });
    expect(featuredEventSection(null, null)).toBeNull();
  });

  it('quickActions 빈 배열이면 타일 0개, 서버가 준 키만 포함한다', () => {
    expect(quickActionTiles('g1', [])).toEqual([]);
    const tiles = quickActionTiles('g1', [
      'PHOTO_UPLOAD',
      'UNKNOWN_KEY',
      'TRANSACTION_ADD',
      'EVENT_CREATE',
    ]);
    expect(tiles.map((row) => row.key)).toEqual(['PHOTO_UPLOAD', 'TRANSACTION_ADD', 'EVENT_CREATE']);
    expect(tiles.every((row) => row.label.length > 0)).toBe(true);
    expect(tiles.find((row) => row.key === 'TRANSACTION_ADD')?.nav).toMatchObject({
      kind: 'route',
      href: '/(app)/groups/g1/finance/add?type=expense',
    });
  });
});