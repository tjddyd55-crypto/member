import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { GatheringFinanceSummary, GatheringSponsorshipView } from '@member/contracts';
import { api } from '../../../../../../src/api/client';
import {
  Body,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  Screen,
} from '../../../../../../src/design/ui';
import { theme } from '../../../../../../src/theme';
import { AccountingLedgerRow } from '../../../../../../src/features/finance/AccountingLedgerRow';
import { canOpenSponsorshipEditor, sponsorshipEditHref } from '../../../../../../src/features/finance/sponsorship-edit';
import { formatWon } from '../../../../../../src/features/finance/amount';
import type { GatheringLedgerItem } from '@member/contracts';

function toLedgerItem(row: GatheringSponsorshipView): GatheringLedgerItem {
  return {
    id: row.id,
    entryType: 'SPONSORSHIP',
    affectsBalance: false,
    direction: 'INCOME',
    amountWon: row.valueWon ?? 0,
    occurredAt: row.occurredAt,
    label: row.title,
    eventId: row.eventId,
    sponsorshipId: row.id,
    sponsorship: row,
  };
}

export default function MemberSponsorshipsScreen() {
  const params = useLocalSearchParams<{ groupId: string; membershipId: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const membershipId = typeof params.membershipId === 'string' ? params.membershipId : '';
  const [financeSummary, setFinanceSummary] = useState<GatheringFinanceSummary | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [items, setItems] = useState<GatheringSponsorshipView[]>([]);
  const [memberName, setMemberName] = useState('회원');
  const [canWrite, setCanWrite] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const eventTitles = useMemo(() => {
    if (!financeSummary) return {};
    return Object.fromEntries(financeSummary.events.map((event) => [event.eventId, event.title]));
  }, [financeSummary]);

  const load = useCallback(async () => {
    if (!groupId || !membershipId) return;
    setStatus('loading');
    setMessage('');
    try {
      const [summary, page, members, group] = await Promise.all([
        api.finance(groupId),
        api.memberSponsorships(groupId, membershipId, year ?? undefined),
        api.members(groupId),
        api.group(groupId),
      ]);
      setCanWrite(group.permissions.includes('FINANCE_WRITE'));
      const member = members.items.find((row) => row.membershipId === membershipId);
      setMemberName(member?.displayName ?? '회원');
      setFinanceSummary(summary);
      if (year == null) setYear(page.year);
      setItems(page.items);
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '찬조·협찬 이력을 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [groupId, membershipId, year]);

  useEffect(() => {
    void load();
  }, [load]);

  const years = financeSummary?.years ?? [];

  if (!groupId || !membershipId) {
    return (
      <Screen>
        <EmptyState title="회원을 찾을 수 없습니다" />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <Text style={styles.title}>찬조·협찬 이력</Text>
      <Body>{memberName}</Body>
      {years.length > 0 ? (
        <View style={styles.yearRow}>
          {years.map((row) => {
            const selected = (year ?? financeSummary?.year) === row.year;
            return (
              <Pressable
                key={row.year}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[styles.yearChip, selected ? styles.yearChipOn : null]}
                onPress={() => setYear(row.year)}
              >
                <Text style={[styles.yearChipText, selected ? styles.yearChipTextOn : null]}>
                  {row.year}년
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {status === 'loading' ? <LoadingState /> : null}
      {status === 'error' ? <ErrorState message={message} onRetry={() => void load()} /> : null}
      {message && status === 'ready' ? <Notice>{message}</Notice> : null}
      {status === 'ready' && items.length === 0 ? (
        <EmptyState title="이 연도에 찬조·협찬 기록이 없습니다" />
      ) : null}
      {status === 'ready'
        ? items.map((row) => {
            const selectedYear = year ?? financeSummary?.year;
            const yearStatus =
              financeSummary?.years.find((row) => row.year === selectedYear)?.status ??
              financeSummary?.status;
            const writable = canOpenSponsorshipEditor(canWrite && yearStatus !== 'CLOSED');
            const item = toLedgerItem(row);
            if (!writable) {
              return <AccountingLedgerRow key={row.id} item={item} eventTitles={eventTitles} />;
            }
            return (
              <Pressable
                key={row.id}
                accessibilityRole="button"
                accessibilityLabel="찬조·협찬 수정"
                onPress={() => router.push(sponsorshipEditHref(groupId, row.id))}
              >
                <AccountingLedgerRow item={item} eventTitles={eventTitles} />
              </Pressable>
            );
          })
        : null}
      {status === 'ready' && items.length > 0 ? (
        <Body>
          기록 {items.length}건 · 추정 합계{' '}
          {formatWon(
            items.reduce((sum, row) => sum + (row.valueWon != null && row.valueWon > 0 ? row.valueWon : 0), 0),
          )}
        </Body>
      ) : null}
      <Button label="닫기" variant="text" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '700', color: theme.colors.text.primary },
  yearRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  yearChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.colors.bg.subtle,
  },
  yearChipOn: { backgroundColor: '#1B3A6B' },
  yearChipText: { fontSize: 13, fontWeight: '600', color: '#1B3A6B' },
  yearChipTextOn: { color: '#FFFFFF' },
});