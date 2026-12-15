import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import type { GatheringGroupSummary } from '@member/contracts';
import { api } from '../../api/client';
import { visibleRoleLabels } from '../../copy';
import { Body, Button, LoadingState, Title } from '../../design/ui';
import { theme } from '../../theme';
import { LOCAL_MY_INFO_EDIT_ROUTE } from '../local/local-home-tiles';
import {
  localDisplayName,
  localMembershipStatusLabel,
  resolveLocalScreenView,
  type LocalMeResponse,
} from '../local/state';

type LoadStatus = 'loading' | 'ready' | 'error';

export function ProfileIntegrationSummary() {
  const [localStatus, setLocalStatus] = useState<LoadStatus>('loading');
  const [localMe, setLocalMe] = useState<LocalMeResponse | null>(null);
  const [localMessage, setLocalMessage] = useState('');
  const [groupsStatus, setGroupsStatus] = useState<LoadStatus>('loading');
  const [groups, setGroups] = useState<GatheringGroupSummary[]>([]);
  const [groupsMessage, setGroupsMessage] = useState('');

  const loadLocal = useCallback(async () => {
    setLocalStatus('loading');
    try {
      const payload = await api.localMe();
      setLocalMe(payload);
      setLocalStatus('ready');
    } catch (error) {
      setLocalMessage(error instanceof Error ? error.message : '로컬 정보를 불러오지 못했습니다.');
      setLocalStatus('error');
    }
  }, []);

  const loadGroups = useCallback(async () => {
    setGroupsStatus('loading');
    try {
      const result = await api.groups();
      setGroups(result.items);
      setGroupsStatus('ready');
    } catch (error) {
      setGroupsMessage(error instanceof Error ? error.message : '모임 목록을 불러오지 못했습니다.');
      setGroupsStatus('error');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadLocal();
      void loadGroups();
    }, [loadLocal, loadGroups]),
  );

  const localView = localMe ? resolveLocalScreenView(localMe) : null;
  const localName = localMe ? localDisplayName(localMe) : '';
  const showLocalEdit = localView?.phase === 'D';

  return (
    <View style={styles.root}>
      <View style={styles.section}>
        <Title>로컬</Title>
        {localStatus === 'loading' ? <LoadingState /> : null}
        {localStatus === 'error' ? (
          <>
            <Body>{localMessage}</Body>
            <Button label="다시 불러오기" variant="secondary" onPress={() => void loadLocal()} />
          </>
        ) : null}
        {localStatus === 'ready' && localMe ? (
          <>
            {localName ? <Body>소속: {localName}</Body> : <Body>소속 로컬 정보 없음</Body>}
            <Body>회원 상태: {localMembershipStatusLabel(localMe)}</Body>
            {showLocalEdit ? (
              <Button
                label="내 로컬 정보 수정"
                variant="secondary"
                onPress={() => router.push(LOCAL_MY_INFO_EDIT_ROUTE)}
              />
            ) : null}
          </>
        ) : null}
      </View>

      <View style={styles.section}>
        <Title>모임</Title>
        {groupsStatus === 'loading' ? <LoadingState /> : null}
        {groupsStatus === 'error' ? (
          <>
            <Body>{groupsMessage}</Body>
            <Button label="다시 불러오기" variant="secondary" onPress={() => void loadGroups()} />
          </>
        ) : null}
        {groupsStatus === 'ready' && groups.length === 0 ? (
          <Body>참여 중인 모임이 없습니다.</Body>
        ) : null}
        {groupsStatus === 'ready'
          ? groups.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                disabled={item.membershipStatus !== 'ACTIVE'}
                onPress={() => router.push(`/(app)/groups/${item.id}`)}
                style={styles.card}
              >
                <Text style={styles.cardTitle}>{item.name}</Text>
                <Text style={styles.cardMeta}>
                  {item.membershipStatus === 'PENDING'
                    ? '승인 대기'
                    : visibleRoleLabels(item.roles)}
                </Text>
              </Pressable>
            ))
          : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: theme.space[16] },
  section: { gap: theme.space[8] },
  card: {
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.radius[16],
    padding: theme.space[12],
    gap: theme.space[4],
    backgroundColor: theme.colors.bg.default,
  },
  cardTitle: { ...theme.typography.cardTitle, color: theme.colors.text.primary, fontWeight: '700' },
  cardMeta: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
});