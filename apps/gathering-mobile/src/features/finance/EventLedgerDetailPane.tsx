import { useInvalidatedRefresh, useRefreshLoad } from '../../state/useInvalidatedRefresh';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type {
  GatheringEventYearLedger,
  GatheringLedgerItem,
  GatheringTransactionView,
} from '@member/contracts';
import { api } from '../../api/client';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  Screen,
} from '../../design/ui';
import { theme } from '../../theme';
import { formatWon } from './amount';
import { AccountingLedgerRow } from './AccountingLedgerRow';
import { canOpenSponsorshipEditor, sponsorshipEditHref } from './sponsorship-edit';
import { EVENT_SPONSORSHIP_NOTICE } from './event-ledger-view';
import { formatLedgerDate } from './ledger-view';
import { TransactionEditorModal } from './AccountingMainPane';
import { financeYearOfInstant } from './year-of-instant';

function transactionsToLedgerItems(rows: GatheringTransactionView[]): GatheringLedgerItem[] {
  return rows.map((transaction) => ({
    id: transaction.id,
    entryType: 'TRANSACTION',
    affectsBalance: true,
    direction: transaction.direction,
    amountWon: transaction.amountWon,
    occurredAt: transaction.paidAt,
    label: transaction.label,
    eventId: transaction.eventId,
    transactionId: transaction.id,
    transaction,
  }));
}

function sponsorshipToLedgerItem(
  sponsorship: GatheringEventYearLedger['sponsorships'][number],
): GatheringLedgerItem {
  return {
    id: sponsorship.id,
    entryType: 'SPONSORSHIP',
    affectsBalance: false,
    direction: 'INCOME',
    amountWon: sponsorship.valueWon ?? 0,
    occurredAt: sponsorship.occurredAt,
    label: sponsorship.title,
    eventId: sponsorship.eventId,
    sponsorshipId: sponsorship.id,
    sponsorship,
  };
}

function financeAddHref(
  groupId: string,
  eventId: string,
  query: { type?: 'expense' | 'income'; sponsorship?: boolean },
  eventContext?: boolean,
) {
  const params = new URLSearchParams();
  if (query.sponsorship) params.set('sponsorship', '1');
  else if (query.type) params.set('type', query.type);
  params.set('eventId', eventId);
  if (eventContext) params.set('eventContext', '1');
  return `/(app)/groups/${groupId}/finance/add?${params}`;
}

export function EventLedgerDetailPane({
  groupId,
  eventId,
  canWrite,
  yearOverride,
  eventStartsAt,
  embedded = false,
  active = true,
}: {
  groupId: string;
  eventId: string;
  canWrite: boolean;
  yearOverride?: number;
  /** Event start; without yearOverride the ledger opens the fiscal year containing it. */
  eventStartsAt?: string;
  embedded?: boolean;
  active?: boolean;
}) {
  const [ledger, setLedger] = useState<GatheringEventYearLedger | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [selectedTransaction, setSelectedTransaction] = useState<GatheringTransactionView | null>(null);
  const [yearClosed, setYearClosed] = useState(false);

  const read = useCallback(async () => {
    setMessage('');
    setStatus('loading');
    try {
      let summary =
        yearOverride !== undefined ? await api.finance(groupId, yearOverride) : await api.finance(groupId);
      const eventYear =
        yearOverride === undefined ? financeYearOfInstant(eventStartsAt, summary.years) : undefined;
      if (eventYear !== undefined && eventYear !== summary.year) {
        summary = await api.finance(groupId, eventYear);
      }
      const ledgerYear = yearOverride ?? summary.year;
      // Adds are dated by payment day (server assigns the year), so any open year allows adding,
      // matching eventFinanceActions; read-only year views (yearOverride) follow that year's status.
      setYearClosed(
        yearOverride !== undefined
          ? summary.status === 'CLOSED'
          : !summary.years.some((year) => year.status === 'OPEN'),
      );
      const page = await api.eventYearLedger(groupId, ledgerYear, eventId);
      setLedger(page);
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '행사 장부를 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [groupId, eventId, yearOverride, eventStartsAt]);

  const load = useRefreshLoad(read);
  useInvalidatedRefresh(groupId, 'finance', load, active);

  const eventTitles = useMemo(
    () => (ledger ? { [ledger.event.id]: ledger.event.title } : {}),
    [ledger],
  );

  const writable = canWrite && !yearClosed && ledger !== null;

  if (status === 'loading' && !ledger) return <LoadingState />;
  if (status === 'error' && !ledger) {
    return <ErrorState message={message} onRetry={() => void load()} />;
  }
  if (!ledger) return <EmptyState title="행사 장부가 없습니다" />;

  const txnItems = transactionsToLedgerItems(ledger.transactions);
  const sponsorItems = ledger.sponsorships.map(sponsorshipToLedgerItem);
  // Every add from an event ledger keeps that event fixed (embedded tab or standalone ledger).
  const eventContext = true;

  const body = (
    <View style={styles.stack}>
        {!embedded ? (
          <View style={styles.standaloneHeader}>
            <Text accessibilityRole="header" numberOfLines={2} style={styles.standaloneTitle}>
              {ledger.event.title}
            </Text>
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() => router.push(`/(app)/groups/${groupId}/events/${eventId}`)}
            >
              <Text style={styles.eventDetailLink}>행사 상세 보기</Text>
            </Pressable>
          </View>
        ) : null}

        <View
          accessible
          accessibilityLabel={`수입 ${formatWon(ledger.incomeWon)}, 지출 ${formatWon(ledger.expenseWon)}, 잔액 ${formatWon(ledger.balanceWon)}`}
          style={styles.summaryBar}
        >
          <View style={styles.summaryCell}>
            <Text style={styles.summaryLabel}>수입</Text>
            <Text style={styles.summaryValue} adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={1}>
              {formatWon(ledger.incomeWon)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCell}>
            <Text style={styles.summaryLabel}>지출</Text>
            <Text style={styles.summaryValue} adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={1}>
              {formatWon(ledger.expenseWon)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryCell}>
            <Text style={styles.summaryLabel}>잔액</Text>
            <Text
              style={[styles.summaryValue, ledger.balanceWon < 0 && styles.summaryNegative]}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              numberOfLines={1}
            >
              {formatWon(ledger.balanceWon)}
            </Text>
          </View>
        </View>
        <Text style={styles.summaryMeta}>
          {formatLedgerDate(ledger.event.startsAt)}
          {ledger.receiptCount > 0 ? ` · 영수증 ${ledger.receiptCount}장` : ''}
        </Text>

        {message ? <Notice>{message}</Notice> : null}

        <Text style={styles.sectionTitle}>
          거래 내역 (잔액 반영 {txnItems.length}건)
        </Text>
        {txnItems.length === 0 ? <EmptyState title="거래 내역이 없습니다" /> : null}
        {txnItems.map((item) => {
          const txn = item.transaction;
          const canEdit = writable && txn && !txn.locked;
          if (!canEdit) {
            return <AccountingLedgerRow key={item.id} item={item} eventTitles={eventTitles} />;
          }
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() => setSelectedTransaction(txn!)}
            >
              <AccountingLedgerRow item={item} eventTitles={eventTitles} />
            </Pressable>
          );
        })}

        <Text style={styles.sectionTitle}>
          찬조·협찬 (잔액 미반영 {sponsorItems.length}건)
        </Text>
        <Notice>{EVENT_SPONSORSHIP_NOTICE}</Notice>
        {sponsorItems.length === 0 ? <EmptyState title="찬조·협찬 기록이 없습니다" /> : null}
        {sponsorItems.map((item) => {
          const sponsorshipId = item.sponsorshipId ?? item.sponsorship?.id;
          const canEdit = canOpenSponsorshipEditor(writable) && Boolean(sponsorshipId);
          if (!canEdit) {
            return <AccountingLedgerRow key={item.id} item={item} eventTitles={eventTitles} />;
          }
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel="찬조·협찬 수정"
              onPress={() => router.push(sponsorshipEditHref(groupId, sponsorshipId!))}
            >
              <AccountingLedgerRow item={item} eventTitles={eventTitles} />
            </Pressable>
          );
        })}

        {writable ? (
          <View style={styles.actionRow}>
            <View style={styles.actionItem}>
            <Button
              label="찬조·협찬 기록"
              variant="secondary"
              onPress={() => router.push(financeAddHref(groupId, eventId, { sponsorship: true }, eventContext))}
            />
            </View>
            <View style={styles.actionItem}>
            <Button
              label="+ 거래 추가"
              variant="primary"
              onPress={() => router.push(financeAddHref(groupId, eventId, { type: 'expense' }, eventContext))}
            />
            </View>
          </View>
        ) : null}
      </View>
  );

  return (
    <>
      {embedded ? body : <Screen scroll>{body}</Screen>}
      {selectedTransaction ? (
        <TransactionEditorModal
          groupId={groupId}
          summaryYear={ledger.year}
          selected={selectedTransaction}
          onClose={() => setSelectedTransaction(null)}
          onSaved={() => {
            setSelectedTransaction(null);
            void load();
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  stack: { gap: theme.space[12] },
  standaloneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space[8],
  },
  standaloneTitle: { ...theme.typography.body, fontSize: 18, fontWeight: '700', color: theme.colors.text.primary, flex: 1 },
  eventDetailLink: { ...theme.typography.bodySmall, color: '#1B3A6B', fontWeight: '600' },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: theme.colors.bg.subtle,
    borderRadius: theme.radius[12],
    paddingVertical: theme.space[12],
  },
  summaryCell: { flex: 1, alignItems: 'center', gap: 4, paddingHorizontal: theme.space[8] },
  summaryDivider: { width: 1, backgroundColor: theme.colors.border.default },
  summaryLabel: { ...theme.typography.bodySmall, fontWeight: '600', color: theme.colors.text.secondary },
  summaryValue: {
    fontSize: 17,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
    color: theme.colors.text.primary,
  },
  summaryNegative: { color: '#B42318' },
  summaryMeta: { fontSize: 12, color: theme.colors.text.secondary, marginTop: -theme.space[4] },
  sectionTitle: { ...theme.typography.body, fontWeight: '700', color: theme.colors.text.primary },
  actionRow: { flexDirection: 'row', gap: theme.space[8], marginTop: theme.space[8] },
  actionItem: { flex: 1 },
});
