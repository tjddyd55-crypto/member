import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { useFocusEffect } from 'expo-router';
import {
  ApiError,
  api,
  type LocalMemberSearchItem,
  type LocalPositionAssignmentAssignee,
  type LocalPositionAssignmentSlotItem,
  type LocalPositionHistoryEntry,
  type LocalPositionMaster,
  type LocalPreviousPresidentSuggestion,
} from '../../api/client';
import { Button, ErrorState, LoadingState, Notice } from '../../design/ui';
import {
  copyYearConfirmMessage,
  defaultAdminPositionsYear,
  enrichHistoryEntry,
  filterAssignmentsByOrganization,
  formatPositionAuditHistoryLine,
  formatTermNumberSuffix,
  needsEnsureDefaults,
  parseTermNumberInput,
  positionAdminErrorMessage,
  removeAssignmentConfirmMessage,
  resolveEditAssignmentTermNumber,
  shouldShowTermNumberFieldForPositionId,
  stepPositionYear,
} from './admin-positions';
import { MEMBER_BOOK_COLORS } from './member-book';
import { organizationDisplayLabel, positionCategoryGroupLabel } from './position-history';

type Props = { localId: string };
type OrganizationTab = 'ACTIVE' | 'OB';

const ORG_TABS: { id: OrganizationTab; label: string }[] = [
  { id: 'ACTIVE', label: '현역' },
  { id: 'OB', label: '특우' },
];

const HISTORY_PAGE_SIZE = 20;

function requestErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return positionAdminErrorMessage('LOCAL_FORBIDDEN', error.message);
    }
    return positionAdminErrorMessage(error.code, error.message);
  }
  return error instanceof Error ? error.message : fallback;
}

type SlotFormMode =
  | { kind: 'add'; positionId: string; positionName: string; slot: LocalPositionAssignmentSlotItem['slot'] }
  | {
      kind: 'edit';
      positionId: string;
      positionName: string;
      slot: LocalPositionAssignmentSlotItem['slot'];
      assignee: LocalPositionAssignmentAssignee;
    }
  | null;

function groupItemsByCategory(items: LocalPositionAssignmentSlotItem[]) {
  const map = new Map<
    LocalPositionAssignmentSlotItem['slot']['category'],
    LocalPositionAssignmentSlotItem[]
  >();
  for (const item of items) {
    const list = map.get(item.slot.category) ?? [];
    list.push(item);
    map.set(item.slot.category, list);
  }
  return (['PRESIDIUM', 'SECRETARIAT', 'OFFICER'] as const)
    .map((category) => ({ category, items: map.get(category) ?? [] }))
    .filter((g) => g.items.length > 0);
}

export function AdminPositionsPane({ localId }: Props) {
  const [organization, setOrganization] = useState<OrganizationTab>('ACTIVE');
  const [year, setYear] = useState(() => defaultAdminPositionsYear());

  const [loadStatus, setLoadStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loadMessage, setLoadMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [masters, setMasters] = useState<LocalPositionMaster[]>([]);
  const [assignmentItems, setAssignmentItems] = useState<LocalPositionAssignmentSlotItem[]>([]);
  const [suggestion, setSuggestion] = useState<LocalPreviousPresidentSuggestion | null>(null);

  const [busy, setBusy] = useState(false);
  const [slotForm, setSlotForm] = useState<SlotFormMode>(null);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState<LocalMemberSearchItem[]>([]);
  const [memberSearchStatus, setMemberSearchStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [termInput, setTermInput] = useState('');
  const [formError, setFormError] = useState('');

  const [copyFromYear, setCopyFromYear] = useState(() => defaultAdminPositionsYear() - 1);
  const [copyIncludeAssignments, setCopyIncludeAssignments] = useState(false);
  const [copyError, setCopyError] = useState('');

  const [history, setHistory] = useState<LocalPositionHistoryEntry[]>([]);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [memberNameById, setMemberNameById] = useState<Record<string, string>>({});

  const loadGeneration = useRef(0);
  const historyCursorRef = useRef<string | null>(null);
  historyCursorRef.current = historyCursor;
  const searchGeneration = useRef(0);
  const mastersRef = useRef(masters);
  const assignmentRef = useRef(assignmentItems);
  mastersRef.current = masters;
  assignmentRef.current = assignmentItems;

  const mastersForOrg = useMemo(
    () => masters.filter((m) => m.organization === organization && m.isActive),
    [masters, organization],
  );

  const filteredAssignments = useMemo(
    () => filterAssignmentsByOrganization(assignmentItems, organization),
    [assignmentItems, organization],
  );

  const positionNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of masters) map.set(m.id, m.name);
    for (const item of assignmentItems) map.set(item.slot.positionId, item.slot.name);
    return map;
  }, [masters, assignmentItems]);

  const registerMemberNames = useCallback((entries: Array<{ id: string; name: string }>) => {
    if (!entries.length) return;
    setMemberNameById((prev) => {
      const next = { ...prev };
      for (const e of entries) {
        if (e.name?.trim()) next[e.id] = e.name.trim();
      }
      return next;
    });
  }, []);

  const loadCore = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = opts?.silent ?? false;
      const run = ++loadGeneration.current;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoadStatus('loading');
        setLoadMessage('');
      }
      try {
        const [masterRes, assignRes, suggestRes] = await Promise.all([
          api.localListPositions(localId, { organization }),
          api.localListPositionYearAssignments(localId, year),
          organization === 'ACTIVE'
            ? api.localPreviousPresidentSuggestion(localId, year)
            : Promise.resolve(null),
        ]);
        if (run !== loadGeneration.current) return;
        setMasters(masterRes.items);
        setAssignmentItems(assignRes.items);
        setSuggestion(suggestRes);
        const names: Array<{ id: string; name: string }> = [];
        for (const item of assignRes.items) {
          for (const a of item.assignees) {
            names.push({ id: a.memberProfileId, name: a.name });
          }
        }
        if (suggestRes) {
          for (const c of suggestRes.candidates) {
            names.push({ id: c.memberProfileId, name: c.name });
          }
        }
        registerMemberNames(names);
        setLoadStatus('ready');
      } catch (error) {
        if (run !== loadGeneration.current) return;
        if (!silent) {
          setLoadMessage(requestErrorMessage(error, '직책 정보를 불러오지 못했습니다.'));
          setLoadStatus('error');
        }
      } finally {
        if (run === loadGeneration.current) setRefreshing(false);
      }
    },
    [localId, organization, year, registerMemberNames],
  );

  const loadHistory = useCallback(async (mode: 'reset' | 'more') => {
    setHistoryError('');
    setHistoryLoading(true);
    try {
      const res = await api.localListPositionHistory(localId, {
        year,
        limit: HISTORY_PAGE_SIZE,
        cursor: mode === 'more' ? historyCursorRef.current ?? undefined : undefined,
      });
      setHistory((prev) => (mode === 'more' ? [...prev, ...res.items] : res.items));
      setHistoryCursor(res.nextCursor);
    } catch (error) {
      setHistoryError(requestErrorMessage(error, '변경 이력을 불러오지 못했습니다.'));
    } finally {
      setHistoryLoading(false);
    }
  }, [localId, year]);

  const resetSlotForm = useCallback(() => {
    setSlotForm(null);
    setMemberQuery('');
    setMemberResults([]);
    setSelectedMemberId(null);
    setTermInput('');
    setFormError('');
    setMemberSearchStatus('idle');
  }, []);

  useFocusEffect(
    useCallback(() => {
      const silent =
        loadStatus === 'ready' || mastersRef.current.length > 0 || assignmentRef.current.length > 0;
      void loadCore({ silent });
      return () => {
        loadGeneration.current += 1;
      };
    }, [loadCore, loadStatus]),
  );

  useEffect(() => {
    resetSlotForm();
    void loadCore();
  }, [loadCore, resetSlotForm]);

  useEffect(() => {
    setHistory([]);
    setHistoryCursor(null);
    void loadHistory('reset');
  }, [year, localId, loadHistory]);

  const runMemberSearch = useCallback(async () => {
    const q = memberQuery.trim();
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

  const openAddForm = useCallback((item: LocalPositionAssignmentSlotItem) => {
    setSlotForm({
      kind: 'add',
      positionId: item.slot.positionId,
      positionName: item.slot.name,
      slot: item.slot,
    });
    setMemberQuery('');
    setMemberResults([]);
    setSelectedMemberId(null);
    setTermInput('');
    setFormError('');
  }, []);

  const openEditForm = useCallback((item: LocalPositionAssignmentSlotItem, assignee: LocalPositionAssignmentAssignee) => {
    setSlotForm({
      kind: 'edit',
      positionId: item.slot.positionId,
      positionName: item.slot.name,
      slot: item.slot,
      assignee,
    });
    setMemberQuery(assignee.name);
    setMemberResults([]);
    setSelectedMemberId(assignee.memberProfileId);
    setTermInput(assignee.termNumber != null ? String(assignee.termNumber) : '');
    setFormError('');
  }, []);

  const submitSlotForm = useCallback(async () => {
    if (!slotForm || busy) return;
    const memberId = selectedMemberId;
    if (!memberId) {
      setFormError('배정할 회원을 선택하세요.');
      return;
    }
    const showTermField = shouldShowTermNumberFieldForPositionId(slotForm.positionId, masters);
    let parsedTerm: ReturnType<typeof parseTermNumberInput> = { ok: true, value: null };
    if (showTermField) {
      parsedTerm = parseTermNumberInput(termInput);
      if (!parsedTerm.ok) {
        setFormError(parsedTerm.message);
        return;
      }
    }
    setBusy(true);
    setFormError('');
    try {
      if (slotForm.kind === 'add') {
        await api.localCreatePositionAssignment(localId, year, {
          positionId: slotForm.positionId,
          memberProfileId: memberId,
          ...(showTermField && parsedTerm.ok && parsedTerm.value != null
            ? { termNumber: parsedTerm.value }
            : {}),
        });
      } else {
        const body: { memberProfileId?: string; termNumber?: number | null } = {};
        const memberChanged = memberId !== slotForm.assignee.memberProfileId;
        if (memberChanged) {
          body.memberProfileId = memberId;
        }
        const termDecision = resolveEditAssignmentTermNumber({
          showTermField,
          memberChanged,
          parsed: parsedTerm,
        });
        if (termDecision.action === 'set') {
          body.termNumber = termDecision.value;
        }
        await api.localPatchPositionAssignment(localId, year, slotForm.assignee.assignmentId, body);
      }
      resetSlotForm();
      await loadCore({ silent: true });
      void loadHistory('reset');
    } catch (error) {
      setFormError(requestErrorMessage(error, '저장하지 못했습니다.'));
    } finally {
      setBusy(false);
    }
  }, [
    slotForm,
    busy,
    selectedMemberId,
    termInput,
    masters,
    localId,
    year,
    resetSlotForm,
    loadCore,
    loadHistory,
  ]);

  const confirmRemove = useCallback(
    (item: LocalPositionAssignmentSlotItem, assignee: LocalPositionAssignmentAssignee) => {
      if (busy) return;
      const message = removeAssignmentConfirmMessage(assignee.name, item.slot.name);
      Alert.alert('배정 해임', message, [
        { text: '취소', style: 'cancel' },
        {
          text: '해임',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                await api.localDeletePositionAssignment(localId, year, assignee.assignmentId);
                if (
                  slotForm?.kind === 'edit' &&
                  slotForm.assignee.assignmentId === assignee.assignmentId
                ) {
                  resetSlotForm();
                }
                await loadCore({ silent: true });
                void loadHistory('reset');
              } catch (error) {
                Alert.alert('오류', requestErrorMessage(error, '해임하지 못했습니다.'));
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ]);
    },
    [busy, localId, year, slotForm, resetSlotForm, loadCore, loadHistory],
  );

  const runEnsureDefaults = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.localEnsurePositionDefaults(localId, { organization, year });
      await loadCore({ silent: true });
    } catch (error) {
      Alert.alert('오류', requestErrorMessage(error, '기본 직책을 만들지 못했습니다.'));
    } finally {
      setBusy(false);
    }
  }, [busy, localId, organization, year, loadCore]);

  const runCopyYear = useCallback(() => {
    if (busy) return;
    if (copyFromYear === year) {
      setCopyError('복사 원본 연도와 대상 연도는 달라야 합니다.');
      return;
    }
    setCopyError('');
    const message = copyYearConfirmMessage(copyFromYear, year, copyIncludeAssignments);
    Alert.alert('이전 연도에서 복사', message, [
      { text: '취소', style: 'cancel' },
      {
        text: '복사',
        onPress: () => {
          void (async () => {
            setBusy(true);
            try {
              await api.localCopyPositionYear(localId, year, copyFromYear, {
                includeAssignments: copyIncludeAssignments,
              });
              await loadCore({ silent: true });
              void loadHistory('reset');
            } catch (error) {
              setCopyError(requestErrorMessage(error, '연도를 복사하지 못했습니다.'));
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  }, [busy, copyFromYear, year, copyIncludeAssignments, localId, loadCore, loadHistory]);

  const slotsForOrgCount = filteredAssignments.length;
  const showDefaultsCta = needsEnsureDefaults(mastersForOrg, slotsForOrgCount);

  const slotFormActive = slotForm != null;
  const showTermField =
    slotForm != null && shouldShowTermNumberFieldForPositionId(slotForm.positionId, masters);
  const assignmentRowsLocked = busy || loadStatus === 'loading';

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadCore({ silent: true })}
            accessibilityLabel="새로 고침"
          />
        }
      >
        <View style={styles.segmentRow}>
          {ORG_TABS.map((tab) => (
            <Pressable
              key={tab.id}
              accessibilityRole="button"
              accessibilityState={{ selected: organization === tab.id }}
              style={[styles.segment, organization === tab.id ? styles.segmentActive : null]}
              onPress={() => {
                setOrganization(tab.id);
                resetSlotForm();
              }}
            >
              <Text style={[styles.segmentLabel, organization === tab.id ? styles.segmentLabelActive : null]}>
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.yearRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="이전 연도"
            style={styles.yearStep}
            onPress={() => setYear((y) => stepPositionYear(y, -1))}
          >
            <Text style={styles.yearStepLabel}>‹</Text>
          </Pressable>
          <Text style={styles.yearLabel}>{year}년</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="다음 연도"
            style={styles.yearStep}
            onPress={() => setYear((y) => stepPositionYear(y, 1))}
          >
            <Text style={styles.yearStepLabel}>›</Text>
          </Pressable>
          <Text style={styles.orgHint} numberOfLines={1}>
            {organizationDisplayLabel(organization)}
          </Text>
        </View>

        {loadStatus === 'loading' && !assignmentItems.length ? <LoadingState /> : null}
        {loadStatus === 'error' ? (
          <ErrorState message={loadMessage} onRetry={() => void loadCore()} />
        ) : null}

        {loadStatus === 'ready' || assignmentItems.length ? (
          <>
            {showDefaultsCta ? (
              <View style={styles.card}>
                <Notice>
                  {organizationDisplayLabel(organization)} 조직의 기본 직책·연도 슬롯이 아직 없습니다. 기본 직책
                  만들기는 여러 번 눌러도 안전합니다.
                </Notice>
                <Button
                  label="기본 직책 만들기"
                  onPress={() => void runEnsureDefaults()}
                  disabled={busy}
                />
              </View>
            ) : null}

            {organization === 'ACTIVE' && suggestion ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>직전회장 후보 제안</Text>
                <Text style={styles.metaText}>
                  {suggestion.previousYear}년 회장 배정을 참고합니다. 자동 배정하지 않습니다. 관리자가 확인 후 직접 선택하세요.
                </Text>
                {suggestion.alreadyAssigned ? (
                  <Text style={styles.metaText}>직전회장 직책은 이미 배정되어 있습니다.</Text>
                ) : null}
                {suggestion.candidates.length ? (
                  <View style={styles.chipRow}>
                    {suggestion.candidates.map((c) => (
                      <View key={c.memberProfileId} style={styles.suggestChip}>
                        <Text style={styles.suggestChipText} numberOfLines={1}>
                          {c.name}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.metaText}>제안할 후보가 없습니다.</Text>
                )}
              </View>
            ) : null}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>{year}년 직책 배정</Text>
              {!filteredAssignments.length ? (
                <Notice>이 연도·조직에 표시할 직책 슬롯이 없습니다.</Notice>
              ) : (
                groupItemsByCategory(filteredAssignments).map(({ category, items }) => (
                  <View key={category} style={styles.groupBlock}>
                    <Text style={styles.groupTitle}>{positionCategoryGroupLabel(category)}</Text>
                    {items.map((item) => (
                      <View key={item.slot.positionId} style={styles.slotBlock}>
                        <View style={styles.slotHeader}>
                          <Text style={styles.slotName} numberOfLines={2}>
                            {item.slot.name}
                          </Text>
                          <Text style={styles.capacityText}>
                            정원 {item.slot.capacity}
                            {item.vacant > 0 ? ` · 공석 ${item.vacant}` : ''}
                          </Text>
                        </View>
                        {item.assignees.length ? (
                          item.assignees.map((assignee) => (
                            <View key={assignee.assignmentId} style={styles.assigneeRow}>
                              <View style={styles.assigneeMain}>
                                <Text style={styles.assigneeName} numberOfLines={1}>
                                  {assignee.name}
                                  {formatTermNumberSuffix(assignee.termNumber)}
                                </Text>
                              </View>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`${assignee.name} 배정 변경`}
                                style={styles.smallBtn}
                                disabled={assignmentRowsLocked}
                                onPress={() => openEditForm(item, assignee)}
                              >
                                <Text style={styles.smallBtnText}>변경</Text>
                              </Pressable>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`${assignee.name} 해임`}
                                style={styles.smallBtnDanger}
                                disabled={assignmentRowsLocked}
                                onPress={() => confirmRemove(item, assignee)}
                              >
                                <Text style={styles.smallBtnDangerText}>해임</Text>
                              </Pressable>
                            </View>
                          ))
                        ) : (
                          <Text style={styles.vacantLabel}>공석</Text>
                        )}
                        {item.vacant > 0 ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`${item.slot.name} 배정 추가`}
                            style={styles.addLink}
                            disabled={assignmentRowsLocked}
                            onPress={() => openAddForm(item)}
                          >
                            <Text style={styles.addLinkText}>배정 추가</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    ))}
                  </View>
                ))
              )}
            </View>

            {slotFormActive ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>
                  {slotForm.kind === 'add' ? '배정 추가' : '배정 변경'} · {slotForm.positionName}
                </Text>
                <Text style={styles.fieldLabel}>회원 이름 검색</Text>
                <View style={styles.searchRow}>
                  <TextInput
                    value={memberQuery}
                    onChangeText={setMemberQuery}
                    placeholder="이름 입력"
                    style={styles.input}
                    editable={!busy}
                    accessibilityLabel="회원 이름 검색"
                  />
                  <Button
                    label="검색"
                    variant="secondary"
                    onPress={() => void runMemberSearch()}
                    disabled={busy}
                  />
                </View>
                {memberSearchStatus === 'loading' ? (
                  <ActivityIndicator color={MEMBER_BOOK_COLORS.navy} />
                ) : null}
                <View style={styles.resultList}>
                  {memberResults.map((m) => (
                    <Pressable
                      key={m.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: selectedMemberId === m.id }}
                      style={[
                        styles.resultRow,
                        selectedMemberId === m.id ? styles.resultRowOn : null,
                      ]}
                      onPress={() => {
                        setSelectedMemberId(m.id);
                        registerMemberNames([{ id: m.id, name: m.name }]);
                        if (
                          slotForm?.kind === 'edit' &&
                          m.id !== slotForm.assignee.memberProfileId
                        ) {
                          setTermInput('');
                        }
                      }}
                    >
                      <Text style={styles.resultName} numberOfLines={1}>
                        {m.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {showTermField ? (
                  <>
                    <Text style={styles.fieldLabel}>대수 (1~999, 선택)</Text>
                    <TextInput
                      value={termInput}
                      onChangeText={setTermInput}
                      placeholder="비우면 해제"
                      keyboardType="number-pad"
                      style={styles.input}
                      editable={!busy}
                      accessibilityLabel="회장 대수"
                    />
                    <Text style={styles.hintText}>입력하지 않으면 대수를 자동으로 채우지 않습니다.</Text>
                  </>
                ) : null}
                {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
                <View style={styles.formActions}>
                  <Button label="취소" variant="secondary" onPress={resetSlotForm} disabled={busy} />
                  <Button
                    label={slotForm.kind === 'add' ? '저장' : '수정 저장'}
                    onPress={() => void submitSlotForm()}
                    disabled={busy}
                  />
                </View>
              </View>
            ) : null}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>이전 연도에서 복사</Text>
              <Text style={styles.fieldLabel}>원본 연도</Text>
              <View style={styles.copyYearRow}>
                <Pressable
                  accessibilityRole="button"
                  style={styles.yearStep}
                  onPress={() => setCopyFromYear((y) => stepPositionYear(y, -1))}
                >
                  <Text style={styles.yearStepLabel}>‹</Text>
                </Pressable>
                <Text style={styles.copyYearLabel}>{copyFromYear}년 → {year}년</Text>
                <Pressable
                  accessibilityRole="button"
                  style={styles.yearStep}
                  onPress={() => setCopyFromYear((y) => stepPositionYear(y, 1))}
                >
                  <Text style={styles.yearStepLabel}>›</Text>
                </Pressable>
              </View>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: copyIncludeAssignments }}
                style={styles.checkRow}
                onPress={() => setCopyIncludeAssignments((v) => !v)}
              >
                <View style={[styles.checkBox, copyIncludeAssignments ? styles.checkBoxOn : null]} />
                <Text style={styles.checkLabel}>배정도 함께 복사</Text>
              </Pressable>
              {copyError ? <Text style={styles.errorText}>{copyError}</Text> : null}
              <Button label="복사 실행" variant="secondary" onPress={runCopyYear} disabled={busy} />
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>변경 이력</Text>
              {historyError ? <Text style={styles.errorText}>{historyError}</Text> : null}
              {!history.length && !historyLoading ? (
                <Notice>표시할 변경 이력이 없습니다.</Notice>
              ) : (
                history.map((entry) => {
                  const enriched = enrichHistoryEntry(
                    entry,
                    positionNameById,
                    new Map(Object.entries(memberNameById)),
                  );
                  const line = formatPositionAuditHistoryLine({
                    action: entry.action,
                    createdAt: entry.createdAt,
                    year: entry.year,
                    positionName: enriched.positionName,
                    memberName: enriched.memberName,
                  });
                  return (
                    <Text key={entry.id} style={styles.historyLine} numberOfLines={3}>
                      {line}
                    </Text>
                  );
                })
              )}
              {historyCursor ? (
                <Button
                  label="더 보기"
                  variant="secondary"
                  onPress={() => void loadHistory('more')}
                  disabled={historyLoading || busy}
                />
              ) : null}
              {historyLoading ? <ActivityIndicator color={MEMBER_BOOK_COLORS.navy} /> : null}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  content: { padding: 12, gap: 10, paddingBottom: 28 },
  segmentRow: { flexDirection: 'row', gap: 8 },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: { backgroundColor: MEMBER_BOOK_COLORS.navy, borderColor: MEMBER_BOOK_COLORS.navy },
  segmentLabel: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, fontWeight: '600' },
  segmentLabelActive: { color: '#ffffff' },
  yearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: 10,
  },
  yearStep: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearStepLabel: { color: MEMBER_BOOK_COLORS.navy, fontSize: 28, fontWeight: '300' },
  yearLabel: { flex: 1, textAlign: 'center', color: MEMBER_BOOK_COLORS.ink, fontSize: 18, fontWeight: '700' },
  orgHint: {
    maxWidth: 56,
    color: MEMBER_BOOK_COLORS.subtle,
    fontSize: 12,
    fontWeight: '600',
  },
  card: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: 12,
    gap: 10,
  },
  cardTitle: { color: MEMBER_BOOK_COLORS.navy, fontSize: 16, fontWeight: '700' },
  metaText: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13 },
  groupBlock: { gap: 8 },
  groupTitle: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, fontWeight: '700' },
  slotBlock: {
    gap: 6,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: MEMBER_BOOK_COLORS.line,
  },
  slotHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  slotName: { flex: 1, minWidth: 0, color: MEMBER_BOOK_COLORS.ink, fontSize: 15, fontWeight: '600' },
  capacityText: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12, flexShrink: 0 },
  assigneeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  assigneeMain: { flex: 1, minWidth: 0 },
  assigneeName: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14 },
  vacantLabel: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13, fontStyle: 'italic' },
  smallBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#eef2f7',
  },
  smallBtnText: { color: MEMBER_BOOK_COLORS.navy, fontSize: 12, fontWeight: '700' },
  smallBtnDanger: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#fdecea',
  },
  smallBtnDangerText: { color: '#b42318', fontSize: 12, fontWeight: '700' },
  addLink: { alignSelf: 'flex-start', paddingVertical: 4 },
  addLinkText: { color: MEMBER_BOOK_COLORS.navy, fontSize: 13, fontWeight: '700' },
  fieldLabel: { color: MEMBER_BOOK_COLORS.ink, fontSize: 13, fontWeight: '600' },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    borderRadius: 10,
    paddingHorizontal: 10,
    color: MEMBER_BOOK_COLORS.ink,
    backgroundColor: '#ffffff',
  },
  resultList: { gap: 4 },
  resultRow: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
  },
  resultRowOn: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: '#eef2f7' },
  resultName: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14 },
  hintText: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12 },
  errorText: { color: '#b42318', fontSize: 13 },
  formActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  copyYearRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  copyYearLabel: { flex: 1, textAlign: 'center', color: MEMBER_BOOK_COLORS.ink, fontWeight: '600' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
  },
  checkBoxOn: { backgroundColor: MEMBER_BOOK_COLORS.navy, borderColor: MEMBER_BOOK_COLORS.navy },
  checkLabel: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  suggestChip: {
    maxWidth: '100%',
    backgroundColor: '#eef2f7',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  suggestChipText: { color: MEMBER_BOOK_COLORS.ink, fontSize: 13, fontWeight: '600' },
  historyLine: { color: MEMBER_BOOK_COLORS.ink, fontSize: 12, lineHeight: 18 },
});