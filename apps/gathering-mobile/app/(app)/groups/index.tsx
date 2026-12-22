import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import type { GatheringGroupSummary } from '@member/contracts';
import { api } from '../../../src/api/client';
import { APP_NAME, visibleRoleLabels } from '../../../src/copy';
import {
  nextEventsByGroup,
  nextScheduleLabel,
} from '../../../src/features/schedule/next-schedule';
import type { GatheringEventView } from '@member/contracts';
import {
  Body,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  TextField,
  Title,
} from '../../../src/design/ui';
import { theme } from '../../../src/theme';

export default function GroupsScreen() {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<GatheringGroupSummary[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [finding, setFinding] = useState(false);
  const [looking, setLooking] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [nextEvents, setNextEvents] = useState<Record<string, GatheringEventView> | null>(null);

  const load = useCallback(async (q?: string) => {
    setStatus('loading');
    try {
      const result = await api.groups(q);
      setItems(result.items);
      setStatus('ready');
      void loadNextEvents();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '모임 목록을 불러오지 못했습니다.');
      setStatus('error');
    }
  }, []);

  const loadNextEvents = useCallback(async () => {
    try {
      const found: Record<string, GatheringEventView> = {};
      let cursor: string | undefined;
      for (let page = 0; page < 5; page += 1) {
        const timeline = await api.eventsTimeline(undefined, 'upcoming', cursor);
        for (const [id, ev] of Object.entries(nextEventsByGroup(timeline.items))) found[id] ??= ev;
        if (!timeline.nextCursor) break;
        cursor = timeline.nextCursor;
      }
      setNextEvents(found);
    } catch {
      setNextEvents(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void load(query);
    }, [load, query]),
  );

  const findGroup = async () => {
    if (looking) return;
    setLooking(true);
    setInviteError('');
    try {
      const raw = inviteCode.trim();
      const compact = raw.replace(/[\s-]/g, '').toUpperCase();
      const code = /^[0-9A-F]{16}$/.test(compact) ? compact.match(/.{4}/g)?.join('-') : null;
      const token = code
        ? (await api.resolveInviteCode(code)).token
        : raw.split(/invite\/|join#[A-F0-9-]{19}\//).pop() ?? '';
      if (!/^[A-Za-z0-9_-]{20,128}$/.test(token)) throw new Error('모임 코드 또는 초대 링크를 확인해 주세요.');
      router.push(`/invite/${encodeURIComponent(token)}`);
    } catch (error) {
      setInviteError(error instanceof Error ? error.message : '모임을 찾지 못했습니다.');
    } finally {
      setLooking(false);
    }
  };

  return (
    <Screen>
      <Title>{APP_NAME}</Title>
      <Button label="모임 찾기" onPress={() => setFinding(!finding)} />
      {finding ? (
        <>
          <TextField label="모임 코드 또는 초대 링크" value={inviteCode}
            onChangeText={(value) => { setInviteCode(value); setInviteError(''); }}
            autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => void findGroup()} />
          <Button label="초대 확인" disabled={looking} onPress={() => void findGroup()} />
          {inviteError ? <Body>{inviteError}</Body> : null}
        </>
      ) : null}
      <Body>내 모임</Body>
      <TextField
        label="내 모임 검색"
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => void load(query)}
      />
      <Button label="검색" variant="secondary" onPress={() => void load(query)} />
      {status === 'loading' ? <LoadingState /> : null}
      {status === 'error' ? (
        <ErrorState message={message} onRetry={() => void load(query)} />
      ) : null}
      {status === 'ready' && items.length === 0 ? (
        <EmptyState
          title="참여 중인 모임이 없습니다"
          description="모임 찾기에서 받은 코드를 입력하거나 모임을 만드세요."
        />
      ) : null}
      {items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          disabled={item.membershipStatus !== 'ACTIVE'}
          onPress={() => router.push(`/(app)/groups/${item.id}`)}
          style={styles.card}
        >
          <Text style={styles.cardTitle}>{item.name}</Text>
          <Text style={styles.cardMeta}>
            {item.membershipStatus === 'PENDING' ? '승인 대기' : visibleRoleLabels(item.roles)} ·
            회원 {item.memberCount}명
          </Text>
          <Text style={styles.cardMeta}>협의회장 {item.presidentName ?? '미정'}</Text>
          <Text style={styles.cardMeta}>
            {item.financeYear ? `${item.financeYear} 회계연도` : '회계연도 정보 없음'} ·{' '}
            {nextEvents === null ? '' : nextScheduleLabel(nextEvents[item.id])}
          </Text>
        </Pressable>
      ))}
      <Button label="모임 만들기" onPress={() => router.push('/(app)/groups/create')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.radius[16],
    padding: theme.space[12],
    gap: theme.space[8],
    backgroundColor: theme.colors.bg.default,
  },
  cardTitle: { ...theme.typography.cardTitle, color: theme.colors.text.primary, fontWeight: '700' },
  cardMeta: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
});
