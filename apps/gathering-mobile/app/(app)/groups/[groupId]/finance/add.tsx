import { Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { EmptyState, Screen } from '../../../../../src/design/ui';
import { TransactionEditorModal } from '../../../../../src/features/finance/AccountingMainPane';

export default function FinanceAddScreen() {
  const params = useLocalSearchParams<{ groupId: string; sponsorship?: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const sponsorshipOnly = params.sponsorship === '1';

  if (sponsorshipOnly) {
    return (
      <Screen scroll>
        <Text>찬조·협찬 추가</Text>
        <EmptyState title="찬조·협찬 입력 화면은 다음 단계(HA-09)에서 연결됩니다" />
      </Screen>
    );
  }

  if (!groupId) {
    return (
      <Screen>
        <EmptyState title="모임을 찾을 수 없습니다" />
      </Screen>
    );
  }

  return (
    <TransactionEditorModal
      groupId={groupId}
      onClose={() => router.back()}
      onSaved={() => router.back()}
    />
  );
}