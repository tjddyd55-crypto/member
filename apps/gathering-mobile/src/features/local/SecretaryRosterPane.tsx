import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  api,
  ApiError,
  type LocalMemberSearchItem,
  type LocalRosterConfirmationListItem,
  type LocalSecretaryListItem,
} from '../../api/client';
import { Button, ErrorState, LoadingState, Notice } from '../../design/ui';
import { MEMBER_BOOK_COLORS } from './member-book';
import {
  canSecretaryConfirmRoster,
  defaultSecretaryYear,
  formatHandoverDateKst,
  formatMemberSearchIdentity,
  GRANTABLE_LOCAL_PERMISSION_KEYS,
  type GrantableLocalPermissionKey,
  handoverOrganizationLabel,
  isLocalOwnerRole,
  permissionKeyLabel,
  resolveLocalHandoverError,
  rosterConfirmationStatusLabel,
  rosterConfirmRequiresLabel,
  stepSecretaryYear,
} from './local-handover';

type Props = {
  localId: string;
  membershipRole: string | null;
};

type OrganizationTab = 'ACTIVE' | 'OB';

const ORG_TABS: { id: OrganizationTab; label: string }[] = [
  { id: 'ACTIVE', label: '현역' },
  { id: 'OB', label: '특우' },
];

const DEFAULT_SECRETARY_PERMISSION_KEYS: GrantableLocalPermissionKey[] = ['members.manage', 'positions.manage'];

export function SecretaryRosterPane({ localId, membershipRole }: Props) {
  const [organization, setOrganization] = useState<OrganizationTab>('ACTIVE');
  const [year, setYear] = useState(() => defaultSecretaryYear());
  const [myProfileId, setMyProfileId] = useState<string | null>(null);

  const [loadStatus, setLoadStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loadMessage, setLoadMessage] = useState('');
  const [listForbiddenMessage, setListForbiddenMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [rosterConfirmRequires, setRosterConfirmRequires] = useState<'PRESIDENT' | 'SECRETARY_GENERAL'>('PRESIDENT');
  const [secretaries, setSecretaries] = useState<LocalSecretaryListItem[]>([]);
  const [confirmations, setConfirmations] = useState<LocalRosterConfirmationListItem[]>([]);

  const [showAppoint, setShowAppoint] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState<LocalMemberSearchItem[]>([]);
  const [memberSearchStatus, setMemberSearchStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [selectedMemberProfileId, setSelectedMemberProfileId] = useState<string | null>(null);
  const [selectedPermissionKeys, setSelectedPermissionKeys] = useState<GrantableLocalPermissionKey[]>(
    () => [...DEFAULT_SECRETARY_PERMISSION_KEYS],
  );
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmNote, setConfirmNote] = useState('');

  const searchGeneration = useRef(0);
  const loadGeneration = useRef(0);
  const profileGeneration = useRef(0);
  const scopeRef = useRef({ organization, year });
  const loadRosterDataRef = useRef<(options?: { silent?: boolean }) => Promise<void>>(async () => {});

  const isOwner = isLocalOwnerRole(membershipRole);

  const loadMyProfile = useCallback(async () => {
    const run = ++profileGeneration.current;
    try {
      const mine = await api.getLocalMyProfile(localId);
      if (run !== profileGeneration.current) return;
      setMyProfileId(mine.profile.id);
    } catch {
      if (run !== profileGeneration.current) return;
      setMyProfileId(null);
    }
  }, [localId]);

  const loadRosterData = useCallback(
    async (options?: { silent?: boolean }) => {
      const run = ++loadGeneration.current;
      if (!options?.silent) setLoadStatus('loading');
      setLoadMessage('');
      setListForbiddenMessage('');

      const query = { organization, year };
      try {
        const [settingsOutcome, secretariesOutcome, confirmationsOutcome] = await Promise.allSettled([
          api.localGetLocalSettings(localId),
          api.localListSecretaries(localId, query),
          api.localListRosterConfirmations(localId, query),
        ]);

        if (run !== loadGeneration.current) return;

        const is403 = (outcome: PromiseSettledResult<unknown>) =>
          outcome.status === 'rejected' &&
          outcome.reason instanceof ApiError &&
          outcome.reason.status === 403;

        const forbidden = is403(secretariesOutcome) || is403(settingsOutcome) || is403(confirmationsOutcome);

        if (forbidden) {
          const err =
            secretariesOutcome.status === 'rejected'
              ? secretariesOutcome.reason
              : settingsOutcome.status === 'rejected'
                ? settingsOutcome.reason
                : confirmationsOutcome.status === 'rejected'
                  ? confirmationsOutcome.reason
                  : new Error('이 화면을 볼 수 있는 권한이 없습니다.');
          setSecretaries([]);
          setConfirmations([]);
          setListForbiddenMessage(resolveLocalHandoverError(err, '이 화면을 볼 수 있는 권한이 없습니다.'));
          setLoadStatus('ready');
          return;
        }

        if (settingsOutcome.status === 'rejected') {
          setLoadMessage(resolveLocalHandoverError(settingsOutcome.reason, '로컬 설정을 불러오지 못했습니다.'));
          setLoadStatus('error');
          return;
        }
        if (secretariesOutcome.status === 'rejected') {
          setLoadMessage(resolveLocalHandoverError(secretariesOutcome.reason, '사무국장 목록을 불러오지 못했습니다.'));
          setLoadStatus('error');
          return;
        }
        if (confirmationsOutcome.status === 'rejected') {
          setLoadMessage(resolveLocalHandoverError(confirmationsOutcome.reason, '명부 확정 목록을 불러오지 못했습니다.'));
          setLoadStatus('error');
          return;
        }

        setRosterConfirmRequires(settingsOutcome.value.rosterConfirmRequires);
        setSecretaries(secretariesOutcome.value.items);
        setConfirmations(confirmationsOutcome.value.items);
        setLoadStatus('ready');
      } catch (error) {
        if (run !== loadGeneration.current) return;
        setLoadMessage(resolveLocalHandoverError(error, '데이터를 불러오지 못했습니다.'));
        setLoadStatus('error');
      } finally {
        if (run === loadGeneration.current) setRefreshing(false);
      }
    },
    [localId, organization, year],
  );

  useEffect(() => {
    scopeRef.current = { organization, year };
  }, [organization, year]);

  useEffect(() => {
    loadRosterDataRef.current = loadRosterData;
  }, [loadRosterData]);

  const refreshIfSameScope = useCallback(async (scope: { organization: OrganizationTab; year: number }) => {
    if (scopeRef.current.organization !== scope.organization || scopeRef.current.year !== scope.year) {
      return;
    }
    await loadRosterDataRef.current({ silent: true });
  }, []);

  useEffect(() => {
    void loadMyProfile();
  }, [loadMyProfile]);

  useEffect(() => {
    void loadRosterData();
  }, [loadRosterData]);

  const runMemberSearch = useCallback(async () => {
    const q = memberQuery.trim();
    setSelectedMemberProfileId(null);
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

  const resetAppointForm = useCallback(() => {
    setShowAppoint(false);
    setMemberQuery('');
    setMemberResults([]);
    setSelectedMemberProfileId(null);
    setSelectedPermissionKeys([...DEFAULT_SECRETARY_PERMISSION_KEYS]);
    setFormError('');
    setMemberSearchStatus('idle');
  }, []);

  const togglePermissionKey = useCallback((key: GrantableLocalPermissionKey) => {
    setSelectedPermissionKeys((prev) => {
      if (prev.includes(key)) {
        const next = prev.filter((k) => k !== key);
        return next.length > 0 ? next : prev;
      }
      return [...prev, key];
    });
  }, []);

  const submitAppoint = useCallback(async () => {
    if (busy || !isOwner) return;
    const memberProfileId = selectedMemberProfileId;
    if (!memberProfileId) {
      setFormError('지정할 회원을 선택하세요.');
      return;
    }
    if (selectedPermissionKeys.length < 1) {
      setFormError('부여할 권한을 하나 이상 선택하세요.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const scope = { organization, year };
      await api.localAppointSecretary(localId, {
        organization,
        year,
        memberProfileId,
        permissionKeys: selectedPermissionKeys,
      });
      resetAppointForm();
      await refreshIfSameScope(scope);
    } catch (error) {
      setFormError(resolveLocalHandoverError(error, '사무국장 지정에 실패했습니다.'));
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    isOwner,
    localId,
    organization,
    refreshIfSameScope,
    resetAppointForm,
    selectedMemberProfileId,
    selectedPermissionKeys,
    year,
  ]);

  const patchConfirmRequires = useCallback(
    async (value: 'PRESIDENT' | 'SECRETARY_GENERAL') => {
      if (busy || !isOwner || rosterConfirmRequires === value) return;
      setBusy(true);
      try {
        await api.localPatchLocalSettings(localId, { rosterConfirmRequires: value });
        setRosterConfirmRequires(value);
      } catch (error) {
        Alert.alert('저장 실패', resolveLocalHandoverError(error, '설정을 저장하지 못했습니다.'));
      } finally {
        setBusy(false);
      }
    },
    [busy, isOwner, localId, rosterConfirmRequires],
  );

  const submitConfirmRoster = useCallback(async () => {
    if (busy) return;
    if (
      !canSecretaryConfirmRoster({
        isOwner,
        rosterConfirmRequires,
        myProfileId,
        secretaryProfileIds: secretaries.map((item) => item.memberProfileId),
      })
    )
      return;
    setBusy(true);
    setFormError('');
    try {
      const scope = { organization, year };
      await api.localConfirmRoster(localId, {
        organization,
        year,
        ...(confirmNote.trim() ? { note: confirmNote.trim() } : {}),
      });
      setShowConfirm(false);
      setConfirmNote('');
      await refreshIfSameScope(scope);
    } catch (error) {
      Alert.alert('확정 실패', resolveLocalHandoverError(error, '명부 확정에 실패했습니다.'));
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    confirmNote,
    isOwner,
    localId,
    myProfileId,
    organization,
    refreshIfSameScope,
    rosterConfirmRequires,
    secretaries,
    year,
  ]);

  const revokeConfirmation = useCallback(
    (confirmationId: string) => {
      if (busy || !isOwner) return;
      Alert.alert('확정 해지', '이 명부 확정을 해지할까요?', [
        { text: '닫기', style: 'cancel' },
        {
          text: '해지',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                const scope = { organization, year };
                await api.localRevokeRosterConfirmation(localId, confirmationId);
                await refreshIfSameScope(scope);
              } catch (error) {
                Alert.alert('해지 실패', resolveLocalHandoverError(error, '확정을 해지하지 못했습니다.'));
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ]);
    },
    [busy, isOwner, localId, organization, refreshIfSameScope, year],
  );

  const showConfirmAction = canSecretaryConfirmRoster({
    isOwner,
    rosterConfirmRequires,
    myProfileId,
    secretaryProfileIds: secretaries.map((item) => item.memberProfileId),
  });

  if (loadStatus === 'loading' && !listForbiddenMessage && secretaries.length === 0 && confirmations.length === 0) {
    return <LoadingState />;
  }

  if (loadStatus === 'error') {
    return <ErrorState message={loadMessage} onRetry={() => void loadRosterData()} />;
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
            void loadRosterData({ silent: true });
            void loadMyProfile();
          }}
        />
      }
    >
      <View style={styles.filters}>
        <View style={styles.tabs}>
          {ORG_TABS.map((tab) => (
            <Pressable
              key={tab.id}
              accessibilityRole="button"
              accessibilityState={{ selected: organization === tab.id }}
              disabled={busy}
              onPress={() => setOrganization(tab.id)}
              style={[styles.tab, organization === tab.id ? styles.tabActive : null]}
            >
              <Text style={[styles.tabLabel, organization === tab.id ? styles.tabLabelActive : null]}>{tab.label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.yearRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="이전 연도"
            disabled={busy}
            onPress={() => setYear((y) => stepSecretaryYear(y, -1))}
            style={styles.yearStep}
          >
            <Text style={styles.yearStepLabel}>−</Text>
          </Pressable>
          <Text style={styles.yearValue}>{year}년</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="다음 연도"
            disabled={busy}
            onPress={() => setYear((y) => stepSecretaryYear(y, 1))}
            style={styles.yearStep}
          >
            <Text style={styles.yearStepLabel}>+</Text>
          </Pressable>
        </View>
      </View>

      {listForbiddenMessage ? <Notice>{listForbiddenMessage}</Notice> : null}

      {!listForbiddenMessage ? (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>지정된 사무국장</Text>
            {secretaries.length > 0 ? (
              secretaries.map((item) => (
                <View key={item.assignmentId} style={styles.secretaryRow}>
                  <Text style={styles.primaryLine}>{item.memberName}</Text>
                  <Text style={styles.metaLine}>
                    권한:{' '}
                    {item.grantKeys.length > 0
                      ? item.grantKeys.map((k) => permissionKeyLabel(k)).join(', ')
                      : '없음'}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.emptyInline}>지정된 사무국장이 없습니다</Text>
            )}
          </View>

          {isOwner ? (
            <View style={styles.card}>
              {showAppoint ? (
                <View style={styles.form}>
                  <Text style={styles.formTitle}>사무국장 지정</Text>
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
                  {memberSearchStatus === 'loading' ? (
                    <ActivityIndicator color={MEMBER_BOOK_COLORS.navy} />
                  ) : null}
                  {memberResults.map((m) => {
                    const linked = m.membershipId != null;
                    const isSelf = myProfileId != null && m.id === myProfileId;
                    const selectable = linked && !isSelf;
                    const selected = selectable && selectedMemberProfileId === m.id;
                    return (
                      <Pressable
                        key={m.id}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: !selectable, selected }}
                        disabled={!selectable}
                        onPress={() => {
                          if (selectable) setSelectedMemberProfileId(m.id);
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
                        {!linked ? (
                          <Text style={styles.memberHitHint}>활성 로컬 멤버십이 없어 선택할 수 없습니다</Text>
                        ) : null}
                        {isSelf ? <Text style={styles.memberHitHint}>소유자는 본인을 지정할 수 없습니다</Text> : null}
                      </Pressable>
                    );
                  })}
                  <Text style={styles.fieldLabel}>부여 권한</Text>
                  <View style={styles.keyGrid}>
                    {GRANTABLE_LOCAL_PERMISSION_KEYS.map((key) => {
                      const selected = selectedPermissionKeys.includes(key);
                      return (
                        <Pressable
                          key={key}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          onPress={() => togglePermissionKey(key)}
                          style={[styles.keyChip, selected ? styles.keyChipSelected : null]}
                        >
                          <Text style={[styles.keyChipLabel, selected ? styles.keyChipLabelSelected : null]}>
                            {permissionKeyLabel(key)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {formError ? <Text style={styles.formError}>{formError}</Text> : null}
                  <View style={styles.formActions}>
                    <Button label="지정" loading={busy} onPress={() => void submitAppoint()} />
                    <Button label="닫기" variant="secondary" onPress={resetAppointForm} />
                  </View>
                </View>
              ) : (
                <Button label="사무국장 지정" onPress={() => setShowAppoint(true)} />
              )}
            </View>
          ) : null}

          {isOwner ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>명부 확정 주체</Text>
              <Text style={styles.metaLine}>현재: {rosterConfirmRequiresLabel(rosterConfirmRequires)}</Text>
              <View style={styles.formActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: rosterConfirmRequires === 'PRESIDENT' }}
                  onPress={() => void patchConfirmRequires('PRESIDENT')}
                  style={[styles.settingChip, rosterConfirmRequires === 'PRESIDENT' ? styles.settingChipOn : null]}
                >
                  <Text
                    style={[
                      styles.settingChipLabel,
                      rosterConfirmRequires === 'PRESIDENT' ? styles.settingChipLabelOn : null,
                    ]}
                  >
                    {rosterConfirmRequiresLabel('PRESIDENT')}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: rosterConfirmRequires === 'SECRETARY_GENERAL' }}
                  onPress={() => void patchConfirmRequires('SECRETARY_GENERAL')}
                  style={[
                    styles.settingChip,
                    rosterConfirmRequires === 'SECRETARY_GENERAL' ? styles.settingChipOn : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.settingChipLabel,
                      rosterConfirmRequires === 'SECRETARY_GENERAL' ? styles.settingChipLabelOn : null,
                    ]}
                  >
                    {rosterConfirmRequiresLabel('SECRETARY_GENERAL')}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {showConfirmAction ? (
            <View style={styles.card}>
              {showConfirm ? (
                <View style={styles.form}>
                  <Text style={styles.formTitle}>명부 확정</Text>
                  <TextInput
                    accessibilityLabel="메모"
                    placeholder="메모 (선택)"
                    value={confirmNote}
                    onChangeText={setConfirmNote}
                    style={styles.input}
                  />
                  <View style={styles.formActions}>
                    <Button label="확정" loading={busy} onPress={() => void submitConfirmRoster()} />
                    <Button
                      label="닫기"
                      variant="secondary"
                      onPress={() => {
                        setShowConfirm(false);
                        setConfirmNote('');
                      }}
                    />
                  </View>
                </View>
              ) : (
                <Button label="명부 확정" onPress={() => setShowConfirm(true)} />
              )}
            </View>
          ) : null}

          <Text style={styles.sectionHeading}>명부 확정 목록</Text>
          {confirmations.length === 0 ? (
            <Notice>확정된 명부가 없습니다</Notice>
          ) : (
            confirmations.map((row) => (
              <View key={row.id} style={styles.card}>
                <Text style={styles.primaryLine}>
                  {row.year}년 {handoverOrganizationLabel(row.organization)}
                </Text>
                <Text style={styles.metaLine}>상태: {rosterConfirmationStatusLabel(row.status)}</Text>
                <Text style={styles.metaLine}>확정일: {formatHandoverDateKst(row.confirmedAt)}</Text>
                {row.note ? <Text style={styles.noteLine}>{row.note}</Text> : null}
                {isOwner && row.status === 'CONFIRMED' ? (
                  <View style={styles.formActions}>
                    <Button
                      label="확정 해지"
                      variant="secondary"
                      loading={busy}
                      onPress={() => revokeConfirmation(row.id)}
                    />
                  </View>
                ) : null}
              </View>
            ))
          )}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  content: { padding: 12, gap: 12, paddingBottom: 24 },
  filters: { gap: 10 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    alignItems: 'center',
  },
  tabActive: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: MEMBER_BOOK_COLORS.light },
  tabLabel: { color: MEMBER_BOOK_COLORS.subtle, fontWeight: '600' },
  tabLabelActive: { color: MEMBER_BOOK_COLORS.navy },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  yearStep: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
  },
  yearStepLabel: { fontSize: 22, color: MEMBER_BOOK_COLORS.navy, fontWeight: '600' },
  yearValue: { fontSize: 18, fontWeight: '700', color: MEMBER_BOOK_COLORS.ink, minWidth: 72, textAlign: 'center' },
  card: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: MEMBER_BOOK_COLORS.ink },
  sectionHeading: { fontSize: 15, fontWeight: '700', color: MEMBER_BOOK_COLORS.ink, marginTop: 4 },
  secretaryRow: { gap: 4, paddingVertical: 4 },
  primaryLine: { fontSize: 16, fontWeight: '700', color: MEMBER_BOOK_COLORS.ink },
  metaLine: { fontSize: 14, color: MEMBER_BOOK_COLORS.subtle },
  noteLine: { fontSize: 13, color: MEMBER_BOOK_COLORS.ink },
  emptyInline: { fontSize: 14, color: MEMBER_BOOK_COLORS.subtle },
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
  settingChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    backgroundColor: '#fff',
  },
  settingChipOn: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: MEMBER_BOOK_COLORS.light },
  settingChipLabel: { fontSize: 13, color: MEMBER_BOOK_COLORS.subtle, fontWeight: '600' },
  settingChipLabelOn: { color: MEMBER_BOOK_COLORS.navy },
});