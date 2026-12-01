import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../../../../src/api/client';
import { EmptyState, LoadingState, Screen } from '../../../../../../src/design/ui';
import { EventLedgerDetailPane } from '../../../../../../src/features/finance/EventLedgerDetailPane';

export default function EventFinanceLedgerScreen() {
  const params = useLocalSearchParams<{ groupId: string; eventId: string; year?: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const eventId = typeof params.eventId === 'string' ? params.eventId : '';
  const yearRaw = typeof params.year === 'string' ? params.year : '';
  const yearParsed = yearRaw ? Number.parseInt(yearRaw, 10) : Number.NaN;
  const yearOverride = Number.isFinite(yearParsed) && yearParsed > 0 ? yearParsed : undefined;
  const [canWrite, setCanWrite] = useState(false);
  const [permStatus, setPermStatus] = useState<'loading' | 'ready'>('loading');

  const loadPermissions = useCallback(async () => {
    if (!groupId) return;
    setPermStatus('loading');
    try {
      const group = await api.group(groupId);
      setCanWrite(group.permissions.includes('FINANCE_WRITE'));
    } finally {
      setPermStatus('ready');
    }
  }, [groupId]);

  useEffect(() => {
    void loadPermissions();
  }, [loadPermissions]);

  if (!groupId || !eventId) {
    return (
      <Screen>
        <EmptyState title="행사를 찾을 수 없습니다" />
      </Screen>
    );
  }

  if (permStatus === 'loading') {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }

  return (
    <EventLedgerDetailPane
      groupId={groupId}
      eventId={eventId}
      canWrite={canWrite}
      yearOverride={yearOverride}
    />
  );
}