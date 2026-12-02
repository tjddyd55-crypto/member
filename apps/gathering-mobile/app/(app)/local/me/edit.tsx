import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { ApiError, api } from '../../../../src/api/client';
import { ErrorState, LoadingState, Screen } from '../../../../src/design/ui';
import { LOCAL_COLORS } from '../../../../src/features/local/local-tokens';
import { MyInfoEditPane } from '../../../../src/features/local/MyInfoEditPane';
import { resolveLocalScreenView } from '../../../../src/features/local/state';

const UNSAVED_TITLE = '변경 사항이 있습니다';
const UNSAVED_MESSAGE = '저장하지 않은 내용이 있습니다. 나가시겠습니까?';

export default function LocalMyInfoEditScreen() {
  const navigation = useNavigation();
  const [localId, setLocalId] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const dirtyRef = useRef(false);
  const leaveConfirmedRef = useRef(false);

  const resolveLocal = useCallback(async () => {
    setStatus('loading');
    setMessage('');
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      if (view.phase !== 'D' || !me.affiliation?.local?.id) {
        setMessage('승인된 로컬 회원만 내 정보를 편집할 수 있습니다.');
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

  const leaveScreen = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(app)/local');
  }, []);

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
    if (!dirtyRef.current || leaveConfirmedRef.current) {
      leaveScreen();
      return;
    }
    leaveScreen();
  }, [leaveScreen]);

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
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.title}>
          내 정보 편집
        </Text>
        <Text style={styles.subtitle}>로컬 회원수첩</Text>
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
        <ErrorState message={message} onRetry={() => void resolveLocal()} />
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      <MyInfoEditPane localId={localId} onDirtyChange={(dirty) => { dirtyRef.current = dirty; }} />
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
    paddingVertical: 10,
  },
  back: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  backLabel: { color: LOCAL_COLORS.paper, fontSize: 22 },
  titles: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { color: LOCAL_COLORS.paper, fontSize: 20, fontWeight: '700' },
  subtitle: { color: LOCAL_COLORS.line, fontSize: 11 },
});