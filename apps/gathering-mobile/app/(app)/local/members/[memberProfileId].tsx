import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ApiError, api } from '../../../../src/api/client';
import { ErrorState, LoadingState, Screen } from '../../../../src/design/ui';
import { MemberBookDetailPane } from '../../../../src/features/local/MemberBookDetailPane';
import { MEMBER_BOOK_COLORS } from '../../../../src/features/local/member-book';
import { resolveLocalScreenView } from '../../../../src/features/local/state';

export default function LocalMemberDetailScreen() {
  const { memberProfileId } = useLocalSearchParams<{ memberProfileId: string }>();
  const [localId, setLocalId] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const resolveLocal = useCallback(async () => {
    setStatus('loading');
    setMessage('');
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      if (view.phase !== 'D' || !me.affiliation?.local?.id) {
        setMessage('승인된 로컬 회원만 회원 상세를 볼 수 있습니다.');
        setLocalId(null);
        setStatus('error');
        return;
      }
      setLocalId(me.affiliation.local.id);
      setStatus('ready');
    } catch (error) {
      setMessage(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : '로컬 정보를 확인하지 못했습니다.',
      );
      setLocalId(null);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void resolveLocal();
  }, [resolveLocal]);

  const header = (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로"
        style={styles.back}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/local/members'))}
      >
        <Text style={styles.backLabel}>←</Text>
      </Pressable>
      <View style={styles.titles}>
        <Text accessibilityLabel={`회원수첩`} numberOfLines={1} ellipsizeMode="tail" style={styles.title}>
          회원 상세
        </Text>
      </View>
      <View style={styles.back} />
    </View>
  );

  const profileId = typeof memberProfileId === 'string' ? memberProfileId : '';

  if (!profileId) {
    return (
      <Screen flush header={header}>
        <ErrorState message="회원을 찾을 수 없습니다." onRetry={() => router.replace('/(app)/local/members')} />
      </Screen>
    );
  }

  if (status === 'loading') {
    return (
      <Screen flush header={header}>
        <LoadingState />
      </Screen>
    );
  }

  if (status === 'error' || !localId) {
    return (
      <Screen flush header={header}>
        <ErrorState message={message} onRetry={() => void resolveLocal()} />
      </Screen>
    );
  }

  return (
    <Screen flush header={header} scroll={false}>
      <MemberBookDetailPane localId={localId} memberProfileId={profileId} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: MEMBER_BOOK_COLORS.navy,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  back: { width: 44, minHeight: 36, justifyContent: 'center', alignItems: 'center' },
  backLabel: { color: '#ffffff', fontSize: 22 },
  titles: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { color: '#ffffff', fontSize: 17, fontWeight: '700' },
  subtitle: { color: '#d9e0e7', fontSize: 11 },
});