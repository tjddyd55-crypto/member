import { useLocalSearchParams } from 'expo-router';
import { EmptyState, Screen } from '../../../../../src/design/ui';
import { EntryFormScreen, type EntrySegment } from '../../../../../src/features/finance/EntryFormScreen';

function resolveSegment(sponsorship?: string, type?: string): EntrySegment {
  if (sponsorship === '1') return 'sponsorship';
  if (type === 'income') return 'income';
  return 'expense';
}

export default function FinanceAddScreen() {
  const params = useLocalSearchParams<{
    groupId: string;
    sponsorship?: string;
    type?: string;
    eventId?: string;
    sponsorshipId?: string;
    eventContext?: string;
  }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const initialEventId = typeof params.eventId === 'string' ? params.eventId : undefined;
  const sponsorshipId = typeof params.sponsorshipId === 'string' ? params.sponsorshipId : undefined;
  const lockEventContext = params.eventContext === '1';

  if (!groupId) {
    return (
      <Screen>
        <EmptyState title="모임을 찾을 수 없습니다" />
      </Screen>
    );
  }

  const initialSegment = resolveSegment(
    typeof params.sponsorship === 'string' ? params.sponsorship : undefined,
    typeof params.type === 'string' ? params.type : undefined,
  );

  return (
    <EntryFormScreen
      groupId={groupId}
      initialSegment={initialSegment}
      initialEventId={initialEventId}
      sponsorshipId={sponsorshipId}
      lockEventContext={lockEventContext}
    />
  );
}
