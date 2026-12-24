import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { Body, Button, Notice, Screen } from '../../../../../src/design/ui';
import { invitationEditorEntryUrl } from '../../../../../src/features/invitations/editor-url';
import { isPaymentUrl } from '../../../../../src/features/invitations/is-payment-url';
import { clearInvitationLaunch, takeInvitationLaunch } from '../../../../../src/features/invitations/launch-session';
import { theme } from '../../../../../src/theme';

const PAYMENT_NOTICE = '이 페이지는 앱에서 열 수 없습니다.';

export default function InvitationEditorScreen() {
  const params = useLocalSearchParams<{ groupId: string; eventId?: string }>();
  const eventId = typeof params.eventId === 'string' && params.eventId ? params.eventId : undefined;
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const webRef = useRef<WebView>(null);
  const [entryUrl, setEntryUrl] = useState<string | null>(null);
  const [servicePending, setServicePending] = useState(false);
  const [missingSession, setMissingSession] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [paymentBlocked, setPaymentBlocked] = useState(false);

  useEffect(() => {
    const launch = takeInvitationLaunch();
    if (!launch) {
      setMissingSession(true);
      return;
    }
    if (!launch.launchUrl) {
      setServicePending(true);
      return;
    }
    setEntryUrl(invitationEditorEntryUrl(launch.launchUrl, launch.token));
    return () => clearInvitationLaunch();
  }, []);

  const closeToList = useCallback(
    (refresh = true) => {
      clearInvitationLaunch();
      if (refresh) {
        router.replace({ pathname: '/(app)/groups/[groupId]/invitations', params: eventId ? { groupId, eventId } : { groupId } });
        return;
      }
      router.back();
    },
    [groupId, eventId],
  );

  const handleBack = useCallback(() => {
    if (webRef.current && canGoBack) {
      webRef.current.goBack();
      return true;
    }
    closeToList(true);
    return true;
  }, [canGoBack, closeToList]);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;
      const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
      return () => sub.remove();
    }, [handleBack]),
  );

  const onShouldStart = useCallback((request: ShouldStartLoadRequest) => {
    if (request.url === 'about:blank') return true;
    if (isPaymentUrl(request.url)) {
      setPaymentBlocked(true);
      return false;
    }
    setPaymentBlocked(false);
    return true;
  }, []);

  const onNavChange = useCallback((nav: WebViewNavigation) => {
    setCanGoBack(nav.canGoBack);
    if (nav.url && isPaymentUrl(nav.url)) setPaymentBlocked(true);
  }, []);

  const header = (
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="닫기" style={styles.close} onPress={() => closeToList(true)}>
        <Text style={styles.closeLabel}>닫기</Text>
      </Pressable>
      <Text style={styles.headerTitle}>초대장 편집</Text>
      <View style={styles.close} />
    </View>
  );

  if (missingSession) {
    return (
      <Screen header={header}>
        <Body>편집 세션이 없습니다. 목록에서 다시 열어 주세요.</Body>
        <Button label="목록으로" onPress={() => closeToList(true)} />
      </Screen>
    );
  }

  if (servicePending) {
    return (
      <Screen header={header}>
        <Notice>초대장 서비스 준비 중입니다. 잠시 후 다시 시도해 주세요.</Notice>
        <Button label="목록으로" onPress={() => closeToList(true)} />
      </Screen>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <Screen header={header}>
        <Notice>초대장 편집은 앱(Android·iOS)에서 이용할 수 있습니다.</Notice>
        <Button label="목록으로" onPress={() => closeToList(true)} />
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      {paymentBlocked ? <Notice>{PAYMENT_NOTICE}</Notice> : null}
      {entryUrl ? (
        <WebView
          ref={webRef}
          source={{ uri: entryUrl }}
          style={styles.webview}
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={onShouldStart}
          onNavigationStateChange={onNavChange}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  close: { minWidth: 56, minHeight: 44, justifyContent: 'center' },
  closeLabel: { fontSize: 14, fontWeight: '600', color: theme.colors.primary.default },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: theme.colors.text.primary },
  webview: { flex: 1, minHeight: 400 },
});