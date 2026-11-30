import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { GatheringFinanceArchiveItem } from '@member/contracts';
import { api } from '../../../../../src/api/client';
import { EmptyState, ErrorState, LoadingState, Notice, Screen } from '../../../../../src/design/ui';
import {
  ARCHIVE_BANNER_PRIMARY,
  ARCHIVE_BANNER_SECONDARY,
  ARCHIVE_EMPTY_TITLE,
  ARCHIVE_HANDOVER_BADGE,
  ARCHIVE_SCREEN_HINT,
  ARCHIVE_SCREEN_TITLE,
  ARCHIVE_SECTION_TITLE,
  archiveCardSubtitle,
  archiveYearLedgerHref,
} from '../../../../../src/features/finance/archive-view';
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
      <Text style={styles.title}>{ARCHIVE_SCREEN_TITLE}</Text>
      <Text style={styles.hint}>{ARCHIVE_SCREEN_HINT}</Text>
      <View style={styles.banner}>
        <Text style={styles.bannerPrimary}>{ARCHIVE_BANNER_PRIMARY}</Text>
        <Text style={styles.bannerSecondary}>{ARCHIVE_BANNER_SECONDARY}</Text>
      </View>
      {status === 'loading' ? <LoadingState /> : null}
      {status === 'error' ? <ErrorState message={message} onRetry={() => void load()} /> : null}
      {status === 'ready' ? (
        <>
          <Text style={styles.sectionTitle}>{ARCHIVE_SECTION_TITLE}</Text>
          {items.length === 0 ? <EmptyState title={ARCHIVE_EMPTY_TITLE} /> : null}
          {items.map((item) => (
            <Pressable
              key={item.yearId}
              accessibilityRole="button"
              style={styles.card}
              onPress={() => router.push(archiveYearLedgerHref(groupId, item.yearId))}
            >
              <View style={styles.cardTop}>
                <Text style={styles.year}>{item.label}</Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{ARCHIVE_HANDOVER_BADGE}</Text>
                </View>
              </View>
              <View style={styles.cardBottom}>
                <Text style={styles.meta}>{archiveCardSubtitle(item)}</Text>
                <Text style={styles.chevron}>›</Text>
              </View>
            </Pressable>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '700', color: theme.colors.text.primary },
  hint: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  banner: {
    backgroundColor: '#F5F7FA',
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: 4,
    borderWidth: 1,
    borderColor: theme.colors.border.default,
  },
  bannerPrimary: { ...theme.typography.bodySmall, fontWeight: '600', color: theme.colors.text.primary },
  bannerSecondary: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  sectionTitle: { ...theme.typography.body, fontWeight: '700', color: theme.colors.text.primary, marginTop: 4 },
  card: {
    backgroundColor: theme.colors.bg.subtle,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: 8,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  year: { ...theme.typography.body, fontWeight: '700', color: theme.colors.text.primary },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#E8EEF7',
  },
  badgeText: { fontSize: 11, fontWeight: '600', color: '#1B3A6B' },
  cardBottom: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: { ...theme.typography.bodySmall, color: theme.colors.text.secondary, flex: 1 },
  chevron: { fontSize: 20, fontWeight: '600', color: theme.colors.text.secondary },
});