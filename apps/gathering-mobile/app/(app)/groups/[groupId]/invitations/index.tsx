import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { GatheringInvitationView } from '../../../../../src/api/client';
import { api, ApiError } from '../../../../../src/api/client';
import { Body, Button, EmptyState, ErrorState, LoadingState, Notice, Screen } from '../../../../../src/design/ui';
import {
  formatInvitationDate,
  invitationEventLink,
  invitationStatusLabel,
  invitationTitle,
} from '../../../../../src/features/invitations/labels';
import { setInvitationLaunch } from '../../../../../src/features/invitations/launch-session';
import { theme } from '../../../../../src/theme';

export default function GroupInvitationsScreen() {
  const params = useLocalSearchParams<{ groupId: string; eventId?: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const eventId = typeof params.eventId === 'string' && params.eventId ? params.eventId : undefined;
  const [items, setItems] = useState<GatheringInvitationView[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'forbidden' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    if (!groupId) return;
    setStatus('loading');
    setMessage('');
    try {
      const page = await api.listGroupInvitations(groupId, eventId);
      setItems(page.items);
      setStatus('ready');
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        setStatus('forbidden');
        setMessage('초대장을 관리할 권한이 없습니다.');
        return;
      }
      setMessage(error instanceof Error ? error.message : '초대장 목록을 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [eventId, groupId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const openEditor = async (body: { eventId?: string; invitationId?: string }) => {
    const launchBody = eventId && !body.invitationId ? { ...body, eventId } : body;
    const key = body.invitationId ?? '__create__';
    if (body.invitationId) setBusyId(body.invitationId);
    else setCreating(true);
    try {
      const launch = await api.launchGroupInvitation(groupId, launchBody);
      setInvitationLaunch(launch);
      router.push({ pathname: '/(app)/groups/[groupId]/invitations/editor', params: eventId ? { groupId, eventId } : { groupId } });
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        setStatus('forbidden');
        setMessage('초대장을 관리할 권한이 없습니다.');
      } else {
        setMessage(error instanceof Error ? error.message : '초대장 편집을 열지 못했습니다.');
        setStatus('error');
      }
    } finally {
      setBusyId(null);
      setCreating(false);
    }
  };

  return (
    <Screen scroll>
      <Text style={styles.title}>초대장</Text>
      {eventId ? <Notice>이 행사에 연결된 초대장만 보입니다.</Notice> : null}
      {status === 'loading' ? <LoadingState /> : null}
      {status === 'forbidden' ? <Body>{message}</Body> : null}
      {status === 'error' ? <ErrorState message={message} onRetry={() => void load()} /> : null}
      {status === 'ready' ? (
        <>
          <Button
            label="초대장 만들기"
            disabled={creating}
            onPress={() => void openEditor({})}
          />
          {items.length === 0 ? <EmptyState title="만든 초대장이 없습니다" /> : null}
          {items.map((item) => {
            const archived = item.status === 'ARCHIVED';
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ disabled: archived }}
                style={[styles.card, archived && styles.cardDisabled]}
                disabled={archived || busyId === item.id}
                onPress={() => {
                  if (archived) return;
                  void openEditor({ invitationId: item.id });
                }}
              >
                <Text style={styles.cardTitle}>{invitationTitle(item.title)}</Text>
                <Text style={styles.meta}>상태 · {invitationStatusLabel(item.status)}</Text>
                <Text style={styles.meta}>{invitationEventLink(item.eventId)}</Text>
                <Text style={styles.meta}>{formatInvitationDate(item.updatedAt)}</Text>
                {!archived ? (
                  <View style={styles.actions}>
                    <Text style={styles.action}>편집</Text>
                    <Pressable
                      accessibilityRole="button"
                      hitSlop={8}
                      onPress={(event) => {
                        event.stopPropagation();
                        router.push({
                          pathname: '/(app)/groups/[groupId]/invitations/[invitationId]/send',
                          params: { groupId, invitationId: item.id },
                        });
                      }}
                    >
                      <Text style={styles.action}>발송</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Text style={styles.action}>편집 불가</Text>
                )}
              </Pressable>
            );
          })}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '700', color: theme.colors.text.primary },
  card: {
    backgroundColor: theme.colors.bg.subtle,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: 4,
    borderWidth: 1,
    borderColor: theme.colors.border.default,
  },
  cardDisabled: { opacity: 0.65 },
  cardTitle: { ...theme.typography.body, fontWeight: '700', color: theme.colors.text.primary },
  meta: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  actions: { marginTop: 4, flexDirection: 'row', gap: 16 },
  action: { fontSize: 14, fontWeight: '600', color: theme.colors.primary.default },
});