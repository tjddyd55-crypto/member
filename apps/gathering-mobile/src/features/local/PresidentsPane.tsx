import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { ApiError, api } from '../../api/client';
import { EmptyState, ErrorState, LoadingState } from '../../design/ui';
import { theme } from '../../theme';
import { LOCAL_COLORS } from './local-tokens';
import { PresidentGridCell } from './PresidentGridCell';
import { PresidentRow } from './PresidentRow';
import {
  chunkRows,
  loadPresidents,
  obGridCellWidth,
  presidentsScreenTitle,
  sortByTerm,
  type PresidentEntry,
  type PresidentsKind,
} from './presidents';
import { resolveLocalScreenView } from './state';

const OB_COLUMNS = 4;
const OB_COLUMN_GAP = theme.space[8];

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

function offlineMessage(error: unknown) {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '역대회장 목록을 불러오지 못했습니다.';
}

const PRESIDENTS_TABS: { id: PresidentsKind; label: string }[] = [
  { id: 'active', label: '현역 회장' },
  { id: 'ob', label: '특우회장' },
];

export function PresidentsPane() {
  const { width: screenWidth } = useWindowDimensions();
  const [kind, setKind] = useState<PresidentsKind>('active');
  const [localId, setLocalId] = useState<string | null>(null);
  const [gateMessage, setGateMessage] = useState<string | null>(null);
  const [gateStatus, setGateStatus] = useState<'loading' | 'ready' | 'blocked'>('loading');

  const [entries, setEntries] = useState<PresidentEntry[]>([]);
  const [status, setStatus] = useState<LoadStatus>('idle');
  const [message, setMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const screenTitle = presidentsScreenTitle(kind);
  const obCellWidth = useMemo(
    () => obGridCellWidth(screenWidth, theme.layout.horizontalGutter, OB_COLUMN_GAP),
    [screenWidth],
  );

  const loadLocal = useCallback(async () => {
    setGateStatus('loading');
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      if (view.phase !== 'D') {
        setGateMessage('승인된 로컬 회원만 역대회장 목록을 볼 수 있습니다.');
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

  const fetchList = useCallback(
    async (fromRefresh = false) => {
      if (!localId) return;
      if (!fromRefresh) {
        setStatus('loading');
        setMessage('');
      }
      try {
        const rows = sortByTerm(await loadPresidents(localId, kind));
        setEntries(rows);
        setStatus('ready');
      } catch (error) {
        setMessage(offlineMessage(error));
        setStatus('error');
        if (!fromRefresh) setEntries([]);
      } finally {
        setRefreshing(false);
      }
    },
    [kind, localId],
  );

  useEffect(() => {
    if (gateStatus !== 'ready' || !localId) return;
    void fetchList();
  }, [fetchList, gateStatus, localId, kind]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchList(true);
  }, [fetchList]);

  const tabBar = (
    <View style={styles.tabRow}>
      {PRESIDENTS_TABS.map((tab) => (
        <Pressable
          key={tab.id}
          accessibilityRole="button"
          accessibilityState={{ selected: kind === tab.id }}
          onPress={() => setKind(tab.id)}
          style={[styles.tab, kind === tab.id && styles.tabOn]}
        >
          <Text style={[styles.tabLabel, kind === tab.id && styles.tabLabelOn]}>{tab.label}</Text>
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

  if (status === 'loading' && entries.length === 0) {
    return (
      <View style={styles.screen}>
        <View style={styles.titleBlock}>
          <Text style={styles.screenTitle}>{screenTitle}</Text>
          {tabBar}
        </View>
        <LoadingState />
      </View>
    );
  }

  if (status === 'error' && entries.length === 0) {
    return (
      <View style={styles.screen}>
        <View style={styles.titleBlock}>
          <Text style={styles.screenTitle}>{screenTitle}</Text>
          {tabBar}
        </View>
        <ErrorState message={message} onRetry={() => void fetchList()} />
      </View>
    );
  }

  const empty = (
    <View style={styles.emptyWrap}>
      <EmptyState
        title="등록된 역대회장이 아직 없습니다."
        description="로컬 관리자가 등록하면 이곳에 표시됩니다."
      />
    </View>
  );

  if (kind === 'active') {
    return (
      <FlatList
        style={styles.screen}
        data={entries}
        keyExtractor={(item, index) => `${item.termStart}-${item.name}-${index}`}
        ListHeaderComponent={
          <View>
            <View style={styles.titleBlock}>
              <Text style={styles.screenTitle}>{screenTitle}</Text>
              {tabBar}
            </View>
          </View>
        }
        ListEmptyComponent={status === 'ready' ? empty : null}
        renderItem={({ item }) => <PresidentRow localId={localId} entry={item} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} accessibilityLabel="새로 고침" />
        }
        contentContainerStyle={styles.listContent}
      />
    );
  }

  const gridRows = chunkRows(entries, OB_COLUMNS);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.listContent}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} accessibilityLabel="새로 고침" />
      }
    >
      <View style={styles.titleBlock}>
        <Text style={styles.screenTitle}>{screenTitle}</Text>
        {tabBar}
      </View>
      {entries.length === 0 && status === 'ready' ? empty : null}
      {gridRows.map((row, rowIndex) => (
        <View key={`row-${rowIndex}`} style={[styles.gridRow, { gap: OB_COLUMN_GAP, marginBottom: theme.space[16] }]}>
          {row.map((entry, colIndex) => (
            <PresidentGridCell
              key={`${entry.termStart}-${entry.name}-${colIndex}`}
              localId={localId}
              entry={entry}
              cellWidth={obCellWidth}
            />
          ))}
          {row.length < OB_COLUMNS
            ? Array.from({ length: OB_COLUMNS - row.length }, (_, i) => (
                <View key={`pad-${i}`} style={{ width: obCellWidth }} />
              ))
            : null}
        </View>
      ))}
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
  gate: { flex: 1, backgroundColor: LOCAL_COLORS.bg, padding: theme.space[12] },
  backLink: { alignSelf: 'center', padding: theme.space[12] },
  backLinkLabel: { color: LOCAL_COLORS.navy, fontSize: 15, fontWeight: '600' },
  listContent: { paddingBottom: theme.space[24], flexGrow: 1 },
  titleBlock: {
    gap: theme.space[8],
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingTop: theme.space[8],
    paddingBottom: theme.space[8],
    backgroundColor: LOCAL_COLORS.bg,
  },
  screenTitle: { color: LOCAL_COLORS.ink, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  tabRow: { flexDirection: 'row', gap: theme.space[8] },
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
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: LOCAL_COLORS.line },
  gridRow: {
    flexDirection: 'row',
    paddingHorizontal: theme.layout.horizontalGutter,
  },
  footer: { paddingVertical: theme.space[16] },
  emptyWrap: {
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingTop: theme.space[12],
  },
});