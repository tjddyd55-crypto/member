import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ApiError, api } from '../../../../src/api/client';
import { ErrorState, LoadingState, Screen } from '../../../../src/design/ui';
import { formatKstInput } from '../../../../src/features/local/SchedulePane';
import { LOCAL_COLORS } from '../../../../src/features/local/local-tokens';

type LocalEventDetail = Awaited<ReturnType<typeof api.localEvent>>['event'];

export default function LocalEventDetailScreen() {
  const params = useLocalSearchParams<{ eventId: string; localId?: string }>();
  const eventId = String(params.eventId ?? '');
  const [event, setEvent] = useState<LocalEventDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setStatus('loading');
    setMessage('');
    try {
      let localId = params.localId ? String(params.localId) : '';
      if (!localId) {
        const me = await api.localMe();
        localId = me.affiliation?.local?.id ?? '';
      }
      if (!localId) throw new Error('소속 로컬을 확인할 수 없습니다.');
      const result = await api.localEvent(localId, eventId);
      setEvent(result.event);
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof ApiError || error instanceof Error ? error.message : '일정을 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [eventId, params.localId]);

  useEffect(() => {
    void load();
  }, [load]);

  const header = (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로"
        style={styles.back}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/calendar'))}
      >
        <Text style={styles.backLabel}>←</Text>
      </Pressable>
      <View style={styles.titles}>
        <Text style={styles.title}>로컬 일정</Text>
      </View>
      <View style={styles.back} />
    </View>
  );

  return (
    <Screen flush header={header} scroll={false}>
      <ScrollView contentContainerStyle={styles.content}>
        {status === 'loading' ? <LoadingState /> : null}
        {status === 'error' ? <ErrorState message={message} onRetry={() => void load()} /> : null}
        {status === 'ready' && event ? (
          <View style={styles.body}>
            <View style={styles.badgeRow}>
              <Text style={styles.badge}>로컬 일정</Text>
              {event.status === 'CANCELLED' ? <Text style={styles.cancelBadge}>취소</Text> : null}
            </View>
            <Text style={styles.eventTitle}>{event.title}</Text>
            <Text style={styles.meta}>
              시작 {event.startsAt ? formatKstInput(event.startsAt) : '날짜 미정'}
            </Text>
            {event.endsAt ? <Text style={styles.meta}>종료 {formatKstInput(event.endsAt)}</Text> : null}
            {event.place ? <Text style={styles.meta}>장소 {event.place}</Text> : null}
            {event.description ? <Text style={styles.description}>{event.description}</Text> : null}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: LOCAL_COLORS.navy,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  back: { width: 44, minHeight: 36, justifyContent: 'center', alignItems: 'center' },
  backLabel: { color: LOCAL_COLORS.paper, fontSize: 22 },
  titles: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { color: LOCAL_COLORS.paper, fontSize: 17, fontWeight: '700' },
  content: { paddingHorizontal: 12, paddingVertical: 16, paddingBottom: 40 },
  body: { gap: 8 },
  badgeRow: { flexDirection: 'row', gap: 6 },
  badge: { color: LOCAL_COLORS.teal, backgroundColor: LOCAL_COLORS.green, fontSize: 12, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  cancelBadge: { color: LOCAL_COLORS.errorChipInk, backgroundColor: LOCAL_COLORS.errorChipBg, fontSize: 12, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  eventTitle: { color: LOCAL_COLORS.ink, fontSize: 20, fontWeight: '700' },
  meta: { color: LOCAL_COLORS.subtle, fontSize: 14 },
  description: { color: LOCAL_COLORS.ink, fontSize: 15, lineHeight: 22, marginTop: 8 },
});
