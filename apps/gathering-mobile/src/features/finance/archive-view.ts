import type { GatheringFinanceArchiveItem } from '@member/contracts';
import { formatWon } from './amount';
import { fiscalRange } from './fiscal-year';

export const ARCHIVE_SCREEN_TITLE = '지난 기록';
export const ARCHIVE_SCREEN_HINT = '지난 연도는 기록 조회가 기본입니다.';
export const ARCHIVE_BANNER_PRIMARY = '지난 연도는 수정할 수 없습니다.';
export const ARCHIVE_BANNER_SECONDARY = '최종 잔액은 다음 연도 이월금으로 넘어갑니다.';
export const ARCHIVE_SECTION_TITLE = '연도별 기록';
export const ARCHIVE_HANDOVER_BADGE = '인계 완료';
export const ARCHIVE_EMPTY_TITLE = '인계가 완료된 지난 연도가 없습니다';
export const READ_ONLY_CHIP = '읽기 전용';
export const READ_ONLY_CLOSED_NOTICE = '인계 완료된 연도는 수정·추가할 수 없습니다';
export const READ_ONLY_INCOME_HINT = '연간 누적 수입 · 이월금 포함';
export const READ_ONLY_EXPENSE_HINT = '연간 누적 지출';

export function archiveYearLedgerHref(groupId: string, yearId: number): string {
  return `/(app)/groups/${groupId}/finance/years/${yearId}`;
}

export function archiveEventLedgerHref(
  groupId: string,
  eventId: string,
  year: number,
): string {
  return `/(app)/groups/${groupId}/finance/events/${eventId}?year=${year}`;
}

export function readOnlyLedgerTitle(year: number): string {
  return `${year}년도 장부`;
}

export function readOnlyYearLine(year: number): string {
  return `${year}년도 · 인계 완료`;
}

export function readOnlyBalanceLabel(year: number): string {
  return `최종 잔액 · ${year + 1}년도 이월`;
}

export function archiveCardSubtitle(item: GatheringFinanceArchiveItem): string {
  const period = fiscalRange(item.startsOn, item.endsOn);
  return `${period} · 최종 잔액 ${formatWon(item.finalBalanceWon)}`;
}

export function archiveCardCount(items: GatheringFinanceArchiveItem[]): number {
  return items.length;
}