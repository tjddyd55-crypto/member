import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { ApiError, api } from '../../../../src/api/client';
import { ErrorState, LoadingState, Screen } from '../../../../src/design/ui';
import { AdminMemberFormPane } from '../../../../src/features/local/AdminMemberFormPane';
import { isLocalAdminRole } from '../../../../src/features/local/admin-member-form';
import { MEMBER_BOOK_COLORS } from '../../../../src/features/local/member-book';
import { resolveLocalScreenView } from '../../../../src/features/local/state';

const UNSAVED_TITLE = '변경 사항이 있습니다';
const UNSAVED_MESSAGE = '저장하지 않은 내용이 있습니다. 나가시겠습니까?';

export default function LocalAdminMemberEditScreen() {
  const { memberProfileId } = useLocalSearchParams<{ memberProfileId: string }>();
  const navigation = useNavigation();
  const [localId, setLocalId] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const dirtyRef = useRef(false);
  const leaveConfirmedRef = useRef(false);

  const profileId = typeof memberProfileId === 'string' ? memberProfileId : '';

  const resolveAdmin = useCallback(async () => {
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
      if (!isLocalAdminRole(me.membership?.role)) {
        setMessage('로컬 관리자만 회원을 수정할 수 있습니다.');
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
            : '권한을 확인하지 못했습니다.',
      );
      setLocalId(null);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void resolveAdmin();
  }, [resolveAdmin]);

  const leaveScreen = useCallback(() => {
    if (router.canGoBack()) router.back();
    else if (profileId) router.replace(`/(app)/local/members/${profileId}`);
    else router.replace('/(app)/local/members');
  }, [profileId]);

  const confirmLeave = useCallback(
    (onLeave: () => void) => {
      Alert.alert(UNSAVED_TITLE, UNSAVED_MESSAGE, [
        { text: '머무르기', style: 'cancel' },
        {
          text: '나가기',
          style: 'destructive',
          onPress: () => {
            leaveConfirmedRef.current = true;
            onLeave();
          },
        },
      ]);
    },
    [],
  );

  const goBack = useCallback(() => {
    if (dirtyRef.current && !leaveConfirmedRef.current) {
      confirmLeave(leaveScreen);
      return;
    }
    leaveScreen();
  }, [confirmLeave, leaveScreen]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (!dirtyRef.current || leaveConfirmedRef.current) return;
      event.preventDefault();
      confirmLeave(() => navigation.dispatch(event.data.action));
    });
    return unsubscribe;
  }, [confirmLeave, navigation]);

  const header = (
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="뒤로" style={styles.back} onPress={goBack}>
        <Text style={styles.backLabel}>←</Text>
      </Pressable>
      <View style={styles.titles}>
        <Text accessibilityLabel={`회원 프로필`} numberOfLines={1} ellipsizeMode="tail" style={styles.title}>
          관리자 수정
        </Text>
      </View>
      <View style={styles.back} />
    </View>
  );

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
        <ErrorState message={message} onRetry={() => void resolveAdmin()} />
      </Screen>
    );
  }

  return (
    <Screen flush header={header} scroll={false}>
      <AdminMemberFormPane
        localId={localId}
        mode="edit"
        memberProfileId={profileId}
        onDirtyChange={(dirty) => {
          dirtyRef.current = dirty;
        }}
        onSaved={() => {
          dirtyRef.current = false;
        }}
      />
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