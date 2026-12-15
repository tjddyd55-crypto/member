import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ApiError, api } from '../../../../src/api/client';
import { ErrorState, LoadingState, Screen } from '../../../../src/design/ui';
import { MEMBER_BOOK_COLORS } from '../../../../src/features/local/member-book';
import { LocalSmsPane } from '../../../../src/features/local/LocalSmsPane';
import { canManageLocalSms } from '../../../../src/features/local/local-sms-access';
import { resolveLocalScreenView } from '../../../../src/features/local/state';

const NAVY = MEMBER_BOOK_COLORS.navy;

export default function LocalAdminSmsScreen() {
  const [localId, setLocalId] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const resolveAccess = useCallback(async () => {
    setStatus('loading');
    setMessage('');
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      const id = me.affiliation?.local?.id ?? null;
      if (view.phase !== 'D' || !id) {
        setMessage('승인된 로컬 회원만 이용할 수 있습니다.');
        setLocalId(null);
        setStatus('error');
        return;
      }
      const allowed = await canManageLocalSms(id, me);
      if (!allowed) {
        setMessage('문자 관리 권한이 없습니다.');
        setLocalId(null);
        setStatus('error');
        return;
      }
      setLocalId(id);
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
    void resolveAccess();
  }, [resolveAccess]);

  const header = (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로"
        style={styles.back}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/local/admin'))}
      >
        <Text style={styles.backLabel}>←</Text>
      </Pressable>
      <View style={styles.titles}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.title}>
          문자 보내기
        </Text>
        <Text style={styles.subtitle}>기록 전용</Text>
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
        <ErrorState message={message} onRetry={() => void resolveAccess()} />
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      <LocalSmsPane localId={localId} />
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
  backLabel: { color: MEMBER_BOOK_COLORS.paper, fontSize: 22 },
  titles: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { color: MEMBER_BOOK_COLORS.paper, fontSize: 20, fontWeight: '700' },
  subtitle: { color: MEMBER_BOOK_COLORS.line, fontSize: 11 },
});