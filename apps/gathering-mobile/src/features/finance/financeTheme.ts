/**
 * 재무 화면 색상·타이포그래피 SSOT.
 * 섹션 라벨 / 항목명 / 보조 정보(날짜·메모) / 금액(수입·지출·잔액·찬조)을 서로 다른 색으로 구분한다.
 * EventLedgerDetailPane, AccountingMainPane(회계 탭), AccountingLedgerRow, EntryFormScreen이 함께 사용한다.
 */
export const financeColors = {
  /** 섹션 제목·요약 라벨 (거래 내역, 찬조·협찬, 수입/지출/잔액 라벨) */
  sectionLabel: '#475569',
  /** 거래 항목명 */
  itemTitle: '#0F172A',
  /** 날짜·메모·건수 등 보조 문구 */
  meta: '#64748B',
  /** 더 옅은 보조 문구 */
  metaLight: '#94A3B8',
  /** 수입 (+) */
  income: '#1D4ED8',
  /** 지출 (−) */
  expense: '#DC2626',
  /** 잔액 */
  balance: '#0F172A',
  /** 음수 잔액 */
  balanceNegative: '#DC2626',
  /** 찬조·협찬 금액 */
  sponsorship: '#B45309',
  /** 금액 없는 찬조 등 흐린 금액 */
  amountMuted: '#94A3B8',
  divider: '#E2E8F0',
} as const;

export type FinanceAmountKind = 'income' | 'expense' | 'balance' | 'sponsorship' | 'muted';

export function financeAmountColor(kind: FinanceAmountKind, negative = false): string {
  switch (kind) {
    case 'income':
      return financeColors.income;
    case 'expense':
      return financeColors.expense;
    case 'sponsorship':
      return financeColors.sponsorship;
    case 'muted':
      return financeColors.amountMuted;
    case 'balance':
    default:
      return negative ? financeColors.balanceNegative : financeColors.balance;
  }
}

export const financeTypography = {
  sectionLabel: { fontSize: 13, lineHeight: 18, fontWeight: '700' as const, letterSpacing: 0.2 },
  itemTitle: { fontSize: 15, lineHeight: 21, fontWeight: '600' as const },
  meta: { fontSize: 12, lineHeight: 17, fontWeight: '400' as const },
  amount: { fontSize: 16, lineHeight: 22, fontWeight: '700' as const, fontVariant: ['tabular-nums'] as ('tabular-nums')[], },
} as const;
