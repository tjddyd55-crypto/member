import { StyleSheet, Text, View } from 'react-native';
import type { GatheringLedgerItem } from '@member/contracts';
import { theme } from '../../theme';
import { ledgerRowColors, presentLedgerRow } from './ledger-view';

export function AccountingLedgerRow({
  item,
  eventTitles,
}: {
  item: GatheringLedgerItem;
  eventTitles: Readonly<Record<string, string>>;
}) {
  const row = presentLedgerRow(item, eventTitles);
  const colors = ledgerRowColors(row.sponsorshipRow);
  return (
    <View
      style={[
        styles.row,
        colors.borderColor
          ? { backgroundColor: colors.backgroundColor, borderWidth: 1, borderColor: colors.borderColor }
          : styles.rowPlain,
      ]}
    >
      <View style={styles.top}>
        <Text style={styles.date}>{row.dateLabel}</Text>
        <View style={styles.badgeRow}>
          {row.badges.map((badge) => (
            <Text key={badge} style={styles.badge}>
              {badge}
            </Text>
          ))}
        </View>
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {row.title}
      </Text>
      <View style={styles.meta}>
        <Text style={styles.kind}>{row.kindLabel}</Text>
        {row.eventLabel ? <Text style={styles.event}>· {row.eventLabel}</Text> : null}
      </View>
      <Text
        style={[
          styles.amount,
          row.amountTone === 'negative' && styles.amountNegative,
          row.amountTone === 'muted' && styles.amountMuted,
        ]}
      >
        {row.amountLabel}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: theme.space[8],
  },
  rowPlain: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border.default,
    borderRadius: 0,
    paddingHorizontal: 0,
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  date: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  badge: {
    fontSize: 11,
    fontWeight: '600',
    color: '#8B6914',
    backgroundColor: '#F5EFE0',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  title: { ...theme.typography.body, color: theme.colors.text.primary, fontWeight: '600' },
  meta: { flexDirection: 'row', flexWrap: 'wrap' },
  kind: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  event: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  amount: { ...theme.typography.body, fontWeight: '700', color: theme.colors.text.primary },
  amountNegative: { color: '#B42318' },
  amountMuted: { color: theme.colors.text.secondary, fontWeight: '500' },
});