import { Redirect, Stack, usePathname } from 'expo-router';
import { useAuth } from '../../src/auth/AuthProvider';
import { SessionRecoveryScreen } from '../../src/auth/SessionRecoveryScreen';
import { sessionGate } from '../../src/auth/session-recovery';
import { LoadingState, Screen } from '../../src/design/ui';
import { AppChrome } from '../../src/features/group/AppChrome';

export default function AppLayout() {
  const { sessionStatus, user, retrySession, logout, retrying } = useAuth();
  const pathname = usePathname();
  if (pathname === '/legal/privacy' || pathname === '/legal/terms') {
    return <Stack screenOptions={{ headerShown: false }} />;
  }
  const gate = sessionGate(sessionStatus, Boolean(user));
  if (gate === 'loading') {
    return (
      <Screen>
        <LoadingState />
      </Screen>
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
  return (
    <AppChrome>
      <Stack screenOptions={{ headerShown: false }} />
    </AppChrome>
  );
}
