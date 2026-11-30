import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../../../../src/api/client';
import { EmptyState, ErrorState, LoadingState, Screen } from '../../../../../../src/design/ui';
import { GroupFinancePane } from '../../../../../../src/features/finance/FinancePanes';
import { READ_ONLY_CHIP, readOnlyLedgerTitle } from '../../../../../../src/features/finance/archive-view';
import { theme } from '../../../../../../src/theme';

export default function FinanceArchiveYearScreen() {
  const params = useLocalSearchParams<{ groupId: string; year: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const yearRaw = typeof params.year === 'string' ? params.year : '';
  const year = Number.parseInt(yearRaw, 10);
  const yearValid = Number.isFinite(year) && year > 0;

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const verify = useCallback(async () => {
    if (!groupId || !yearValid) return;
    setStatus('loading');
    try {
      const summary = await api.finance(groupId, year);
      if (summary.status !== 'CLOSED') {
        setMessage('인계가 완료된 연도만 조회할 수 있습니다.');
        setStatus('error');
        return;
      }
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '장부를 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [groupId, year, yearValid]);

  useEffect(() => {
    void verify();
  }, [verify]);

  if (!groupId || !yearValid) {
    return (
      <Screen>
        <EmptyState title="연도를 찾을 수 없습니다" />
      </Screen>
    );
  }

  if (status === 'loading') {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }

  if (status === 'error') {
    return (
      <Screen>
        <ErrorState message={message} onRetry={() => void verify()} />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Text style={styles.title}>{readOnlyLedgerTitle(year)}</Text>
        <View style={styles.chip}>
          <Text style={styles.chipText}>{READ_ONLY_CHIP}</Text>
        </View>
      </View>
      <GroupFinancePane groupId={groupId} canWrite={false} readOnly yearOverride={year} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[8],
    marginBottom: theme.space[8],
  },
  title: { fontSize: 20, fontWeight: '700', color: theme.colors.text.primary, flex: 1 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: theme.colors.bg.subtle,
    borderWidth: 1,
    borderColor: theme.colors.border.default,
  },
  chipText: { fontSize: 12, fontWeight: '600', color: theme.colors.text.secondary },
});