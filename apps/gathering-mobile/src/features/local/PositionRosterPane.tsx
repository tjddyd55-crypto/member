import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { ApiError, api, type LocalPositionRosterGroup, type LocalPositionRosterResponse } from '../../api/client';
import { EmptyState, ErrorState, LoadingState } from '../../design/ui';
import { theme } from '../../theme';
import { LOCAL_COLORS } from './local-tokens';
import { organizationDisplayLabel, positionCategoryGroupLabel } from './position-history';
import { resolveLocalScreenView } from './state';

type OrganizationTab = 'ACTIVE' | 'OB';
type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

const ORG_TABS: { id: OrganizationTab; label: string }[] = [
  { id: 'ACTIVE', label: '현역' },
  { id: 'OB', label: '특우' },
];

function offlineMessage(error: unknown) {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '직책 명부를 불러오지 못했습니다.';
}

function formatPositionTitle(name: string, termNumber: number | null) {
  if (termNumber == null) return name;
  return `${name} · ${termNumber}대`;
}

function RosterGroupBlock({ group }: { group: LocalPositionRosterGroup }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{positionCategoryGroupLabel(group.category)}</Text>
      {group.positions.map((position) => (
        <View key={position.positionId} style={styles.positionBlock}>
          <Text style={styles.positionName} numberOfLines={2} ellipsizeMode="tail">
            {formatPositionTitle(position.name, position.termNumber)}
          </Text>
          {position.members.map((member) => (
            <Pressable
              key={member.memberProfileId}
              accessibilityRole="button"
              accessibilityLabel={`${member.name} 회원 상세`}
              onPress={() =>
                router.push({
                  pathname: '/(app)/local/members/[memberProfileId]',
                  params: { memberProfileId: member.memberProfileId },
                })
              }
              style={styles.memberRow}
            >
              <Text style={styles.memberName} numberOfLines={1} ellipsizeMode="tail">
                {member.name}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

export function PositionRosterPane() {
  const [organization, setOrganization] = useState<OrganizationTab>('ACTIVE');
  const [localId, setLocalId] = useState<string | null>(null);
  const [gateMessage, setGateMessage] = useState<string | null>(null);
  const [gateStatus, setGateStatus] = useState<'loading' | 'ready' | 'blocked'>('loading');

  const [roster, setRoster] = useState<LocalPositionRosterResponse | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [status, setStatus] = useState<LoadStatus>('idle');
  const [message, setMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const rosterRequestSeq = useRef(0);
  const organizationRef = useRef(organization);
  organizationRef.current = organization;

  const loadLocal = useCallback(async () => {
    setGateStatus('loading');
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      if (view.phase !== 'D') {
        setGateMessage('승인된 로컬 회원만 직책 명부를 볼 수 있습니다.');
        setLocalId(null);
        setGateStatus('blocked');
      } else {
        setLocalId(me.affiliation?.local?.id ?? null);
        const missing = !me.affiliation?.local?.id;
        setGateMessage(missing ? '소속 로컬을 확인할 수 없습니다.' : null);
        setGateStatus(missing ? 'blocked' : 'ready');
      }
    } catch (error) {
      setGateMessage(offlineMessage(error));
      setLocalId(null);
      setGateStatus('blocked');
    }
  }, []);

  useEffect(() => {
    void loadLocal();
  }, [loadLocal]);

  const fetchRoster = useCallback(
    async (fromRefresh = false, yearOverride?: number | null) => {
      if (!localId) return;
      rosterRequestSeq.current += 1;
      const requestId = rosterRequestSeq.current;
      const requestOrganization = organization;
      const yearArg = yearOverride === undefined ? selectedYear ?? undefined : yearOverride ?? undefined;
      if (!fromRefresh) {
        setStatus('loading');
        setMessage('');
      }
      try {
        const response = await api.localPositionRoster(localId, {
          organization: requestOrganization,
          ...(yearArg != null ? { year: yearArg } : {}),
        });
        if (requestId !== rosterRequestSeq.current) return;
        if (response.organization !== organizationRef.current) return;
        setRoster(response);
        setSelectedYear(response.year);
        setStatus('ready');
      } catch (error) {
        if (requestId !== rosterRequestSeq.current) return;
        setMessage(offlineMessage(error));
        setStatus('error');
        if (!fromRefresh) {
          setRoster(null);
        }
      } finally {
        if (requestId === rosterRequestSeq.current) {
          setRefreshing(false);
        }
      }
    },
    [localId, organization, selectedYear],
  );

  useEffect(() => {
    if (gateStatus !== 'ready' || !localId) return;
    setSelectedYear(null);
    void fetchRoster(false, null);
  }, [gateStatus, localId, organization]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchRoster(true);
  }, [fetchRoster]);

  const onSelectYear = useCallback(
    (year: number) => {
      setSelectedYear(year);
      void fetchRoster(false, year);
    },
    [fetchRoster],
  );

  const tabBar = (
    <View style={styles.tabRow}>
      {ORG_TABS.map((tab) => (
        <Pressable
          key={tab.id}
          accessibilityRole="button"
          accessibilityState={{ selected: organization === tab.id }}
          onPress={() => setOrganization(tab.id)}
          style={[styles.tab, organization === tab.id && styles.tabOn]}
        >
          <Text style={[styles.tabLabel, organization === tab.id && styles.tabLabelOn]}>{tab.label}</Text>
        </Pressable>
      ))}
    </View>
  );

  if (gateStatus === 'loading') {
    return <LoadingState />;
  }
  if (gateMessage) {
    return (
      <View style={styles.gate}>
        <ErrorState message={gateMessage} onRetry={() => void loadLocal()} />
        <Pressable accessibilityRole="button" onPress={() => router.replace('/(app)/local')} style={styles.backLink}>
          <Text style={styles.backLinkLabel}>내 로컬으로</Text>
        </Pressable>
      </View>
    );
  }
  if (!localId) {
    return <ErrorState message="로컬 정보가 없습니다." onRetry={() => void loadLocal()} />;
  }

  if (status === 'loading' && !roster) {
    return (
      <View style={styles.screen}>
        {tabBar}
        <LoadingState />
      </View>
    );
  }

  if (status === 'error' && !roster) {
    return (
      <View style={styles.screen}>
        {tabBar}
        <ErrorState message={message} onRetry={() => void fetchRoster()} />
      </View>
    );
  }

  const availableYears = roster?.availableYears ?? [];
  const groups = roster?.groups ?? [];
  const showEmpty = status === 'ready' && groups.length === 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} accessibilityLabel="새로 고침" />
      }
    >
      {tabBar}
      {organization === roster?.organization && selectedYear != null ? (
        <Text style={styles.yearHint}>
          {organizationDisplayLabel(organization)} · {selectedYear}년
        </Text>
      ) : null}
      {availableYears.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.yearChipRow}
        >
          {availableYears.map((year) => (
            <Pressable
              key={year}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedYear === year }}
              onPress={() => onSelectYear(year)}
              style={[styles.yearChip, selectedYear === year && styles.yearChipOn]}
            >
              <Text style={[styles.yearChipLabel, selectedYear === year && styles.yearChipLabelOn]}>{year}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {showEmpty ? (
        <View style={styles.emptyWrap}>
          <EmptyState title="등록된 직책 명부가 없습니다." />
        </View>
      ) : (
        groups.map((group) => <RosterGroupBlock key={group.category} group={group} />)
      )}
      {refreshing ? (
        <View style={styles.footer}>
          <ActivityIndicator color={LOCAL_COLORS.navy} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LOCAL_COLORS.bg },
  scrollContent: {
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingBottom: theme.space[24],
    gap: theme.space[12],
    flexGrow: 1,
  },
  gate: { flex: 1, backgroundColor: LOCAL_COLORS.bg, padding: theme.space[12] },
  backLink: { alignSelf: 'center', padding: theme.space[12] },
  backLinkLabel: { color: LOCAL_COLORS.navy, fontSize: 15, fontWeight: '600' },
  tabRow: { flexDirection: 'row', gap: theme.space[8], paddingTop: theme.space[8] },
  tab: {
    flex: 1,
    minHeight: 44,
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LOCAL_COLORS.line,
    backgroundColor: LOCAL_COLORS.paper,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.space[8],
  },
  tabOn: { backgroundColor: LOCAL_COLORS.navy, borderColor: LOCAL_COLORS.navy },
  tabLabel: { color: LOCAL_COLORS.subtle, fontSize: 14, fontWeight: '600' },
  tabLabelOn: { color: LOCAL_COLORS.paper, fontWeight: '700' },
  yearHint: {
    color: LOCAL_COLORS.ink,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  yearChipRow: { flexDirection: 'row', gap: theme.space[8], paddingVertical: theme.space[4] },
  yearChip: {
    minHeight: 36,
    paddingHorizontal: theme.space[12],
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LOCAL_COLORS.line,
    backgroundColor: LOCAL_COLORS.paper,
    justifyContent: 'center',
  },
  yearChipOn: { backgroundColor: LOCAL_COLORS.navy, borderColor: LOCAL_COLORS.navy },
  yearChipLabel: { color: LOCAL_COLORS.subtle, fontSize: 14, fontWeight: '600' },
  yearChipLabelOn: { color: LOCAL_COLORS.paper, fontWeight: '700' },
  group: {
    backgroundColor: LOCAL_COLORS.paper,
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LOCAL_COLORS.line,
    padding: theme.space[12],
    gap: theme.space[8],
  },
  groupTitle: { color: LOCAL_COLORS.navy, fontSize: 15, fontWeight: '700' },
  positionBlock: { gap: theme.space[4], paddingTop: theme.space[4] },
  positionName: { color: LOCAL_COLORS.ink, fontSize: 14, fontWeight: '600' },
  memberRow: {
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: theme.space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LOCAL_COLORS.line,
  },
  memberName: { color: LOCAL_COLORS.ink, fontSize: 14 },
  emptyWrap: { paddingTop: theme.space[12] },
  footer: { paddingVertical: theme.space[16] },
});