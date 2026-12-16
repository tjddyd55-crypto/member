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
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push(`/(app)/groups/${groupId}/events/${eventId}`)}
          >
            <Text style={styles.eventDetailLink}>행사 상세 보기</Text>
          </Pressable>
        ) : null}

        <View style={styles.summaryCard}>
          <Text style={styles.summaryTitle}>{ledger.event.title}</Text>
          <Text style={styles.summaryMeta}>
            {formatLedgerDate(ledger.event.startsAt)}
            {ledger.event.place ? ` · ${ledger.event.place}` : ''}
          </Text>
          {ledger.receiptCount > 0 ? (
            <View style={styles.receiptChip}>
              <Text style={styles.receiptChipText}>영수증 {ledger.receiptCount}장</Text>
            </View>
          ) : null}
          <View style={styles.totalsRow}>
            <Text style={styles.totalsLine}>수입 {formatWon(ledger.incomeWon)}</Text>
            <Text style={styles.totalsLine}>지출 {formatWon(ledger.expenseWon)}</Text>
          </View>
          <Text style={styles.balanceValue}>{formatWon(ledger.balanceWon)}</Text>
          <Text style={styles.balanceLabel}>잔액</Text>
        </View>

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
            <Button
              label="찬조·협찬 기록"
              variant="secondary"
              onPress={() => router.push(financeAddHref(groupId, eventId, { sponsorship: true }, eventContext))}
            />
            <Button
              label="+ 거래 추가"
              variant="primary"
              onPress={() => router.push(financeAddHref(groupId, eventId, { type: 'expense' }, eventContext))}
            />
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
  eventDetailLink: { ...theme.typography.bodySmall, color: '#1B3A6B', fontWeight: '600' },
  summaryCard: {
    backgroundColor: '#1B3A6B',
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: 6,
  },
  summaryTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  summaryMeta: { color: '#C5D4EB', fontSize: 13 },
  receiptChip: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  receiptChipText: { color: '#E8EEF7', fontSize: 12, fontWeight: '600' },
  totalsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  totalsLine: { color: '#E8EEF7', fontSize: 13, fontWeight: '600' },
  balanceValue: { color: '#FFFFFF', fontSize: 26, fontWeight: '700', marginTop: 4 },
  balanceLabel: { color: '#C5D4EB', fontSize: 12 },
  sectionTitle: { ...theme.typography.body, fontWeight: '700', color: theme.colors.text.primary },
  actionRow: { gap: theme.space[8], marginTop: theme.space[8] },
});

