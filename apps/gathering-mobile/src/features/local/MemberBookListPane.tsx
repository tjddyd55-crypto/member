import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ApiError, api, type LocalMemberSearchClass, type LocalMemberSearchField, type LocalMemberSearchItem } from '../../api/client';
import { EmptyState, ErrorState, LoadingState } from '../../design/ui';
import { theme } from '../../theme';
import { MemberPhoto } from './MemberPhoto';
import {
  MEMBER_BOOK_CLASS_CHIPS,
  MEMBER_BOOK_COLORS,
  MEMBER_BOOK_LIST_PHOTO,
  MEMBER_BOOK_SEARCH_FIELDS,
  buildMemberBookListAccessibilityLabel,
  buildMemberBookRowLines,
  buildMemberSearchParams,
  shouldBlockMemberBookListPagination,
  type MemberBookListStatus,
} from './member-book';
import { resolveLocalScreenView } from './state';

const PAGE_SIZE = 20;
const DEBOUNCE_MS = 300;

function offlineMessage(error: unknown) {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '회원 목록을 불러오지 못했습니다.';
}

function MemberRow({
  localId,
  item,
  onPress,
}: {
  localId: string;
  item: LocalMemberSearchItem;
  onPress: () => void;
}) {
  const lines = buildMemberBookRowLines(item);
  const accessibilityLabel = buildMemberBookListAccessibilityLabel(item, lines);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={styles.row}
    >
      <MemberPhoto
        localId={localId}
        memberProfileId={item.id}
        width={MEMBER_BOOK_LIST_PHOTO.width}
        height={MEMBER_BOOK_LIST_PHOTO.height}
        style={styles.rowPhoto}
      />
      <View style={styles.rowBody}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.rowName}>
          {lines.name}
        </Text>
        {lines.classLine ? (
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.rowClass}>
            {lines.classLine}
          </Text>
        ) : null}
        {lines.companyLine ? (
          <Text numberOfLines={2} ellipsizeMode="tail" style={styles.rowCompany}>
            {lines.companyLine}
          </Text>
        ) : null}
        {lines.metaLine ? (
          <Text numberOfLines={2} ellipsizeMode="tail" style={styles.rowMeta}>
            {lines.metaLine}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function MemberBookListPane() {
  const params = useLocalSearchParams<{ class?: string }>();
  const initialClass = useMemo((): LocalMemberSearchClass => {
    const raw = params.class;
    if (raw === 'YB' || raw === 'OB') return raw;
    return 'all';
  }, [params.class]);

  const [localId, setLocalId] = useState<string | null>(null);
  const [gateMessage, setGateMessage] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [field, setField] = useState<LocalMemberSearchField>('all');
  const [memberClass, setMemberClass] = useState<LocalMemberSearchClass>(initialClass);

  const [items, setItems] = useState<LocalMemberSearchItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<MemberBookListStatus>('loading');
  const [message, setMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<{ message: string; mode: 'reset' | 'more' | 'refresh' } | null>(null);

  const [gateStatus, setGateStatus] = useState<'loading' | 'ready' | 'blocked'>('loading');
  const fetchEpoch = useRef(0);
  const nextCursorRef = useRef<string | null>(null);
  const statusRef = useRef<MemberBookListStatus>(status);
  const itemsRef = useRef<LocalMemberSearchItem[]>([]);
  itemsRef.current = items;
  nextCursorRef.current = nextCursor;
  statusRef.current = status;

  useEffect(() => {
    const handle = setTimeout(() => setDebouncedQ(searchText), DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [searchText]);

  const loadLocal = useCallback(async () => {
    setGateStatus('loading');
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      if (view.phase !== 'D') {
        setGateMessage('승인된 로컬 회원만 회원수첩을 볼 수 있습니다.');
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

  const fetchPage = useCallback(
    async (
      mode: 'reset' | 'more',
      options?: { cursor?: string | null; fromRefresh?: boolean; filterChange?: boolean },
    ) => {
      if (!localId) return;
      const fromRefresh = options?.fromRefresh === true;
      const filterChange = options?.filterChange === true;
      const epoch = mode === 'reset' ? ++fetchEpoch.current : fetchEpoch.current;
      if (mode === 'reset') {
        setNextCursor(null);
        nextCursorRef.current = null;
        if (!fromRefresh) {
          setListError(null);
        }
        if (!refreshing && itemsRef.current.length === 0) setMessage('');
      } else {
        if (statusRef.current === 'resetting' || statusRef.current === 'loading') return;
        setLoadingMore(true);
      }
      try {
        const response = await api.searchLocalMembers(
          localId,
          buildMemberSearchParams({
            q: debouncedQ,
            field,
            memberClass,
            cursor: mode === 'more' ? options?.cursor ?? undefined : undefined,
            limit: PAGE_SIZE,
          }),
        );
        if (epoch !== fetchEpoch.current) return;
        if (mode === 'reset') {
          setItems(response.items);
          setListError(null);
        } else {
          setItems((current) => {
            const seen = new Set(current.map((row) => row.id));
            const merged = [...current];
            for (const row of response.items) {
              if (!seen.has(row.id)) merged.push(row);
            }
            return merged;
          });
          setListError(null);
        }
        setNextCursor(response.nextCursor);
        setStatus('ready');
      } catch (error) {
        if (epoch !== fetchEpoch.current) return;
        const text = offlineMessage(error);
        setMessage(text);
        if (mode === 'reset') {
          if (filterChange) {
            setItems([]);
            setStatus('error');
          } else if (fromRefresh && itemsRef.current.length > 0) {
            setStatus('ready');
            setListError({ message: text, mode: 'refresh' });
          } else if (itemsRef.current.length === 0) {
            setStatus('error');
          } else {
            setStatus('ready');
            setListError({ message: text, mode: 'reset' });
          }
        } else {
          setStatus('ready');
          setListError({ message: text, mode: 'more' });
        }
      } finally {
        if (mode === 'more') {
          setLoadingMore(false);
        } else if (epoch === fetchEpoch.current) {
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [debouncedQ, field, localId, memberClass, refreshing],
  );

  useEffect(() => {
    if (!localId || gateStatus !== 'ready') return;
    const hadItems = itemsRef.current.length > 0;
    setNextCursor(null);
    nextCursorRef.current = null;
    setListError(null);
    setMessage('');
    if (hadItems) {
      setItems([]);
      setStatus('resetting');
    } else {
      setStatus('loading');
    }
    void fetchPage('reset', { filterChange: true });
  }, [debouncedQ, field, gateStatus, localId, memberClass, fetchPage]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchPage('reset', { fromRefresh: true });
  }, [fetchPage]);

  const onEndReached = useCallback(() => {
    if (shouldBlockMemberBookListPagination(status, loadingMore, nextCursor)) return;
    void fetchPage('more', { cursor: nextCursor });
  }, [fetchPage, loadingMore, nextCursor, status]);

  const retryListError = useCallback(() => {
    if (!listError) return;
    setListError(null);
    setMessage('');
    if (listError.mode === 'more' && nextCursorRef.current) {
      void fetchPage('more', { cursor: nextCursorRef.current });
      return;
    }
    void fetchPage('reset', { fromRefresh: listError.mode === 'refresh' });
  }, [fetchPage, listError]);

  const header = (
    <View style={styles.tools}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="연도별 명부"
        onPress={() => router.push('/(app)/local/members/roster')}
        style={styles.rosterLink}
      >
        <Text style={styles.rosterLinkLabel}>연도별 명부</Text>
      </Pressable>
      <TextInput
        value={searchText}
        onChangeText={setSearchText}
        placeholder="이름 / 회사명 / JC 직책"
        placeholderTextColor={MEMBER_BOOK_COLORS.subtle}
        style={styles.searchInput}
        accessibilityLabel="회원 검색"
        autoCorrect={false}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {MEMBER_BOOK_SEARCH_FIELDS.map((option) => (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected: field === option.id }}
            onPress={() => setField(option.id)}
            style={[styles.chip, field === option.id && styles.chipOn]}
          >
            <Text style={[styles.chipLabel, field === option.id && styles.chipLabelOn]}>{option.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.classChips}>
        {MEMBER_BOOK_CLASS_CHIPS.map((chip) => (
          <Pressable
            key={chip.id}
            accessibilityRole="button"
            accessibilityState={{ selected: memberClass === chip.id }}
            onPress={() => setMemberClass(chip.id)}
            style={[styles.classChip, memberClass === chip.id && styles.classChipOn]}
          >
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[styles.classChipLabel, memberClass === chip.id && styles.classChipLabelOn]}
            >
              {chip.label}
            </Text>
          </Pressable>
        ))}
      </View>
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

  if ((status === 'loading' || status === 'resetting') && items.length === 0) {
    return (
      <View style={styles.screen}>
        {header}
        <LoadingState />
      </View>
    );
  }

  if (status === 'error' && items.length === 0) {
    return (
      <View style={styles.screen}>
        {header}
        <ErrorState message={message} onRetry={() => void fetchPage('reset')} />
      </View>
    );
  }

  const listHeader = (
    <View>
      {header}
      {listError && items.length > 0 ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{listError.message}</Text>
          <Pressable accessibilityRole="button" onPress={retryListError} style={styles.errorBannerAction}>
            <Text style={styles.errorBannerActionLabel}>다시 시도</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  return (
    <FlatList
      style={styles.screen}
      data={items}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={
        <EmptyState
          title={debouncedQ.trim() ? '검색 결과가 없습니다' : '표시할 회원이 없습니다'}
          description={debouncedQ.trim() ? '검색어나 필터를 바꿔 보세요.' : '필터 조건을 확인하세요.'}
        />
      }
      ListFooterComponent={
        loadingMore ? (
          <View style={styles.footer}>
            <ActivityIndicator color={MEMBER_BOOK_COLORS.navy} />
          </View>
        ) : null
      }
      renderItem={({ item }) => (
        <MemberRow
          localId={localId}
          item={item}
          onPress={() => router.push(`/(app)/local/members/${item.id}`)}
        />
      )}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} accessibilityLabel="새로 고침" />
      }
      onEndReached={onEndReached}
      onEndReachedThreshold={0.35}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.listContent}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  gate: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg, padding: theme.space[12] },
  backLink: { alignSelf: 'center', padding: theme.space[12] },
  backLinkLabel: { color: MEMBER_BOOK_COLORS.navy, fontSize: 15, fontWeight: '600' },
  listContent: { paddingBottom: theme.space[24], flexGrow: 1 },
  tools: {
    gap: theme.space[8],
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingTop: theme.space[8],
    paddingBottom: theme.space[8],
    backgroundColor: MEMBER_BOOK_COLORS.bg,
  },
  rosterLink: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: theme.space[4] },
  rosterLinkLabel: { color: MEMBER_BOOK_COLORS.navy, fontSize: 14, fontWeight: '700' },
  searchInput: {
    minHeight: theme.layout.inputMinHeight,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    borderRadius: theme.radius[12],
    paddingHorizontal: theme.space[12],
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    color: MEMBER_BOOK_COLORS.ink,
    fontSize: 15,
  },
  chipRow: { gap: theme.space[8], paddingVertical: theme.space[4] },
  chip: {
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    paddingHorizontal: theme.space[12],
    paddingVertical: theme.space[8],
  },
  chipOn: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: MEMBER_BOOK_COLORS.light },
  chipLabel: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13 },
  chipLabelOn: { color: MEMBER_BOOK_COLORS.navy, fontWeight: '700' },
  classChips: { flexDirection: 'row', gap: theme.space[8] },
  classChip: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    paddingVertical: theme.space[12],
    alignItems: 'center',
    justifyContent: 'center',
  },
  classChipOn: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: MEMBER_BOOK_COLORS.navy },
  classChipLabel: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 14 },
  classChipLabelOn: { color: MEMBER_BOOK_COLORS.paper, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    gap: theme.space[12],
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingVertical: theme.space[12],
    backgroundColor: MEMBER_BOOK_COLORS.paper,
  },
  rowPhoto: { borderRadius: 4 },
  rowBody: { flex: 1, minWidth: 0, gap: theme.space[4], justifyContent: 'center' },
  rowName: { color: MEMBER_BOOK_COLORS.ink, fontSize: 16, fontWeight: '700' },
  rowClass: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13 },
  rowCompany: { color: MEMBER_BOOK_COLORS.ink, fontSize: 13 },
  rowMeta: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 11, lineHeight: 15 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: MEMBER_BOOK_COLORS.line, marginLeft: theme.layout.horizontalGutter + MEMBER_BOOK_LIST_PHOTO.width + theme.space[12] },
  footer: { paddingVertical: theme.space[16] },
  errorBanner: {
    marginHorizontal: theme.layout.horizontalGutter,
    marginBottom: theme.space[8],
    padding: theme.space[12],
    borderRadius: theme.radius[12],
    backgroundColor: MEMBER_BOOK_COLORS.light,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    gap: theme.space[8],
  },
  errorBannerText: { color: MEMBER_BOOK_COLORS.ink, fontSize: 13 },
  errorBannerAction: { alignSelf: 'flex-start' },
  errorBannerActionLabel: { color: MEMBER_BOOK_COLORS.navy, fontSize: 14, fontWeight: '700' },
});