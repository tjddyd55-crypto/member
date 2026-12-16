import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import {
  ApiError,
  api,
  type AdminDuplicateGroup,
  type AdminUnlinkedMembershipItem,
} from '../../api/client';
import { Button, ErrorState, LoadingState, Notice } from '../../design/ui';
import { MEMBER_BOOK_COLORS } from './member-book';
import {
  duplicateGroupReasonLabel,
  formatSuggestionCountBadge,
} from './admin-duplicates';
import { localRoleLabel } from './local-labels';

type Props = { localId: string };

type Tab = 'duplicates' | 'link';

function offlineMessage(error: unknown): string {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) {
    if (error.status === 403) return '관리자 권한이 없습니다.';
    return error.message;
  }
  return error instanceof Error ? error.message : '요청을 처리하지 못했습니다.';
}

function ReasonChips({ reasons }: { reasons: AdminDuplicateGroup['reasons'] }) {
  return (
    <View style={styles.chipRow}>
      {reasons.map((r) => (
        <View key={r} style={styles.chip}>
          <Text style={styles.chipText}>{duplicateGroupReasonLabel(r)}</Text>
        </View>
      ))}
    </View>
  );
}

function DuplicateGroupsList({ groups }: { groups: AdminDuplicateGroup[] }) {
  if (!groups.length) {
    return <Notice>중복 후보 그룹이 없습니다.</Notice>;
  }
  return (
    <View style={styles.listGap}>
      {groups.map((group) => (
        <View key={group.groupId} style={styles.card}>
          <ReasonChips reasons={group.reasons} />
          <View style={styles.profileList}>
            {group.profiles.map((profile) => (
              <Pressable
                key={profile.memberProfileId}
                accessibilityRole="button"
                accessibilityLabel={`${profile.name} 프로필 열기`}
                style={styles.profileRow}
                onPress={() =>
                  router.push({
                    pathname: '/(app)/local/admin/member-edit',
                    params: { memberProfileId: profile.memberProfileId },
                  })
                }
              >
                <View style={styles.profileMain}>
                  <Text style={styles.profileName} numberOfLines={1}>
                    {profile.name}
                  </Text>
                  {profile.memberNumber ? (
                    <Text style={styles.profileMeta} numberOfLines={1}>
                      {profile.memberNumber}
                    </Text>
                  ) : null}
                  {profile.phoneMasked ? (
                    <Text style={styles.profileMeta} numberOfLines={1}>
                      {profile.phoneMasked}
                    </Text>
                  ) : null}
                </View>
                {profile.linked ? (
                  <View style={styles.linkedBadge}>
                    <Text style={styles.linkedBadgeText}>연결됨</Text>
                  </View>
                ) : null}
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function UnlinkedRow({ item }: { item: AdminUnlinkedMembershipItem }) {
  const badge = formatSuggestionCountBadge(item.suggestionCount);
  const title = item.displayName?.trim() || '이름 미등록 계정';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title} 계정 연결`}
      style={styles.unlinkedRow}
      onPress={() =>
        router.push({
          pathname: '/(app)/local/admin/link',
          params: {
            membershipId: item.membershipId,
            displayName: item.displayName ?? '',
          },
        })
      }
    >
      <View style={styles.profileMain}>
        <Text style={styles.profileName} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.profileMeta} numberOfLines={1}>
          {localRoleLabel(item.role)}
          {item.phoneMasked ? ` · ${item.phoneMasked}` : ''}
        </Text>
      </View>
      {badge ? (
        <View style={styles.countBadge}>
          <Text style={styles.countBadgeText}>제안 {badge}</Text>
        </View>
      ) : null}
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

export function AdminDuplicatesPane({ localId }: Props) {
  const [tab, setTab] = useState<Tab>('duplicates');
  const [dupStatus, setDupStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [dupMessage, setDupMessage] = useState('');
  const [groups, setGroups] = useState<AdminDuplicateGroup[]>([]);

  const [linkStatus, setLinkStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [linkMessage, setLinkMessage] = useState('');
  const [unlinked, setUnlinked] = useState<AdminUnlinkedMembershipItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [dupRefreshing, setDupRefreshing] = useState(false);
  const [linkRefreshing, setLinkRefreshing] = useState(false);

  const dupGeneration = useRef(0);
  const linkGeneration = useRef(0);
  const nextCursorRef = useRef<string | null>(null);
  const loadingMoreRef = useRef(false);
  const dupStatusRef = useRef(dupStatus);
  const linkStatusRef = useRef(linkStatus);
  const groupsRef = useRef(groups);
  const unlinkedRef = useRef(unlinked);
  nextCursorRef.current = nextCursor;
  loadingMoreRef.current = loadingMore;
  dupStatusRef.current = dupStatus;
  linkStatusRef.current = linkStatus;
  groupsRef.current = groups;
  unlinkedRef.current = unlinked;

  const loadDuplicates = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent ?? false;
    const run = ++dupGeneration.current;
    if (silent) {
      setDupRefreshing(true);
    } else {
      setDupStatus((s) => (s === 'ready' ? s : 'loading'));
      setDupMessage('');
    }
    try {
      const res = await api.adminListDuplicateCandidates(localId);
      if (run !== dupGeneration.current) return;
      setGroups(res.groups);
      setDupStatus('ready');
    } catch (error) {
      if (run !== dupGeneration.current) return;
      if (!silent) {
        setDupMessage(offlineMessage(error));
        setDupStatus('error');
      }
    } finally {
      if (run === dupGeneration.current) setDupRefreshing(false);
    }
  }, [localId]);

  const loadUnlinked = useCallback(
    async (mode: 'reset' | 'more', opts?: { silent?: boolean }) => {
      const silent = opts?.silent ?? false;
      if (mode === 'more') {
        if (!nextCursorRef.current || loadingMoreRef.current) return;
        setLoadingMore(true);
        try {
          const res = await api.adminListUnlinkedMemberships(localId, {
            limit: 20,
            cursor: nextCursorRef.current ?? undefined,
          });
          setUnlinked((prev) => [...prev, ...res.items]);
          setNextCursor(res.nextCursor);
          setLinkStatus('ready');
        } catch (error) {
          setLinkMessage(offlineMessage(error));
        } finally {
          setLoadingMore(false);
        }
        return;
      }
      const run = ++linkGeneration.current;
      if (silent) {
        setLinkRefreshing(true);
      } else {
        setLinkStatus((s) => (s === 'ready' ? s : 'loading'));
        setLinkMessage('');
      }
      try {
        const res = await api.adminListUnlinkedMemberships(localId, {
          limit: 20,
          cursor: undefined,
        });
        if (run !== linkGeneration.current) return;
        setUnlinked(res.items);
        setNextCursor(res.nextCursor);
        setLinkStatus('ready');
      } catch (error) {
        if (run !== linkGeneration.current) return;
        if (!silent) {
          setLinkMessage(offlineMessage(error));
          setLinkStatus('error');
        }
      } finally {
        if (run === linkGeneration.current) setLinkRefreshing(false);
      }
    },
    [localId],
  );

  useFocusEffect(
    useCallback(() => {
      const silentDup = dupStatusRef.current === 'ready' || groupsRef.current.length > 0;
      const silentLink = linkStatusRef.current === 'ready' || unlinkedRef.current.length > 0;
      void loadDuplicates({ silent: silentDup });
      void loadUnlinked('reset', { silent: silentLink });
      return () => {
        dupGeneration.current += 1;
        linkGeneration.current += 1;
      };
    }, [loadDuplicates, loadUnlinked]),
  );

  return (
    <View style={styles.root}>
      <View style={styles.segmentRow}>
        {(
          [
            { id: 'duplicates' as const, label: '중복 후보' },
            { id: 'link' as const, label: '계정 연결' },
          ] as const
        ).map(({ id, label }) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === id }}
            style={[styles.segment, tab === id ? styles.segmentActive : null]}
            onPress={() => setTab(id)}
          >
            <Text style={[styles.segmentLabel, tab === id ? styles.segmentLabelActive : null]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'duplicates' ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={dupRefreshing}
              onRefresh={() => void loadDuplicates({ silent: true })}
              accessibilityLabel="새로 고침"
            />
          }
        >
          {dupStatus === 'loading' && !groups.length ? <LoadingState /> : null}
          {dupStatus === 'error' ? (
            <ErrorState message={dupMessage} onRetry={() => void loadDuplicates()} />
          ) : null}
          {dupStatus === 'ready' || groups.length ? (
            <>
              <Notice>
                자동 병합은 제공하지 않습니다. 프로필을 열어 정보를 직접 수정하세요.
              </Notice>
              <DuplicateGroupsList groups={groups} />
            </>
          ) : null}
        </ScrollView>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={linkRefreshing}
              onRefresh={() => void loadUnlinked('reset', { silent: true })}
              accessibilityLabel="새로 고침"
            />
          }
        >
          {linkStatus === 'loading' && !unlinked.length ? <LoadingState /> : null}
          {linkStatus === 'error' && !unlinked.length ? (
            <ErrorState message={linkMessage} onRetry={() => void loadUnlinked('reset')} />
          ) : null}
          {linkStatus === 'ready' || unlinked.length ? (
            <>
              {linkMessage ? <Notice>{linkMessage}</Notice> : null}
              {!unlinked.length ? <Notice>연결되지 않은 로컬 멤버십이 없습니다.</Notice> : null}
              <View style={styles.listGap}>
                {unlinked.map((item) => (
                  <UnlinkedRow key={item.membershipId} item={item} />
                ))}
              </View>
              {nextCursor ? (
                <View style={styles.moreRow}>
                  {loadingMore ? (
                    <ActivityIndicator color={MEMBER_BOOK_COLORS.navy} />
                  ) : (
                    <Button
                      label="더 보기"
                      variant="secondary"
                      onPress={() => void loadUnlinked('more')}
                    />
                  )}
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  segmentRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segmentActive: { backgroundColor: MEMBER_BOOK_COLORS.navy, borderColor: MEMBER_BOOK_COLORS.navy },
  segmentLabel: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, fontWeight: '600' },
  segmentLabelActive: { color: '#ffffff' },
  scroll: { flex: 1 },
  content: { padding: 12, gap: 10, paddingBottom: 24 },
  listGap: { gap: 10 },
  card: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: 12,
    gap: 10,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    backgroundColor: '#eef2f7',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  chipText: { color: MEMBER_BOOK_COLORS.ink, fontSize: 12, fontWeight: '600' },
  profileList: { gap: 6 },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: MEMBER_BOOK_COLORS.line,
  },
  unlinkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: 12,
    minHeight: 56,
  },
  profileMain: { flex: 1, minWidth: 0, gap: 2 },
  profileName: { color: MEMBER_BOOK_COLORS.ink, fontSize: 16, fontWeight: '700' },
  profileMeta: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13 },
  linkedBadge: {
    backgroundColor: '#e8f5ee',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  linkedBadgeText: { color: '#1b6b3a', fontSize: 11, fontWeight: '700' },
  countBadge: {
    backgroundColor: '#eef2f7',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  countBadgeText: { color: MEMBER_BOOK_COLORS.navy, fontSize: 11, fontWeight: '700' },
  chevron: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 22, fontWeight: '300' },
  moreRow: { alignItems: 'center', paddingVertical: 8 },
});