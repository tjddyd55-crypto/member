import type { GatheringHomeEventRef, GatheringHomeSummary } from '@member/contracts';

export type BalanceCardDisplay =
  | { mode: 'hidden' }
  | { mode: 'value'; amountWon: number }
  | { mode: 'denied' };

export type HomeTabView = 'members' | 'schedule' | 'photos' | 'finance';

export type HomeQuickActionTile = {
  key: string;
  label: string;
  nav:
    | { kind: 'route'; href: string }
    | { kind: 'tab'; view: HomeTabView };
};

const QUICK_ACTION_LABELS: Record<string, string> = {
  EVENT_CREATE: '행사 만들기',
  PHOTO_UPLOAD: '사진 올리기',
  TRANSACTION_ADD: '수입·지출',
  SPONSORSHIP_ADD: '찬조·협찬',
  MEMBER_MANAGE: '회원 관리',
};

export function homeYearStatusLabel(status: string): string {
  if (status === 'CLOSED') return '마감';
  if (status === 'OPEN') return '운영 중';
  return status;
}

export function homeYearOperatingLabel(yearLabel: string | null | undefined): string | null {
  if (!yearLabel) return null;
  return `${yearLabel} 운영`;
}

export function balanceCardDisplay(
  balanceWon: number | null,
  hasYear = true,
): BalanceCardDisplay {
  if (balanceWon === null) return hasYear ? { mode: 'denied' } : { mode: 'hidden' };
  return { mode: 'value', amountWon: balanceWon };
}

export function featuredEventSection(
  nextEvent: GatheringHomeEventRef | null,
  recentEvent: GatheringHomeEventRef | null,
): { title: string; event: GatheringHomeEventRef } | null {
  if (nextEvent) return { title: '다가오는 행사', event: nextEvent };
  if (recentEvent) return { title: '최근 행사', event: recentEvent };
  return null;
}

export function officersBoardSubtitle(yearLabel: string | null | undefined, count: number): string {
  const label = yearLabel ?? '올해';
  return `${label} 회장단 · ${count}명`;
}

export function quickActionNav(
  groupId: string,
  key: string,
): HomeQuickActionTile['nav'] | null {
  switch (key) {
    case 'EVENT_CREATE':
      return { kind: 'route', href: `/(app)/groups/${groupId}/events/new` };
    case 'PHOTO_UPLOAD':
      return { kind: 'tab', view: 'photos' };
    case 'TRANSACTION_ADD':
      return {
        kind: 'route',
        href: `/(app)/groups/${groupId}/finance/add?type=expense`,
      };
    case 'SPONSORSHIP_ADD':
      return {
        kind: 'route',
        href: `/(app)/groups/${groupId}/finance/add?sponsorship=1`,
      };
    case 'MEMBER_MANAGE':
      return { kind: 'tab', view: 'members' };
    default:
      return null;
  }
}

export function quickActionTiles(groupId: string, keys: readonly string[]): HomeQuickActionTile[] {
  const tiles: HomeQuickActionTile[] = [];
  for (const key of keys) {
    const label = QUICK_ACTION_LABELS[key];
    const nav = quickActionNav(groupId, key);
    if (!label || !nav) continue;
    tiles.push({ key, label, nav });
  }
  return tiles;
}

export function presidentHeadline(
  officers: GatheringHomeSummary['officers'],
): { name: string; title: string } {
  const name = officers.presidentName?.trim() || '미정';
  const title = officers.title?.trim() || '회장';
  return { name, title };
}