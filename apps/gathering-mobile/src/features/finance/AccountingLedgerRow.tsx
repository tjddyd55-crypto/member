import { StyleSheet, Text, View } from 'react-native';
import type { GatheringLedgerItem } from '@member/contracts';
import { presentLedgerRow } from './ledger-view';
import { financeAmountColor, financeColors, financeTypography } from './financeTheme';

/**
 * 재무 거래 행 (평면·전체 너비, 카드 중첩 없음).
 * - variant 'ledger' (회계 탭 전체 내역): 날짜 · 항목명 · 구분(· 관련 행사) · 금액 · 메모
 * - variant 'event' (행사 재무·영수증): 날짜 · 항목명 · 금액 · 메모만 (행사명·구분 라벨 생략)
 * 스폰 행은 두 variant 모두 항목명 아래에 '제공자 이름'을 함께 보여 준다.
 * 색상은 financeTheme SSOT를 따른다.
 */
export function AccountingLedgerRow({
  item,
  eventTitles,
  variant = 'ledger',
}: {
  item: GatheringLedgerItem;
  eventTitles: Readonly<Record<string, string>>;
  variant?: 'ledger' | 'event';
}) {
  const row = presentLedgerRow(item, eventTitles);
  const eventMode = variant === 'event';
  const amountColor = financeAmountColor(row.amountKind);
  const detail = eventMode ? row.detail : null;
  return (
    <View style={styles.row}>
      <View style={styles.main}>
        <View style={styles.left}>
          <View style={styles.topLine}>
            <Text style={styles.date}>{row.dateLabel}</Text>
            {!eventMode
              ? row.badges.map((badge) => (
                  <Text key={badge} style={styles.badge}>
                    {badge}
                  </Text>
                ))
              : null}
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {row.title}
          </Text>
          {!eventMode ? (
            <View style={styles.meta}>
              <Text
                style={[
                  styles.kind,
                  row.sponsorshipRow && { color: financeColors.sponsorship, fontWeight: '600' },
                ]}
              >
                {row.kindLabel}
              </Text>
              {row.eventLabel ? <Text style={styles.event}>· {row.eventLabel}</Text> : null}
            </View>
          ) : null}
          {row.providerName ? (
            <Text style={styles.provider} numberOfLines={1}>
              제공자 {row.providerName}
            </Text>
          ) : null}
          {detail ? (
            <Text style={styles.memo} numberOfLines={2}>
              {detail}
            </Text>
          ) : null}
          {row.memo ? (
            <Text style={styles.memo} numberOfLines={2}>
              메모: {row.memo}
            </Text>
          ) : null}
        </View>
        <Text style={[styles.amount, { color: amountColor }]} numberOfLines={1}>
          {row.amountLabel}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: financeColors.divider,
    paddingVertical: 10,
    backgroundColor: 'transparent',
  },
  main: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  left: { flex: 1, gap: 2 },
  topLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  date: { ...financeTypography.meta, color: financeColors.meta },
  badge: {
    fontSize: 11,
    fontWeight: '600',
    color: financeColors.sectionLabel,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
  title: { ...financeTypography.itemTitle, color: financeColors.itemTitle },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  kind: { ...financeTypography.meta, color: financeColors.meta },
  event: { ...financeTypography.meta, color: financeColors.metaLight },
  memo: { ...financeTypography.meta, color: financeColors.meta },
  provider: { ...financeTypography.meta, color: financeColors.sectionLabel, fontWeight: '600' },
  amount: { ...financeTypography.amount, textAlign: 'right' },
});
