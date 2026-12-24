import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import type { GatheringGroupSummary } from '@member/contracts';
import { api } from '../../../src/api/client';
import { visibleRoleLabels } from '../../../src/copy';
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
} from '../../../src/design/ui';
import { theme } from '../../../src/theme';

export default function GroupsScreen() {
  const [items, setItems] = useState<GatheringGroupSummary[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [looking, setLooking] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [nextEvents, setNextEvents] = useState<Record<string, GatheringEventView> | null>(null);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const result = await api.groups();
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
      void load();
    }, [load]),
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
      <View style={styles.inviteRow}>
        <TextInput
          accessibilityLabel="초대 링크 또는 초대 코드"
          placeholder="초대 링크 또는 초대 코드 입력"
          placeholderTextColor={theme.colors.text.disabled}
          value={inviteCode}
          onChangeText={(value) => {
            setInviteCode(value);
            setInviteError('');
          }}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={() => void findGroup()}
          style={styles.inviteInput}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="초대 확인"
          disabled={looking}
          onPress={() => void findGroup()}
          style={({ pressed }) => [
            styles.confirmButton,
            pressed && { backgroundColor: theme.colors.primary.pressed },
            looking && styles.disabled,
          ]}
        >
          <Text style={styles.confirmLabel}>확인</Text>
        </Pressable>
      </View>
      {inviteError ? <Body>{inviteError}</Body> : null}

      <View style={styles.listHeader}>
        <Text accessibilityRole="header" style={styles.listTitle}>
          내 모임
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(app)/groups/create')}
          hitSlop={8}
          style={styles.createLink}
        >
          <Text style={styles.createLinkLabel}>+ 모임 만들기</Text>
        </Pressable>
      </View>
      {status === 'loading' && items.length === 0 ? <LoadingState /> : null}
      {status === 'error' ? (
        <ErrorState message={message} onRetry={() => void load()} />
      ) : null}
      {status === 'ready' && items.length === 0 ? (
        <EmptyState
          title="참여 중인 모임이 없습니다"
          description="위에 받은 초대 링크나 초대 코드를 입력하거나 모임을 만드세요."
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  inviteRow: { flexDirection: 'row', alignItems: 'stretch', gap: theme.space[8] },
  inviteInput: {
    flex: 1,
    minHeight: theme.layout.inputMinHeight,
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.radius[12],
    paddingHorizontal: theme.layout.horizontalGutter,
    ...theme.typography.body,
    color: theme.colors.text.primary,
    backgroundColor: theme.colors.bg.default,
  },
  confirmButton: {
    minWidth: 72,
    minHeight: theme.layout.inputMinHeight,
    paddingHorizontal: theme.space[16],
    borderRadius: theme.radius[12],
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary.default,
  },
  confirmLabel: { ...theme.typography.button, color: theme.colors.text.onPrimary },
  disabled: { opacity: 0.5 },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: theme.space[8],
  },
  listTitle: { ...theme.typography.body, fontWeight: '700', color: theme.colors.text.primary },
  createLink: { minHeight: 36, justifyContent: 'center', paddingHorizontal: theme.space[4] },
  createLinkLabel: { ...theme.typography.bodySmall, fontWeight: '700', color: '#1B3A6B' },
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
