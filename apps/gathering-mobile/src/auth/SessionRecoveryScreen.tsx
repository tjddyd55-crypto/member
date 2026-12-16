import { Body, Button, Screen, Title } from '../design/ui';

export function SessionRecoveryScreen({
  onRetry,
  onLogout,
  retrying,
}: {
  onRetry: () => void;
  onLogout: () => void;
  retrying: boolean;
}) {
  return (
    <Screen>
      <Title>연결을 확인하지 못했습니다</Title>
      <Body>
        네트워크가 불안정하거나 서버가 잠시 응답하지 않습니다. 이 기기에 저장된 로그인은 지우지
        않았습니다.
      </Body>
      <Button label="다시 시도" onPress={onRetry} loading={retrying} />
      <Button label="로그아웃" variant="secondary" onPress={onLogout} />
    </Screen>
  );
}
