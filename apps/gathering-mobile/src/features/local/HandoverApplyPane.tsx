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
  type LocalEmergencyHandoverListItem,
  type LocalHandoverStatusResponse,
  type LocalMemberSearchItem,
  type LocalSuccessorPlanListItem,
} from '../../api/client';
import { Button, ErrorState, LoadingState, Notice } from '../../design/ui';
import { MEMBER_BOOK_COLORS } from './member-book';
import {
  canShowEvaluateHandovers,
  canShowSuccessorHandoverApply,
  defaultSuccessorTargetYear,
  emergencyHandoverStatusLabel,
  formatHandoverDateKst,
  formatMemberSearchIdentity,
  handoverOrganizationLabel,
  isHandoverEffectiveDateDue,
  isLocalOwnerRole,
  permissionGrantsEnforcedLabel,
  resolveLocalHandoverError,
  stepSuccessorTargetYear,
  successorStatusLabel,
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

const HQ_APPROVAL_NOTICE = '본사 관리자 승인은 이 앱에서 하지 않습니다' as const;

const EMERGENCY_REASON_MAX = 500;

function planById(items: LocalSuccessorPlanListItem[]): Map<string, LocalSuccessorPlanListItem> {
  return new Map(items.map((p) => [p.id, p]));
}

export function HandoverApplyPane({ localId, membershipRole }: Props) {
  const [organization, setOrganization] = useState<OrganizationTab>('ACTIVE');
  const [targetYear, setTargetYear] = useState(() => defaultSuccessorTargetYear());
  const [myProfileId, setMyProfileId] = useState<string | null>(null);

  const [loadStatus, setLoadStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loadMessage, setLoadMessage] = useState('');
  const [statusForbiddenMessage, setStatusForbiddenMessage] = useState('');
  const [emergencyForbiddenMessage, setEmergencyForbiddenMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [handoverStatus, setHandoverStatus] = useState<LocalHandoverStatusResponse | null>(null);
  const [planItems, setPlanItems] = useState<LocalSuccessorPlanListItem[]>([]);
  const [allPlanItems, setAllPlanItems] = useState<LocalSuccessorPlanListItem[]>([]);
  const [emergencyItems, setEmergencyItems] = useState<LocalEmergencyHandoverListItem[]>([]);

  const [showEmergencyForm, setShowEmergencyForm] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState<LocalMemberSearchItem[]>([]);
  const [memberSearchStatus, setMemberSearchStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [selectedMembershipId, setSelectedMembershipId] = useState<string | null>(null);
  const [reasonInput, setReasonInput] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const searchGeneration = useRef(0);
  const loadGeneration = useRef(0);
  const profileGeneration = useRef(0);
  const scopeRef = useRef({ organization, targetYear });
  const loadScreenDataRef = useRef<(options?: { silent?: boolean }) => Promise<void>>(async () => {});

  const [role, setRole] = useState(membershipRole);
  const isOwner = isLocalOwnerRole(role);

  useEffect(() => {
    setRole(membershipRole);
  }, [membershipRole]);

  const refreshMembershipRole = useCallback(async () => {
    try {
      const me = await api.localMe();
      setRole(me.membership?.role ?? null);
    } catch {
      // keep previous role if refresh fails
    }
  }, []);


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

  const loadScreenData = useCallback(
    async (options?: { silent?: boolean }) => {
      const run = ++loadGeneration.current;
      if (!options?.silent) setLoadStatus('loading');
      setLoadMessage('');
      setStatusForbiddenMessage('');
      setEmergencyForbiddenMessage('');

      const scope = { organization, targetYear };
      try {
        const [statusOutcome, plansOutcome, allPlansOutcome, emergencyOutcome] = await Promise.allSettled([
          api.localHandoverStatus(localId),
          api.localListSuccessorPlans(localId, { organization, targetYear }),
          api.localListSuccessorPlans(localId),
          api.localListEmergencyHandovers(localId),
        ]);

        if (run !== loadGeneration.current) return;

        const is403 = (outcome: PromiseSettledResult<unknown>) =>
          outcome.status === 'rejected' &&
          outcome.reason instanceof ApiError &&
          outcome.reason.status === 403;

        if (statusOutcome.status === 'rejected') {
          if (is403(statusOutcome)) {
            setStatusForbiddenMessage(
              resolveLocalHandoverError(statusOutcome.reason, '인계 상태를 조회할 권한이 없습니다.'),
            );
            setHandoverStatus(null);
          } else {
            setLoadMessage(
              resolveLocalHandoverError(statusOutcome.reason, '인계 상태를 불러오지 못했습니다.'),
            );
            setLoadStatus('error');
            return;
          }
        } else {
          setHandoverStatus(statusOutcome.value);
        }

        if (plansOutcome.status === 'rejected') {
          setLoadMessage(
            resolveLocalHandoverError(plansOutcome.reason, '차기 회장 지정 목록을 불러오지 못했습니다.'),
          );
          setLoadStatus('error');
          return;
        }
        setPlanItems(plansOutcome.value.items);

        if (allPlansOutcome.status === 'rejected') {
          setLoadMessage(
            resolveLocalHandoverError(allPlansOutcome.reason, '차기 회장 지정 목록을 불러오지 못했습니다.'),
          );
          setLoadStatus('error');
          return;
        }
        setAllPlanItems(allPlansOutcome.value.items);

        if (emergencyOutcome.status === 'rejected') {
          if (is403(emergencyOutcome)) {
            setEmergencyItems([]);
            setEmergencyForbiddenMessage(
              resolveLocalHandoverError(emergencyOutcome.reason, '비상 인계 목록을 볼 수 없습니다.'),
            );
          } else {
            setLoadMessage(
              resolveLocalHandoverError(emergencyOutcome.reason, '비상 인계 목록을 불러오지 못했습니다.'),
            );
            setLoadStatus('error');
            return;
          }
        } else {
          setEmergencyItems(emergencyOutcome.value.items);
        }

        setLoadStatus('ready');
      } catch (error) {
        if (run !== loadGeneration.current) return;
        setLoadMessage(resolveLocalHandoverError(error, '데이터를 불러오지 못했습니다.'));
        setLoadStatus('error');
      } finally {
        if (run === loadGeneration.current) setRefreshing(false);
      }
    },
    [localId, organization, targetYear],
  );

  useEffect(() => {
    scopeRef.current = { organization, targetYear };
  }, [organization, targetYear]);

  useEffect(() => {
    loadScreenDataRef.current = loadScreenData;
  }, [loadScreenData]);

  const refreshIfSameScope = useCallback(async (scope: { organization: OrganizationTab; targetYear: number }) => {
    if (
      scopeRef.current.organization !== scope.organization ||
      scopeRef.current.targetYear !== scope.targetYear
    ) {
      return;
    }
    await loadScreenDataRef.current({ silent: true });
  }, []);

  useEffect(() => {
    void loadMyProfile();
  }, [loadMyProfile]);

  useEffect(() => {
    void loadScreenData();
  }, [loadScreenData]);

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

  const resetEmergencyForm = useCallback(() => {
    setShowEmergencyForm(false);
    setMemberQuery('');
    setMemberResults([]);
    setSelectedMembershipId(null);
    setReasonInput('');
    setFormError('');
    setMemberSearchStatus('idle');
  }, []);

  const applyPlan = useCallback(
    (planId: string, nomineeName: string) => {
      if (busy) return;
      const scope = { organization, targetYear };
      Alert.alert('인계 적용', `${nomineeName} 지정에 인계를 적용할까요?`, [
        { text: '닫기', style: 'cancel' },
        {
          text: '적용',
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                await api.localApplySuccessorHandover(localId, planId);
                await refreshMembershipRole();
                await refreshIfSameScope(scope);
              } catch (error) {
                Alert.alert('적용 실패', resolveLocalHandoverError(error, '인계를 적용하지 못했습니다.'));
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ]);
    },
    [busy, localId, organization, refreshIfSameScope, refreshMembershipRole, targetYear],
  );

  const evaluateAll = useCallback(() => {
    if (busy) return;
    const scope = { organization, targetYear };
    Alert.alert('일괄 적용', '도래한 현역 지정만 적용됩니다. 진행할까요?', [
      { text: '닫기', style: 'cancel' },
      {
        text: '일괄 적용',
        onPress: () => {
          void (async () => {
            setBusy(true);
            try {
              await api.localEvaluateHandovers(localId);
              await refreshMembershipRole();
              await refreshIfSameScope(scope);
            } catch (error) {
              Alert.alert('일괄 적용 실패', resolveLocalHandoverError(error, '일괄 적용하지 못했습니다.'));
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  }, [busy, localId, organization, refreshIfSameScope, refreshMembershipRole, targetYear]);

  const submitEmergency = useCallback(async () => {
    if (busy || !isOwner) return;
    const membershipId = selectedMembershipId;
    if (!membershipId) {
      setFormError('후보 회원을 선택하세요. 활성 로컬 멤버십이 있는 회원만 선택할 수 있습니다.');
      return;
    }
    const reason = reasonInput.trim();
    if (reason.length < 1 || reason.length > EMERGENCY_REASON_MAX) {
      setFormError(`사유는 1~${EMERGENCY_REASON_MAX}자로 입력하세요.`);
      return;
    }
    const scope = { organization, targetYear };
    setBusy(true);
    setFormError('');
    try {
      await api.localCreateEmergencyHandover(localId, { nomineeMembershipId: membershipId, reason });
      resetEmergencyForm();
      await refreshIfSameScope(scope);
    } catch (error) {
      setFormError(resolveLocalHandoverError(error, '비상 인계 요청에 실패했습니다.'));
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    isOwner,
    localId,
    organization,
    reasonInput,
    refreshIfSameScope,
    resetEmergencyForm,
    selectedMembershipId,
    targetYear,
  ]);

  const cancelEmergency = useCallback(
    (requestId: string) => {
      if (busy || !isOwner) return;
      const scope = { organization, targetYear };
      Alert.alert('요청 취소', '비상 인계 요청을 취소할까요?', [
        { text: '닫기', style: 'cancel' },
        {
          text: '취소하기',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                await api.localCancelEmergencyHandover(localId, requestId);
                await refreshIfSameScope(scope);
              } catch (error) {
                Alert.alert('취소 실패', resolveLocalHandoverError(error, '요청을 취소하지 못했습니다.'));
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ]);
    },
    [busy, isOwner, localId, organization, refreshIfSameScope, targetYear],
  );

  const duePlans = handoverStatus?.duePlans ?? [];
  const plansMap = planById(allPlanItems);
  const showEvaluate = handoverStatus
    ? canShowEvaluateHandovers({
        isOwner,
        myProfileId,
        duePlans,
        planItems: allPlanItems,
      })
    : false;

  if (loadStatus === 'loading' && handoverStatus === null && planItems.length === 0) {
    return <LoadingState />;
  }

  if (loadStatus === 'error') {
    return <ErrorState message={loadMessage} onRetry={() => void loadScreenData()} />;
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
            void loadScreenData({ silent: true });
          }}
        />
      }
    >
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>인계 상태</Text>
        {statusForbiddenMessage ? (
          <Notice>{statusForbiddenMessage}</Notice>
        ) : handoverStatus ? (
          <View style={styles.card}>
            <Text style={styles.meta}>
              권한 부여: {permissionGrantsEnforcedLabel(handoverStatus.permissionGrantsEnforced)}
            </Text>
            {duePlans.length === 0 ? (
              <Text style={styles.emptyLine}>효력일이 도래한 지정이 없습니다</Text>
            ) : (
              duePlans.map((due) => {
                const detail = plansMap.get(due.id);
                const nomineeName = detail?.nominee.name ?? null;
                const canApply =
                  detail != null &&
                  canShowSuccessorHandoverApply({ plan: detail, isOwner, myProfileId });
                return (
                  <View key={due.id} style={styles.dueRow}>
                    <Text style={styles.dueTitle}>
                      {due.targetYear}년 {handoverOrganizationLabel(due.organization)}
                      {nomineeName ? ` · ${nomineeName}` : ''}
                    </Text>
                    <Text style={styles.meta}>효력일: {formatHandoverDateKst(due.effectiveDate)}</Text>
                    {canApply ? (
                      <Button
                        label="적용"
                        loading={busy}
                        onPress={() => void applyPlan(due.id, nomineeName ?? '후보')}
                      />
                    ) : null}
                  </View>
                );
              })
            )}
            {showEvaluate ? (
              <View style={styles.evaluateBlock}>
                <Notice>도래한 현역 지정만 적용됩니다</Notice>
                <Button label="일괄 적용" loading={busy} onPress={() => void evaluateAll()} />
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>차기 회장 지정</Text>
        <View style={styles.filters}>
          <View style={styles.tabs}>
            {ORG_TABS.map((tab) => (
              <Pressable
                key={tab.id}
                accessibilityRole="button"
                accessibilityState={{ selected: organization === tab.id }}
                onPress={() => setOrganization(tab.id)}
                style={[styles.tab, organization === tab.id ? styles.tabActive : null]}
              >
                <Text style={[styles.tabLabel, organization === tab.id ? styles.tabLabelActive : null]}>
                  {tab.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.yearRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="이전 연도"
              onPress={() => setTargetYear((y) => stepSuccessorTargetYear(y, -1))}
              style={styles.yearStep}
            >
              <Text style={styles.yearStepLabel}>−</Text>
            </Pressable>
            <Text style={styles.yearValue}>{targetYear}년</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="다음 연도"
              onPress={() => setTargetYear((y) => stepSuccessorTargetYear(y, 1))}
              style={styles.yearStep}
            >
              <Text style={styles.yearStepLabel}>+</Text>
            </Pressable>
          </View>
        </View>

        {planItems.length === 0 ? (
          <Notice>지정된 차기 회장이 없습니다</Notice>
        ) : (
          planItems.map((plan) => {
            const canApply = canShowSuccessorHandoverApply({ plan, isOwner, myProfileId });
            const dueNotYet =
              plan.status === 'ACCEPTED' &&
              plan.organization === 'ACTIVE' &&
              plan.effectiveDate != null &&
              !isHandoverEffectiveDateDue(plan.effectiveDate);
            return (
              <View key={plan.id} style={styles.card}>
                <Text style={styles.planTitle}>
                  {plan.targetYear}년 {handoverOrganizationLabel(plan.organization)} · {plan.nominee.name}
                </Text>
                <Text style={styles.meta}>상태: {successorStatusLabel(plan.status)}</Text>
                <Text style={styles.meta}>효력일: {formatHandoverDateKst(plan.effectiveDate)}</Text>
                {dueNotYet ? (
                  <Text style={styles.hint}>효력일 도래 후 적용할 수 있습니다</Text>
                ) : null}
                {canApply ? (
                  <Button
                    label="적용"
                    loading={busy}
                    onPress={() => void applyPlan(plan.id, plan.nominee.name)}
                  />
                ) : null}
              </View>
            );
          })
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>비상 인계</Text>
        <Text style={styles.hqNotice}>{HQ_APPROVAL_NOTICE}</Text>
        {emergencyForbiddenMessage ? (
          <Notice>{emergencyForbiddenMessage}</Notice>
        ) : (
          <>
            {isOwner ? (
              <View style={styles.card}>
                {showEmergencyForm ? (
                  <View style={styles.form}>
                    <Text style={styles.formTitle}>비상 인계 요청</Text>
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
                      const selectable = m.membershipId != null && m.id !== myProfileId;
                      const selected = selectable && selectedMembershipId === m.membershipId;
                      const identity = formatMemberSearchIdentity(m);
                      return (
                        <Pressable
                          key={m.id}
                          accessibilityRole="button"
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
                          {identity ? <Text style={styles.memberHitMeta}>{identity}</Text> : null}
                          {!selectable ? (
                            <Text style={styles.memberHitMeta}>선택할 수 없는 회원입니다</Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                    <TextInput
                      accessibilityLabel="사유"
                      placeholder={`사유 (1~${EMERGENCY_REASON_MAX}자)`}
                      value={reasonInput}
                      onChangeText={setReasonInput}
                      style={[styles.input, styles.reasonInput]}
                      multiline
                    />
                    {formError ? <Text style={styles.formError}>{formError}</Text> : null}
                    <View style={styles.formActions}>
                      <Button label="요청" loading={busy} onPress={() => void submitEmergency()} />
                      <Button label="닫기" variant="secondary" onPress={resetEmergencyForm} />
                    </View>
                  </View>
                ) : (
                  <Button label="비상 인계 요청" onPress={() => setShowEmergencyForm(true)} />
                )}
              </View>
            ) : null}

            {emergencyItems.length === 0 ? (
              <Notice>비상 인계 요청이 없습니다</Notice>
            ) : (
              emergencyItems.map((item) => (
                <View key={item.id} style={styles.card}>
                  <Text style={styles.planTitle}>상태: {emergencyHandoverStatusLabel(item.status)}</Text>
                  <Text style={styles.meta}>요청일: {formatHandoverDateKst(item.requestedAt)}</Text>
                  <Text style={styles.meta}>사유: {item.reason}</Text>
                  {item.decisionNote ? (
                    <Text style={styles.meta}>결정 메모: {item.decisionNote}</Text>
                  ) : null}
                  {isOwner && item.status === 'REQUESTED' ? (
                    <Button
                      label="요청 취소"
                      variant="secondary"
                      loading={busy}
                      onPress={() => void cancelEmergency(item.id)}
                    />
                  ) : null}
                </View>
              ))
            )}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  content: { padding: 12, gap: 16, paddingBottom: 24 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: MEMBER_BOOK_COLORS.ink },
  card: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    padding: 12,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
  },
  meta: { fontSize: 14, color: MEMBER_BOOK_COLORS.subtle },
  emptyLine: { fontSize: 14, color: MEMBER_BOOK_COLORS.subtle },
  dueRow: { gap: 6, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: MEMBER_BOOK_COLORS.line },
  dueTitle: { fontSize: 15, fontWeight: '600', color: MEMBER_BOOK_COLORS.ink },
  evaluateBlock: { gap: 8, marginTop: 4 },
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
  planTitle: { fontSize: 16, fontWeight: '700', color: MEMBER_BOOK_COLORS.ink },
  hint: { fontSize: 13, color: MEMBER_BOOK_COLORS.subtle },
  hqNotice: { fontSize: 13, color: MEMBER_BOOK_COLORS.subtle },
  form: { gap: 8 },
  formTitle: { fontSize: 16, fontWeight: '700', color: MEMBER_BOOK_COLORS.ink },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#fff',
    color: MEMBER_BOOK_COLORS.ink,
  },
  reasonInput: { minHeight: 80, textAlignVertical: 'top' },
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
  memberHitMeta: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12 },
});