import type { GatheringLedgerEntryType, GatheringLedgerItem } from '@member/contracts';
import { formatWon } from './amount';

export type LedgerFilterType = 'all' | 'income' | 'expense' | 'sponsorship';

export const LEDGER_FILTER_CHIPS: ReadonlyArray<{ type: LedgerFilterType; label: string }> = [
  { type: 'all', label: '전체' },
  { type: 'income', label: '수입' },
  { type: 'expense', label: '지출' },
  { type: 'sponsorship', label: '스폰' },
];

export type LedgerRowPresentation = {
  dateLabel: string;
  title: string;
  kindLabel: string;
  eventLabel: string | null;
  amountLabel: string;
  badges: string[];
  sponsorshipRow: boolean;
  readOnly: boolean;
  amountTone: 'default' | 'negative' | 'muted';
  /** 금액 의미 색 (SSOT financeColors) */
  amountKind: 'income' | 'expense' | 'sponsorship' | 'muted' | 'balance';
  /** 거래 메모(비고) */
  memo: string | null;
  /** 찬조 내용(물품 설명 등) */
  detail: string | null;
  /** 스폰 제공자 이름 (스폰 행에서만, 없으면 null) */
  providerName: string | null;
};

const SPONSORSHIP_BG = '#FBF6EC';
const SPONSORSHIP_BORDER = '#ECDCB8';

export function ledgerRowColors(sponsorshipRow: boolean) {
  if (!sponsorshipRow) {
    return { backgroundColor: '#FFFFFF', borderColor: undefined as string | undefined };
  }
  return { backgroundColor: SPONSORSHIP_BG, borderColor: SPONSORSHIP_BORDER };
}

export function financeYearStatusLabel(status: string) {
  if (status === 'CLOSED') return '마감';
  return '진행 중';
}

export function formatLedgerDate(iso: string) {
  return new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });
}

export function duesEntryNotice(label: string) {
  if (!label.includes('회비')) return null;
  return '회비는 회원 회비 탭에서 기록해 주세요';
}

function kindLabelFor(item: GatheringLedgerItem): string {
  if (item.entryType === 'SPONSORSHIP') {
    return '스폰';
  }
  if (item.entryType === 'CARRY_OVER_HANDOVER' || item.kind === 'CARRY_OVER') return '이월';
  if (item.entryType === 'DEFICIT_CARRY_OVER') return '이월';
  if (item.entryType === 'DUES_TOTAL') return '회비';
  return item.direction === 'INCOME' ? '수입' : '지출';
}

function badgesFor(item: GatheringLedgerItem): string[] {
  const badges: string[] = [];
  if (
    item.entryType === 'CARRY_OVER_HANDOVER' ||
    item.entryType === 'DEFICIT_CARRY_OVER' ||
    item.kind === 'CARRY_OVER'
  ) {
    badges.push('이월');
  }
  if (item.entryType === 'SPONSORSHIP' || !item.affectsBalance) {
    badges.push('잔액 미반영');
  }
  return badges;
}

function amountLabelFor(item: GatheringLedgerItem): { label: string; tone: LedgerRowPresentation['amountTone'] } {
  if (item.entryType === 'SPONSORSHIP') {
    if (item.sponsorship?.valueWon == null || item.sponsorship.valueWon <= 0) {
      return { label: '금액 없음', tone: 'muted' };
    }
    return { label: formatWon(item.sponsorship.valueWon), tone: 'default' };
  }
  const signed = item.direction === 'EXPENSE' ? -item.amountWon : item.amountWon;
  return {
    label: signed < 0 ? formatWon(signed) : `+${formatWon(signed)}`,
    tone: signed < 0 ? 'negative' : 'default',
  };
}

export function presentLedgerRow(
  item: GatheringLedgerItem,
  eventTitles: Readonly<Record<string, string>>,
): LedgerRowPresentation {
  const { label: amountLabel, tone: amountTone } = amountLabelFor(item);
  const eventId = item.eventId ?? item.sponsorship?.eventId ?? item.transaction?.eventId;
  return {
    dateLabel: formatLedgerDate(item.occurredAt),
    title: item.label,
    kindLabel: kindLabelFor(item),
    eventLabel: eventId ? (eventTitles[eventId] ?? '행사') : null,
    amountLabel,
    badges: badgesFor(item),
    sponsorshipRow: item.entryType === 'SPONSORSHIP',
    readOnly:
      item.entryType === 'DUES_TOTAL' ||
      item.entryType === 'CARRY_OVER_HANDOVER' ||
      item.entryType === 'DEFICIT_CARRY_OVER',
    amountTone,
    amountKind: amountKindFor(item, amountTone),
    memo: memoFor(item),
    detail:
      item.entryType === 'SPONSORSHIP' ? item.sponsorship?.description?.trim() || null : null,

    providerName:
      item.entryType === 'SPONSORSHIP' ? item.sponsorship?.providerName?.trim() || null : null,
  };
}

function amountKindFor(
  item: GatheringLedgerItem,
  tone: LedgerRowPresentation['amountTone'],
): LedgerRowPresentation['amountKind'] {
  if (item.entryType === 'SPONSORSHIP') return tone === 'muted' ? 'muted' : 'sponsorship';
  if (
    item.entryType === 'DUES_TOTAL' ||
    item.entryType === 'CARRY_OVER_HANDOVER' ||
    item.entryType === 'DEFICIT_CARRY_OVER'
  ) {
    return item.direction === 'EXPENSE' ? 'expense' : 'balance';
  }
  return item.direction === 'EXPENSE' ? 'expense' : 'income';
}

function memoFor(item: GatheringLedgerItem): string | null {
  const note = item.transaction?.note ?? item.sponsorship?.note ?? null;
  return note?.trim() ? note.trim() : null;
}

export function ledgerFilterQuery(type: LedgerFilterType): LedgerFilterType {
  return type;
}

export function matchesClientLedgerFilter(item: GatheringLedgerItem, type: LedgerFilterType): boolean {
  if (type === 'all') return true;
  if (type === 'sponsorship') return item.entryType === 'SPONSORSHIP';
  if (type === 'income') {
    return (
      item.direction === 'INCOME' &&
      item.entryType !== 'SPONSORSHIP' &&
      item.affectsBalance
    );
  }
  return (
    item.direction === 'EXPENSE' &&
    item.entryType !== 'SPONSORSHIP' &&
    item.affectsBalance
  );
}

export type LedgerLineLike = {
  entryType: GatheringLedgerEntryType;
  affectsBalance: boolean;
  direction: 'INCOME' | 'EXPENSE';
  amountWon: number;
};

/** 도메인 `ledgerLines` 결과와 동일한 필터 규칙(단위 테스트용). */
export function filterLedgerLines<T extends LedgerLineLike>(lines: readonly T[], type: LedgerFilterType): T[] {
  if (type === 'all') return [...lines];
  if (type === 'sponsorship') return lines.filter((line) => line.entryType === 'SPONSORSHIP');
  if (type === 'income') {
    return lines.filter(
      (line) => line.direction === 'INCOME' && line.entryType !== 'SPONSORSHIP' && line.affectsBalance,
    );
  }
  return lines.filter(
    (line) => line.direction === 'EXPENSE' && line.entryType !== 'SPONSORSHIP' && line.affectsBalance,
  );
}