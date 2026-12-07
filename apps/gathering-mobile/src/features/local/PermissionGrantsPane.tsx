import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api, ApiError, type LocalMemberSearchItem, type LocalPermissionGrantListItem } from '../../api/client';
import { Button, ErrorState, LoadingState, Notice } from '../../design/ui';
import { MEMBER_BOOK_COLORS } from './member-book';
import {
  formatHandoverDateKst,
  formatMemberSearchIdentity,
  GRANTABLE_LOCAL_PERMISSION_KEYS,
  type GrantableLocalPermissionKey,
  isLocalOwnerRole,
  isPermissionGrantRevocable,
  parseEffectiveDateInput,
  permissionGrantStatusLabel,
  permissionKeyLabel,
  resolveLocalHandoverError,
} from './local-handover';

type Props = {
  localId: string;
  membershipRole: string | null;
};

export function PermissionGrantsPane({ localId, membershipRole }: Props) {
  const [loadStatus, setLoadStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loadMessage, setLoadMessage] = useState('');
  const [listForbiddenMessage, setListForbiddenMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState<LocalPermissionGrantListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [showGrant, setShowGrant] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState<LocalMemberSearchItem[]>([]);
  const [memberSearchStatus, setMemberSearchStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [selectedMembershipId, setSelectedMembershipId] = useState<string | null>(null);
  const [permissionKey, setPermissionKey] = useState<GrantableLocalPermissionKey | null>(null);
  const [startsInput, setStartsInput] = useState('');
  const [endsInput, setEndsInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const searchGeneration = useRef(0);
  const loadGeneration = useRef(0);

  const isOwner = isLocalOwnerRole(membershipRole);

  const fetchGrants = useCallback(
    async (options: { cursor?: string; append?: boolean; includeInactive: boolean }) => {
      return api.localListPermissionGrants(localId, {
        includeInactive: options.includeInactive,
        ...(options.cursor ? { cursor: options.cursor } : {}),
        limit: 30,
      });
    },
    [localId],
  );

  const loadGrants = useCallback(
    async (options?: { silent?: boolean }) => {
      const run = ++loadGeneration.current;
      if (!options?.silent) setLoadStatus('loading');
      setLoadMessage('');
      setListForbiddenMessage('');
      try {
        const res = await fetchGrants({ includeInactive });
        if (run !== loadGeneration.current) return;
        setItems(res.items);
        setNextCursor(res.nextCursor);
        setLoadStatus('ready');
      } catch (error) {
        if (run !== loadGeneration.current) return;
        if (!isOwner && error instanceof ApiError && error.status === 403) {
          setItems([]);
          setNextCursor(null);
          setListForbiddenMessage(resolveLocalHandoverError(error, '권한 부여 목록을 볼 수 없습니다.'));
          setLoadStatus('ready');
          return;
        }
        setLoadMessage(resolveLocalHandoverError(error, '권한 부여 목록을 불러오지 못했습니다.'));
        setLoadStatus('error');
      } finally {
        if (run === loadGeneration.current) setRefreshing(false);
      }
    },
    [fetchGrants, includeInactive, isOwner],
  );

  useEffect(() => {
    void loadGrants();
  }, [loadGrants]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore || busy) return;
    const run = loadGeneration.current;
    setLoadingMore(true);
    try {
      const res = await fetchGrants({ cursor: nextCursor, append: true, includeInactive });
      if (run !== loadGeneration.current) return;
      setItems((prev) => [...prev, ...res.items]);
      setNextCursor(res.nextCursor);
    } catch (error) {
      if (run !== loadGeneration.current) return;
      Alert.alert('불러오기 실패', resolveLocalHandoverError(error, '다음 목록을 불러오지 못했습니다.'));
    } finally {
      if (run === loadGeneration.current) setLoadingMore(false);
    }
  }, [busy, fetchGrants, includeInactive, loadingMore, nextCursor]);

  const runMemberSearch = useCallback(async () => {
    const q = memberQuery.trim();
    setSelectedMembershipId(null);
    if (q.length < 1) {
      setMemberResults([]);
      return;
    }
    const run = ++searchGeneration.current;
    setMemberSearchStatus('loading');
    try {
      const res = await api.searchLocalMembers(localId, { q, field: 'name', limit: 15 });
      if (run !== searchGeneration.current) return;
      setMemberResults(res.items);
      setMemberSearchStatus('ready');
    } catch {
      if (run !== searchGeneration.current) return;
      setMemberResults([]);
      setMemberSearchStatus('ready');
    }
  }, [localId, memberQuery]);

  const resetGrantForm = useCallback(() => {
    setShowGrant(false);
    setMemberQuery('');
    setMemberResults([]);
    setSelectedMembershipId(null);
    setPermissionKey(null);
    setStartsInput('');
    setEndsInput('');
    setNoteInput('');
    setFormError('');
    setMemberSearchStatus('idle');
  }, []);

  const submitGrant = useCallback(async () => {
    if (busy || !isOwner) return;
    const membershipId = selectedMembershipId;
    if (!membershipId) {
      setFormError('부여할 회원을 선택하세요. 활성 로컬 멤버십이 있는 회원만 선택할 수 있습니다.');
      return;
    }
    if (!permissionKey) {
      setFormError('부여할 권한을 선택하세요.');
      return;
    }
    const parsedStarts = parseEffectiveDateInput(startsInput);
    if (!parsedStarts.ok) {
      setFormError(parsedStarts.message);
      return;
    }
    const parsedEnds = parseEffectiveDateInput(endsInput);
    if (!parsedEnds.ok) {
      setFormError(parsedEnds.message);
      return;
    }
    const body: {
      membershipId: string;
      permissionKey: string;
      startsAt?: string;
      endsAt?: string;
      note?: string;
    } = { membershipId, permissionKey };
    if (parsedStarts.value) {
      body.startsAt = `${parsedStarts.value}T00:00:00+09:00`;
    }
    if (parsedEnds.value) {
      body.endsAt = `${parsedEnds.value}T00:00:00+09:00`;
    }
    if (noteInput.trim()) {
      body.note = noteInput.trim();
    }
    setBusy(true);
    setFormError('');
    try {
      await api.localCreatePermissionGrant(localId, body);
      resetGrantForm();
      await loadGrants({ silent: true });
    } catch (error) {
      setFormError(resolveLocalHandoverError(error, '권한 부여에 실패했습니다.'));
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    endsInput,
    isOwner,
    loadGrants,
    localId,
    noteInput,
    permissionKey,
    resetGrantForm,
    selectedMembershipId,
    startsInput,
  ]);

  const revokeGrant = useCallback(
    (grantId: string) => {
      if (busy || !isOwner) return;
      Alert.alert('권한 철회', '이 권한 부여를 철회할까요?', [
        { text: '닫기', style: 'cancel' },
        {
          text: '철회',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                await api.localRevokePermissionGrant(localId, grantId);
                await loadGrants({ silent: true });
              } catch (error) {
                Alert.alert('철회 실패', resolveLocalHandoverError(error, '권한을 철회하지 못했습니다.'));
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ]);
    },
    [busy, isOwner, loadGrants, localId],
  );

  if (loadStatus === 'loading' && items.length === 0 && !listForbiddenMessage) {
    return <LoadingState />;
  }

  if (loadStatus === 'error') {
    return <ErrorState message={loadMessage} onRetry={() => void loadGrants()} />;
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadGrants({ silent: true });
          }}
        />
      }
    >
      <View style={styles.filterRow}>
        <Text style={styles.filterLabel}>만료·철회 포함</Text>
        <Switch
          accessibilityLabel="만료·철회 포함"
          value={includeInactive}
          onValueChange={(value) => {
            setIncludeInactive(value);
          }}
        />
      </View>

      {listForbiddenMessage ? <Notice>{listForbiddenMessage}</Notice> : null}

      {isOwner ? (
        <View style={styles.card}>
          {showGrant ? (
            <View style={styles.form}>
              <Text style={styles.formTitle}>권한 부여</Text>
              <TextInput
                accessibilityLabel="회원 이름 검색"
                placeholder="회원 이름 검색"
                value={memberQuery}
                onChangeText={setMemberQuery}
                onSubmitEditing={() => void runMemberSearch()}
                style={styles.input}
                autoCapitalize="none"
              />
              <Button label="검색" variant="secondary" onPress={() => void runMemberSearch()} />
              {memberSearchStatus === 'loading' ? <ActivityIndicator color={MEMBER_BOOK_COLORS.navy} /> : null}
              {memberResults.map((m) => {
                const selectable = m.membershipId != null;
                const selected = selectable && selectedMembershipId === m.membershipId;
                return (
                  <Pressable
                    key={m.id}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !selectable, selected }}
                    disabled={!selectable}
                    onPress={() => {
                      if (m.membershipId) setSelectedMembershipId(m.membershipId);
                    }}
                    style={[
                      styles.memberHit,
                      selected ? styles.memberHitSelected : null,
                      !selectable ? styles.memberHitDisabled : null,
                    ]}
                  >
                    <Text style={styles.memberHitName}>{m.name}</Text>
                    {formatMemberSearchIdentity(m) ? (
                      <Text style={styles.memberHitHint}>{formatMemberSearchIdentity(m)}</Text>
                    ) : null}
                    {!selectable ? (
                      <Text style={styles.memberHitHint}>활성 로컬 멤버십이 없어 선택할 수 없습니다</Text>
                    ) : null}
                  </Pressable>
                );
              })}
              <Text style={styles.fieldLabel}>권한</Text>
              <View style={styles.keyGrid}>
                {GRANTABLE_LOCAL_PERMISSION_KEYS.map((key) => (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: permissionKey === key }}
                    onPress={() => setPermissionKey(key)}
                    style={[styles.keyChip, permissionKey === key ? styles.keyChipSelected : null]}
                  >
                    <Text
                      style={[styles.keyChipLabel, permissionKey === key ? styles.keyChipLabelSelected : null]}
                    >
                      {permissionKeyLabel(key)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                accessibilityLabel="시작일"
                placeholder="시작일 YYYY-MM-DD (선택)"
                value={startsInput}
                onChangeText={setStartsInput}
                style={styles.input}
              />
              <TextInput
                accessibilityLabel="종료일"
                placeholder="종료일 YYYY-MM-DD (선택)"
                value={endsInput}
                onChangeText={setEndsInput}
                style={styles.input}
              />
              <TextInput
                accessibilityLabel="메모"
                placeholder="메모 (선택)"
                value={noteInput}
                onChangeText={setNoteInput}
                style={styles.input}
              />
              {formError ? <Text style={styles.formError}>{formError}</Text> : null}
              <View style={styles.formActions}>
                <Button label="부여" loading={busy} onPress={() => void submitGrant()} />
                <Button label="닫기" variant="secondary" onPress={resetGrantForm} />
              </View>
            </View>
          ) : (
            <Button label="권한 부여" onPress={() => setShowGrant(true)} />
          )}
        </View>
      ) : null}

      {!listForbiddenMessage && items.length === 0 ? (
        <Notice>부여된 권한이 없습니다</Notice>
      ) : (
        items.map((grant) => (
          <View key={grant.id} style={styles.card}>
            <Text style={styles.grantTitle}>{grant.memberName ?? '이름 없음'}</Text>
            <Text style={styles.grantMeta}>권한: {permissionKeyLabel(grant.permissionKey)}</Text>
            <Text style={styles.grantMeta}>상태: {permissionGrantStatusLabel(grant.status)}</Text>
            <Text style={styles.grantMeta}>시작: {formatHandoverDateKst(grant.startsAt)}</Text>
            <Text style={styles.grantMeta}>종료: {formatHandoverDateKst(grant.endsAt)}</Text>
            {grant.note ? <Text style={styles.grantNote}>{grant.note}</Text> : null}
            {isOwner && isPermissionGrantRevocable(grant.status) ? (
              <View style={styles.grantActions}>
                <Button
                  label="철회"
                  variant="secondary"
                  onPress={() => revokeGrant(grant.id)}
                  loading={busy}
                />
              </View>
            ) : null}
          </View>
        ))
      )}

      {nextCursor ? (
        <Button label="더 보기" variant="secondary" loading={loadingMore} onPress={() => void loadMore()} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  content: { padding: 12, gap: 12, paddingBottom: 24 },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  filterLabel: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, fontWeight: '600' },
  card: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
  },
  form: { gap: 8 },
  formTitle: { fontSize: 16, fontWeight: '700', color: MEMBER_BOOK_COLORS.ink },
  fieldLabel: { fontSize: 14, fontWeight: '600', color: MEMBER_BOOK_COLORS.subtle },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#fff',
    color: MEMBER_BOOK_COLORS.ink,
  },
  formError: { color: '#b42318', fontSize: 13 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  memberHit: {
    padding: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    gap: 4,
  },
  memberHitSelected: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: MEMBER_BOOK_COLORS.light },
  memberHitDisabled: { opacity: 0.55 },
  memberHitName: { color: MEMBER_BOOK_COLORS.ink, fontWeight: '600' },
  memberHitHint: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12 },
  keyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  keyChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    backgroundColor: '#fff',
  },
  keyChipSelected: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: MEMBER_BOOK_COLORS.light },
  keyChipLabel: { fontSize: 13, color: MEMBER_BOOK_COLORS.subtle, fontWeight: '600' },
  keyChipLabelSelected: { color: MEMBER_BOOK_COLORS.navy },
  grantTitle: { fontSize: 16, fontWeight: '700', color: MEMBER_BOOK_COLORS.ink },
  grantMeta: { fontSize: 14, color: MEMBER_BOOK_COLORS.subtle },
  grantNote: { fontSize: 13, color: MEMBER_BOOK_COLORS.ink },
  grantActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});