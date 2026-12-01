import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect } from 'expo-router';
import { APP_NAME, DISCLAIMER } from '../src/copy';
import { useAuth } from '../src/auth/AuthProvider';
import { SessionRecoveryScreen } from '../src/auth/SessionRecoveryScreen';
import { sessionGate } from '../src/auth/session-recovery';
import { recoveryReveal } from '../src/session/recovery-reveal';
import { inviteStorage } from '../src/storage/secure';
import { theme } from '../src/theme';

export default function SplashScreen() {
  const { sessionStatus, user, retrySession, logout, retrying } = useAuth();
  const [pendingInvite, setPendingInvite] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    void inviteStorage.get().then((token) => setPendingInvite(token));
  }, [user]);

  const gate = sessionGate(sessionStatus, Boolean(user));
  if (gate === 'loading' || pendingInvite === undefined) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.mark}>{APP_NAME}</Text>
        <Text style={styles.sub}>모임</Text>
        <ActivityIndicator color={theme.colors.primary.default} />
        <Text style={styles.note}>{DISCLAIMER}</Text>
      </SafeAreaView>
    );
  }

  if (gate === 'recovery') {
    return (
      <SessionRecoveryScreen
        onRetry={() => void retrySession()}
        onLogout={() => void logout()}
        retrying={retrying}
      />
    );
  }
  if (gate === 'login') return <Redirect href="/(auth)/login" />;
  if (recoveryReveal.has()) return <Redirect href="/(auth)/recovery-codes" />;
  if (pendingInvite) return <Redirect href={`/invite/${pendingInvite}`} />;
  return <Redirect href="/(app)/groups" />;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.bg.default,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.layout.horizontalGutter,
    gap: theme.space[12],
  },
  mark: { ...theme.typography.display, color: theme.colors.text.primary },
  sub: { ...theme.typography.sectionTitle, color: theme.colors.accent },
  note: {
    ...theme.typography.caption,
    color: theme.colors.text.secondary,
    textAlign: 'center',
    marginTop: theme.space[24],
  },
});
