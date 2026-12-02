import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import {
  ApiError,
  api,
  type AdminProfileLinkCandidateItem,
  type AdminProfileLinkHistoryItem,
  type AdminProfileLinkSuggestionItem,
} from '../../api/client';
import { Button, ErrorState, LoadingState, Notice } from '../../design/ui';
import { MEMBER_BOOK_COLORS } from './member-book';
import {
  PROFILE_LINK_NOTE_MAX,
  buildProfileLinkBody,
  canSubmitProfileLink,
  normalizeProfileLinkSearchQuery,
  profileLinkConfirmMessage,
  profileLinkConfidenceLabel,
  profileLinkErrorMessage,
  profileLinkHistoryActionLabel,
  profileLinkMatchReasonLabel,
} from './admin-duplicates';

type Props = {
  localId: string;
  membershipId: string;
  accountDisplayName: string;
};

function offlineMessage(error: unknown): string {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) {
    return profileLinkErrorMessage(error.code, error.message);
  }
  return error instanceof Error ? error.message : '요청을 처리하지 못했습니다.';
}

function CandidateCard({
  item,
  selected,
  onSelect,
}: {
  item: Pick<
    AdminProfileLinkSuggestionItem | AdminProfileLinkCandidateItem,
    'memberProfileId' | 'name' | 'memberNumber' | 'phoneMasked'
  > & { reasons?: AdminProfileLinkSuggestionItem['reasons']; confidence?: AdminProfileLinkSuggestionItem['confidence'] };
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={[styles.candidateRow, selected ? styles.candidateRowSelected : null]}
      onPress={() => onSelect(item.memberProfileId)}
    >
      <View style={styles.candidateMain}>
        <Text style={styles.candidateName} numberOfLines={1}>
          {item.name}
        </Text>
        {item.memberNumber ? (
          <Text style={styles.candidateMeta} numberOfLines={1}>
            {item.memberNumber}
          </Text>
        ) : null}
        {item.phoneMasked ? (
          <Text style={styles.candidateMeta} numberOfLines={1}>
            {item.phoneMasked}
          </Text>
        ) : null}
        {'reasons' in item && item.reasons?.length ? (
          <View style={styles.chipRow}>
            {item.reasons.map((r) => (
              <View key={r} style={styles.chip}>
                <Text style={styles.chipText}>{profileLinkMatchReasonLabel(r)}</Text>
              </View>
            ))}
            {item.confidence ? (
              <View style={[styles.chip, styles.confidenceChip]}>
                <Text style={styles.chipText}>{profileLinkConfidenceLabel(item.confidence)}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      <View style={[styles.radio, selected ? styles.radioOn : null]} />
    </Pressable>
  );
}

function HistoryBlock({ items }: { items: AdminProfileLinkHistoryItem[] }) {
  if (!items.length) return null;
  return (
    <View style={styles.historyCard}>
      <Text style={styles.sectionTitle}>연결 이력</Text>
      {items.map((entry, index) => (
        <View key={`${entry.createdAt}-${index}`} style={styles.historyRow}>
          <Text style={styles.historyMeta}>
            {profileLinkHistoryActionLabel(entry.action)} ·{' '}
            {new Date(entry.createdAt).toLocaleString('ko-KR')}
          </Text>
          {entry.actedByDisplayName ? (
            <Text style={styles.historyMeta}>처리: {entry.actedByDisplayName}</Text>
          ) : null}
          <Text style={styles.historyNote} numberOfLines={3}>
            {entry.verificationNote}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function AdminProfileLinkPane({ localId, membershipId, accountDisplayName }: Props) {
  const [loadStatus, setLoadStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadMessage, setLoadMessage] = useState('');
  const [inlineMessage, setInlineMessage] = useState('');
  const [suggestions, setSuggestions] = useState<AdminProfileLinkSuggestionItem[]>([]);
  const [searchResults, setSearchResults] = useState<AdminProfileLinkCandidateItem[]>([]);
  const [history, setHistory] = useState<AdminProfileLinkHistoryItem[]>([]);
  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [identityVerified, setIdentityVerified] = useState(false);
  const [verificationNote, setVerificationNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchGeneration = useRef(0);

  // 검색어를 바꿔도 이미 고른 후보 이름을 확인창에 쓸 수 있도록 이름을 누적 보관한다.
  const profileNameCache = useRef(new Map<string, string>());
  const selectedProfileName = useMemo(() => {
    for (const item of suggestions) profileNameCache.current.set(item.memberProfileId, item.name);
    for (const item of searchResults) profileNameCache.current.set(item.memberProfileId, item.name);
    return profileNameCache.current.get(selectedId) ?? '';
  }, [searchResults, selectedId, suggestions]);

  const load = useCallback(async () => {
    setLoadStatus('loading');
    setLoadMessage('');
    setInlineMessage('');
    try {
      const [sugg, hist] = await Promise.all([
        api.adminListProfileLinkSuggestions(localId, membershipId),
        api.adminListProfileLinkHistory(localId, membershipId),
      ]);
      setSuggestions(sugg.items);
      setHistory(hist.items);
      setLoadStatus('ready');
    } catch (error) {
      setLoadMessage(offlineMessage(error));
      setLoadStatus('error');
    }
  }, [localId, membershipId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const q = normalizeProfileLinkSearchQuery(searchText);
    if (!q) {
      searchGeneration.current += 1;
      setSearchResults([]);
      setSearching(false);
      setInlineMessage('');
      return;
    }
    setSearching(true);
    const queryRun = ++searchGeneration.current;
    searchTimer.current = setTimeout(() => {
      void (async () => {
        if (queryRun !== searchGeneration.current) return;
        try {
          const res = await api.adminListProfileLinkCandidates(localId, q);
          if (queryRun !== searchGeneration.current) return;
          setSearchResults(res.items);
          setInlineMessage('');
        } catch (error) {
          if (queryRun !== searchGeneration.current) return;
          setSearchResults([]);
          setInlineMessage(offlineMessage(error));
        } finally {
          if (queryRun === searchGeneration.current) setSearching(false);
        }
      })();
    }, 300);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
      searchGeneration.current += 1;
    };
  }, [localId, searchText]);

  const formInput = useMemo(
    () => ({
      memberProfileId: selectedId,
      identityVerified,
      verificationNote,
    }),
    [identityVerified, selectedId, verificationNote],
  );

  const submitEnabled = canSubmitProfileLink(formInput) && !submitting;

  const runConfirmedLink = useCallback(async () => {
    const body = buildProfileLinkBody(formInput);
    if (!body) return;
    setSubmitting(true);
    setInlineMessage('');
    try {
      await api.adminPostMemberProfileLink(localId, membershipId, body);
      Alert.alert('연결 완료', '회원 프로필이 연결되었습니다.', [
        {
          text: '확인',
          onPress: () => {
            if (router.canGoBack()) router.back();
            else router.replace('/(app)/local/admin/duplicates');
          },
        },
      ]);
    } catch (error) {
      setInlineMessage(offlineMessage(error));
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
        void load();
      }
    } finally {
      setSubmitting(false);
    }
  }, [formInput, localId, load, membershipId]);

  const onSubmitPress = useCallback(() => {
    if (!submitEnabled || !selectedProfileName) return;
    const message = profileLinkConfirmMessage(accountDisplayName, selectedProfileName);
    Alert.alert('프로필 연결 확인', message, [
      { text: '취소', style: 'cancel' },
      { text: '연결', style: 'default', onPress: () => void runConfirmedLink() },
    ]);
  }, [accountDisplayName, runConfirmedLink, selectedProfileName, submitEnabled]);

  if (loadStatus === 'loading') {
    return <LoadingState />;
  }

  if (loadStatus === 'error') {
    return <ErrorState message={loadMessage} onRetry={() => void load()} />;
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Notice>
        제안은 참고용입니다. 후보를 직접 선택하고 본인 확인 후에만 연결할 수 있습니다.
      </Notice>
      {inlineMessage ? <Notice>{inlineMessage}</Notice> : null}

      <Text style={styles.sectionTitle}>연결 제안</Text>
      {!suggestions.length ? <Text style={styles.emptyHint}>자동 제안이 없습니다. 아래에서 검색하세요.</Text> : null}
      <View style={styles.listGap}>
        {suggestions.map((item) => (
          <CandidateCard
            key={item.memberProfileId}
            item={item}
            selected={selectedId === item.memberProfileId}
            onSelect={setSelectedId}
          />
        ))}
      </View>

      <Text style={styles.sectionTitle}>이름·회원번호 검색</Text>
      <TextInput
        accessibilityLabel="프로필 검색"
        style={styles.searchInput}
        placeholder="1~50자"
        placeholderTextColor={MEMBER_BOOK_COLORS.subtle}
        value={searchText}
        onChangeText={setSearchText}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {searching ? <Text style={styles.emptyHint}>검색 중…</Text> : null}
      <View style={styles.listGap}>
        {searchResults.map((item) => (
          <CandidateCard
            key={`search-${item.memberProfileId}`}
            item={item}
            selected={selectedId === item.memberProfileId}
            onSelect={setSelectedId}
          />
        ))}
      </View>

      <View style={styles.formCard}>
        <Text style={styles.sectionTitle}>본인 확인</Text>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: identityVerified }}
          style={styles.checkRow}
          onPress={() => setIdentityVerified((v) => !v)}
        >
          <View style={[styles.checkbox, identityVerified ? styles.checkboxOn : null]} />
          <Text style={styles.checkLabel}>본인 확인을 마쳤습니다</Text>
        </Pressable>
        <Text style={styles.fieldLabel}>본인 확인 방법·메모 (필수)</Text>
        <TextInput
          accessibilityLabel="본인 확인 메모"
          style={[styles.searchInput, styles.noteInput]}
          multiline
          maxLength={PROFILE_LINK_NOTE_MAX}
          placeholder="예: 대면 확인, 서류 확인 등"
          placeholderTextColor={MEMBER_BOOK_COLORS.subtle}
          value={verificationNote}
          onChangeText={setVerificationNote}
        />
        <Button
          label={submitting ? '연결 중…' : '프로필 연결'}
          disabled={!submitEnabled}
          onPress={onSubmitPress}
        />
      </View>

      <HistoryBlock items={history} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  content: { padding: 12, gap: 12, paddingBottom: 32 },
  sectionTitle: { color: MEMBER_BOOK_COLORS.ink, fontSize: 15, fontWeight: '700' },
  emptyHint: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13 },
  listGap: { gap: 8 },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: 12,
  },
  candidateRowSelected: { borderColor: MEMBER_BOOK_COLORS.navy, borderWidth: 1.5 },
  candidateMain: { flex: 1, minWidth: 0, gap: 4 },
  candidateName: { color: MEMBER_BOOK_COLORS.ink, fontSize: 16, fontWeight: '700' },
  candidateMeta: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  chip: {
    backgroundColor: '#eef2f7',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  confidenceChip: { backgroundColor: '#e8eef8' },
  chipText: { color: MEMBER_BOOK_COLORS.ink, fontSize: 11, fontWeight: '600' },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: MEMBER_BOOK_COLORS.line,
    marginTop: 4,
  },
  radioOn: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: MEMBER_BOOK_COLORS.navy },
  searchInput: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: MEMBER_BOOK_COLORS.ink,
    fontSize: 15,
  },
  noteInput: { minHeight: 88, textAlignVertical: 'top' },
  formCard: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: 12,
    gap: 10,
  },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: MEMBER_BOOK_COLORS.line,
  },
  checkboxOn: { backgroundColor: MEMBER_BOOK_COLORS.navy, borderColor: MEMBER_BOOK_COLORS.navy },
  checkLabel: { color: MEMBER_BOOK_COLORS.ink, fontSize: 15, fontWeight: '600', flex: 1 },
  fieldLabel: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13 },
  historyCard: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: 12,
    gap: 8,
  },
  historyRow: { gap: 4, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: MEMBER_BOOK_COLORS.line },
  historyMeta: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12 },
  historyNote: { color: MEMBER_BOOK_COLORS.ink, fontSize: 13 },
});