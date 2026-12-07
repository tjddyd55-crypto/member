import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ApiError, api } from '../../../../src/api/client';
import { ErrorState, LoadingState, Screen } from '../../../../src/design/ui';
import { SecretaryRosterPane } from '../../../../src/features/local/SecretaryRosterPane';
import { MEMBER_BOOK_COLORS } from '../../../../src/features/local/member-book';
import { resolveLocalScreenView } from '../../../../src/features/local/state';

const NAVY = MEMBER_BOOK_COLORS.navy;

export default function LocalSecretaryRosterScreen() {
  const [localId, setLocalId] = useState<string | null>(null);
  const [membershipRole, setMembershipRole] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const resolveMember = useCallback(async () => {
    setStatus('loading');
    setMessage('');
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      if (view.phase !== 'D' || !me.affiliation?.local?.id) {
        setMessage('승인된 로컬 회원만 이용할 수 있습니다.');
        setLocalId(null);
        setStatus('error');
        return;
      }
      setLocalId(me.affiliation.local.id);
      setMembershipRole(me.membership?.role ?? null);
      setStatus('ready');
    } catch (error) {
      setMessage(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : '권한을 확인하지 못했습니다.',
      );
      setLocalId(null);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void resolveMember();
  }, [resolveMember]);

  const header = (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로"
        style={styles.back}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/local/handover'))}
      >
        <Text style={styles.backLabel}>←</Text>
      </Pressable>
      <View style={styles.titles}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.title}>
          사무국장 지정·명부 확정
        </Text>
        <Text style={styles.subtitle}>로컬 인계</Text>
      </View>
      <View style={styles.back} />
    </View>
  );

  if (status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState />
      </Screen>
    );
  }

  if (status === 'error' || !localId) {
    return (
      <Screen header={header}>
        <ErrorState message={message} onRetry={() => void resolveMember()} />
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      <SecretaryRosterPane localId={localId} membershipRole={membershipRole} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: NAVY,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  back: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  backLabel: { color: '#ffffff', fontSize: 22 },
  titles: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { color: '#ffffff', fontSize: 17, fontWeight: '700' },
  subtitle: { color: '#d9e0e7', fontSize: 11 },
});