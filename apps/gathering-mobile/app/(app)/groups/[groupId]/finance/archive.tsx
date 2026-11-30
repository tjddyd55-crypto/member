import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import type { GatheringFinanceArchiveItem } from '@member/contracts';
import { api } from '../../../../../src/api/client';
import { EmptyState, ErrorState, LoadingState, Screen } from '../../../../../src/design/ui';
import { formatWon } from '../../../../../src/features/finance/amount';
import { fiscalRange } from '../../../../../src/features/finance/fiscal-year';
import { theme } from '../../../../../src/theme';

export default function FinanceArchiveScreen() {
  const params = useLocalSearchParams<{ groupId: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const [items, setItems] = useState<GatheringFinanceArchiveItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!groupId) return;
    setStatus('loading');
    try {
      const page = await api.financeArchive(groupId);
      setItems(page.items);
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '지난 기록을 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Screen scroll>
      <Text style={styles.title}>지난 기록</Text>
      <Text style={styles.hint}>지난 연도는 기록 조회가 기본입니다.</Text>
      {status === 'loading' ? <LoadingState /> : null}
      {status === 'error' ? <ErrorState message={message} onRetry={() => void load()} /> : null}
      {status === 'ready' && items.length === 0 ? (
        <EmptyState title="인계가 완료된 지난 연도가 없습니다" />
      ) : null}
      {items.map((item) => (
        <View key={item.yearId} style={styles.card}>
          <Text style={styles.year}>{item.label}</Text>
          <Text style={styles.period}>{fiscalRange(item.startsOn, item.endsOn)}</Text>
          <Text style={styles.meta}>인계 완료 · 최종 잔액 {formatWon(item.finalBalanceWon)}</Text>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '700', color: theme.colors.text.primary },
  hint: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  card: {
    backgroundColor: theme.colors.bg.subtle,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: 4,
  },
  year: { ...theme.typography.body, fontWeight: '700', color: theme.colors.text.primary },
  period: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  meta: { ...theme.typography.bodySmall, color: theme.colors.text.primary },
});