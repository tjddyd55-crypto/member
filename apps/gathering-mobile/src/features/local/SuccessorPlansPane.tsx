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
  type LocalMemberSearchItem,
  type LocalSuccessorPlanListItem,
  type LocalSuccessorPlanPreviewResponse,
} from '../../api/client';
import { Button, ErrorState, LoadingState, Notice } from '../../design/ui';
import { MEMBER_BOOK_COLORS } from './member-book';
import {
  defaultSuccessorTargetYear,
  formatHandoverDateKst,
  formatPreviewAssignmentLine,
  handoverOrganizationLabel,
  isLocalOwnerRole,
  isSuccessorPlanOpen,
  parseEffectiveDateInput,
  resolveLocalHandoverError,
  stepSuccessorTargetYear,
  successorStatusLabel,
} from './local-handover';
import { positionCategoryGroupLabel } from './position-history';

type Props = {
  localId: string;
  membershipRole: string | null;
};

type OrganizationTab = 'ACTIVE' | 'OB';

const ORG_TABS: { id: OrganizationTab; label: string }[] = [
  { id: 'ACTIVE', label: '현역' },
  { id: 'OB', label: '특우' },
];

export function SuccessorPlansPane({ localId, membershipRole }: Props) {
  const [organization, setOrganization] = useState<OrganizationTab>('ACTIVE');
  const [targetYear, setTargetYear] = useState(() => defaultSuccessorTargetYear());
  const [myProfileId, setMyProfileId] = useState<string | null>(null);

  const [loadStatus, setLoadStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loadMessage, setLoadMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState<LocalSuccessorPlanListItem[]>([]);

  const [showNominate, setShowNominate] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState<LocalMemberSearchItem[]>([]);
  const [memberSearchStatus, setMemberSearchStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [effectiveInput, setEffectiveInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editEffectiveInput, setEditEffectiveInput] = useState('');

  const searchGeneration = useRef(0);
  const loadGeneration = useRef(0);

  const isOwner = isLocalOwnerRole(membershipRole);

  const loadPlans = useCallback(
    async (options?: { silent?: boolean }) => {
      const run = ++loadGeneration.current;
      if (!options?.silent) setLoadStatus('loading');
      setLoadMessage('');
      try {
        const [listOutcome, mineOutcome] = await Promise.allSettled([
          api.localListSuccessorPlans(localId, { organization, targetYear }),
          api.getLocalMyProfile(localId),
        ]);
        if (run !== loadGeneration.current) return;
        if (listOutcome.status === 'rejected') {
          setLoadMessage(
            resolveLocalHandoverError(listOutcome.reason, '차기 회장 지정 목록을 불러오지 못했습니다.'),
          );
          setLoadStatus('error');
          return;
        }
        setItems(listOutcome.value.items);
        setMyProfileId(
          mineOutcome.status === 'fulfilled' ? mineOutcome.value.profile.id : null,
        );
        setLoadStatus('ready');
      } catch (error) {
        if (run !== loadGeneration.current) return;
        setLoadMessage(resolveLocalHandoverError(error, '차기 회장 지정 목록을 불러오지 못했습니다.'));
        setLoadStatus('error');
      } finally {
        if (run === loadGeneration.current) setRefreshing(false);
      }
    },
    [localId, organization, targetYear],
  );

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const runMemberSearch = useCallback(async () => {
    const q = memberQuery.trim();
    setSelectedMemberId(null);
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

  const resetNominateForm = useCallback(() => {
    setShowNominate(false);
    setMemberQuery('');
    setMemberResults([]);
    setSelectedMemberId(null);
    setEffectiveInput('');
    setNoteInput('');
    setFormError('');
    setMemberSearchStatus('idle');
  }, []);

  const submitNominate = useCallback(async () => {
    if (busy || !isOwner) return;
    const memberId = selectedMemberId;
    if (!memberId) {
      setFormError('지정할 회원을 선택하세요.');
      return;
    }
    let effectiveDate: string | undefined;
    const parsedDate = parseEffectiveDateInput(effectiveInput);
    if (!parsedDate.ok) {
      setFormError(parsedDate.message);
      return;
    }
    if (parsedDate.value) {
      effectiveDate = `${parsedDate.value}T00:00:00+09:00`;
    }
    setBusy(true);
    setFormError('');
    try {
      await api.localCreateSuccessorPlan(localId, {
        organization,
        targetYear,
        nomineeMemberProfileId: memberId,
        ...(effectiveDate ? { effectiveDate } : {}),
        ...(noteInput.trim() ? { note: noteInput.trim() } : {}),
      });
      resetNominateForm();
      await loadPlans({ silent: true });
    } catch (error) {
      setFormError(resolveLocalHandoverError(error, '차기 회장 지정에 실패했습니다.'));
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    effectiveInput,
    isOwner,
    loadPlans,
    localId,
    noteInput,
    organization,
    resetNominateForm,
    selectedMemberId,
    targetYear,
  ]);

  const respondPlan = useCallback(
    async (planId: string, kind: 'accept' | 'decline') => {
      if (busy) return;
      setBusy(true);
      try {
        if (kind === 'accept') {
          await api.localAcceptSuccessorPlan(localId, planId);
        } else {
          await api.localDeclineSuccessorPlan(localId, planId);
        }
        await loadPlans({ silent: true });
      } catch (error) {
        Alert.alert('처리 실패', resolveLocalHandoverError(error, '요청을 처리하지 못했습니다.'));
      } finally {
        setBusy(false);
      }
    },
    [busy, loadPlans, localId],
  );

  const cancelPlan = useCallback(
    async (planId: string) => {
      if (busy || !isOwner) return;
      Alert.alert('지정 취소', '차기 회장 지정을 취소할까요?', [
        { text: '닫기', style: 'cancel' },
        {
          text: '취소하기',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                await api.localCancelSuccessorPlan(localId, planId);
                await loadPlans({ silent: true });
              } catch (error) {
                Alert.alert('취소 실패', resolveLocalHandoverError(error, '취소하지 못했습니다.'));
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ]);
    },
    [busy, isOwner, loadPlans, localId],
  );

  const saveEffectiveDate = useCallback(
    async (planId: string) => {
      if (busy || !isOwner) return;
      const parsed = parseEffectiveDateInput(editEffectiveInput);
      if (!parsed.ok) {
        Alert.alert('입력 확인', parsed.message);
        return;
      }
      setBusy(true);
      try {
        await api.localPatchSuccessorPlan(localId, planId, {
          effectiveDate: parsed.value ? `${parsed.value}T00:00:00+09:00` : null,
        });
        setEditingPlanId(null);
        await loadPlans({ silent: true });
      } catch (error) {
        Alert.alert('저장 실패', resolveLocalHandoverError(error, '효력일을 저장하지 못했습니다.'));
      } finally {
        setBusy(false);
      }
    },
    [busy, editEffectiveInput, isOwner, loadPlans, localId],
  );

  const showPreview = useCallback(
    async (planId: string) => {
      if (busy) return;
      setBusy(true);
      try {
        const preview: LocalSuccessorPlanPreviewResponse = await api.localPreviewSuccessorPlan(localId, planId);
        const grouped = new Map<string, typeof preview.assignments>();
        for (const row of preview.assignments) {
          const list = grouped.get(row.category) ?? [];
          list.push(row);
          grouped.set(row.category, list);
        }
        const lines: string[] = [];
        for (const category of ['PRESIDIUM', 'SECRETARIAT', 'OFFICER'] as const) {
          const rows = grouped.get(category);
          if (!rows?.length) continue;
          lines.push(`— ${positionCategoryGroupLabel(category)} —`);
          for (const row of rows) {
            lines.push(formatPreviewAssignmentLine({ positionName: row.positionName, memberNames: row.memberNames }));
          }
        }
        const header = `${preview.plan.targetYear}년 ${handoverOrganizationLabel(preview.plan.organization)} · ${preview.plan.nominee.name}`;
        Alert.alert(
          '차기 회장단 미리보기',
          [header, ...lines].join('\n'),
          [{ text: '닫기' }],
        );
      } catch (error) {
        Alert.alert('미리보기 실패', resolveLocalHandoverError(error, '미리보기를 불러오지 못했습니다.'));
      } finally {
        setBusy(false);
      }
    },
    [busy, localId],
  );

  if (loadStatus === 'loading' && items.length === 0) {
    return <LoadingState />;
  }

  if (loadStatus === 'error') {
    return <ErrorState message={loadMessage} onRetry={() => void loadPlans()} />;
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
            void loadPlans({ silent: true });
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

      {isOwner ? (
        <View style={styles.card}>
          {showNominate ? (
            <View style={styles.form}>
              <Text style={styles.formTitle}>차기 회장 지정</Text>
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
              {memberResults.map((m) => (
                <Pressable
                  key={m.id}
                  accessibilityRole="button"
                  onPress={() => setSelectedMemberId(m.id)}
                  style={[styles.memberHit, selectedMemberId === m.id ? styles.memberHitSelected : null]}
                >
                  <Text style={styles.memberHitName}>{m.name}</Text>
                </Pressable>
              ))}
              <TextInput
                accessibilityLabel="효력일"
                placeholder="효력일 YYYY-MM-DD (선택)"
                value={effectiveInput}
                onChangeText={setEffectiveInput}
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
                <Button label="지정" loading={busy} onPress={() => void submitNominate()} />
                <Button label="닫기" variant="secondary" onPress={resetNominateForm} />
              </View>
            </View>
          ) : (
            <Button label="차기 회장 지정" onPress={() => setShowNominate(true)} />
          )}
        </View>
      ) : null}

      {items.length === 0 ? (
        <Notice>지정된 차기 회장이 없습니다</Notice>
      ) : (
        items.map((plan) => {
          const isNominee = myProfileId != null && plan.nominee.memberProfileId === myProfileId;
          const open = isSuccessorPlanOpen(plan.status);
          const canRespond = isNominee && plan.status === 'NOMINATED';
          const canOwnerAct = isOwner && open;

          return (
            <View key={plan.id} style={styles.card}>
              <Text style={styles.planTitle}>
                {plan.targetYear}년 {handoverOrganizationLabel(plan.organization)} · {plan.nominee.name}
              </Text>
              <Text style={styles.planMeta}>상태: {successorStatusLabel(plan.status)}</Text>
              <Text style={styles.planMeta}>효력일: {formatHandoverDateKst(plan.effectiveDate)}</Text>
              {plan.note ? <Text style={styles.planNote}>{plan.note}</Text> : null}

              {canOwnerAct && editingPlanId === plan.id ? (
                <View style={styles.inlineEdit}>
                  <TextInput
                    accessibilityLabel="효력일 수정"
                    placeholder="YYYY-MM-DD"
                    value={editEffectiveInput}
                    onChangeText={setEditEffectiveInput}
                    style={styles.input}
                  />
                  <View style={styles.formActions}>
                    <Button label="저장" loading={busy} onPress={() => void saveEffectiveDate(plan.id)} />
                    <Button label="취소" variant="secondary" onPress={() => setEditingPlanId(null)} />
                  </View>
                </View>
              ) : null}

              <View style={styles.planActions}>
                <Button
                  label="미리보기"
                  variant="secondary"
                  onPress={() => void showPreview(plan.id)}
                  loading={busy}
                />
                {canOwnerAct ? (
                  <Button
                    label="효력일 수정"
                    variant="secondary"
                    onPress={() => {
                      setEditingPlanId(plan.id);
                      const iso = plan.effectiveDate;
                      if (iso) {
                        const d = new Date(iso);
                        const kst = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
                        setEditEffectiveInput(kst);
                      } else {
                        setEditEffectiveInput('');
                      }
                    }}
                  />
                ) : null}
                {canOwnerAct ? (
                  <Button label="지정 취소" variant="secondary" onPress={() => void cancelPlan(plan.id)} />
                ) : null}
                {canRespond ? (
                  <>
                    <Button label="수락" onPress={() => void respondPlan(plan.id, 'accept')} loading={busy} />
                    <Button
                      label="거절"
                      variant="secondary"
                      onPress={() => void respondPlan(plan.id, 'decline')}
                      loading={busy}
                    />
                  </>
                ) : null}
              </View>
            </View>
          );
        })
      )}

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
  formError: { color: '#b42318', fontSize: 13 },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  memberHit: {
    padding: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
  },
  memberHitSelected: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: MEMBER_BOOK_COLORS.light },
  memberHitName: { color: MEMBER_BOOK_COLORS.ink, fontWeight: '600' },
  planTitle: { fontSize: 16, fontWeight: '700', color: MEMBER_BOOK_COLORS.ink },
  planMeta: { fontSize: 14, color: MEMBER_BOOK_COLORS.subtle },
  planNote: { fontSize: 13, color: MEMBER_BOOK_COLORS.ink },
  planActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  inlineEdit: { gap: 8, marginTop: 4 },
});