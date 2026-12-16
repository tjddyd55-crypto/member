import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ApiError, api } from '../../api/client';
import { DateTextField } from '../../design/pickers';
import { EmptyState, ErrorState, LoadingState } from '../../design/ui';
import { LOCAL_COLORS } from './local-tokens';
import { resolveLocalScreenView } from './state';

export type ScheduleItem = {
  source: 'LOCAL' | 'GATHERING';
  id: string;
  title: string;
  startsAt: string | null;
  endsAt: string | null;
  place: string | null;
  description: string | null;
  status: string;
  groupId: string | null;
  groupName: string | null;
};

type LocalEvent = {
  id: string;
  title: string;
  startsAt: string | null;
  endsAt: string | null;
  place: string | null;
  description: string | null;
  status: string;
};

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '일정을 불러오지 못했습니다.';
}

function kstParts(value: string) {
  const d = new Date(new Date(value).getTime() + KST_OFFSET_MS);
  return {
    key: d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'),
    label:
      d.getUTCMonth() + 1 + '월 ' + d.getUTCDate() + '일 (' + WEEKDAYS[d.getUTCDay()] + ')',
    time: String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'),
  };
}

/** 'YYYY-MM-DD HH:mm' (KST) → ISO. 형식이 틀리면 null */
export function parseKstInput(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) - KST_OFFSET_MS;
  const check = new Date(utc + KST_OFFSET_MS);
  if (
    check.getUTCMonth() !== Number(m[2]) - 1 ||
    check.getUTCDate() !== Number(m[3]) ||
    check.getUTCHours() !== Number(m[4]) ||
    check.getUTCMinutes() !== Number(m[5])
  )
    return null;
  return new Date(utc).toISOString();
}

/** KST 기준 monthOffset만큼 이동한 달의 [시작, 다음 달 시작) ISO 범위 */
export function kstMonthRange(monthOffset: number, now = new Date()): { from: string; to: string; label: string } {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  const y = kst.getUTCFullYear();
  const m = kst.getUTCMonth() + monthOffset;
  const from = Date.UTC(y, m, 1) - KST_OFFSET_MS;
  const to = Date.UTC(y, m + 1, 1) - KST_OFFSET_MS;
  const start = new Date(Date.UTC(y, m, 1));
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString(), label: start.getUTCFullYear() + '년 ' + (start.getUTCMonth() + 1) + '월' };
}

export function formatKstInput(value: string | null): string {
  if (!value) return '';
  const p = kstParts(value);
  return p.key + ' ' + p.time;
}

type Editor = { id: string | null; title: string; startsAt: string; endsAt: string; place: string; description: string };

export function SchedulePane() {
  const [localId, setLocalId] = useState<string | null>(null);
  const [gateMessage, setGateMessage] = useState<string | null>(null);
  const [gateLoading, setGateLoading] = useState(true);
  const [tab, setTab] = useState<'ALL' | 'LOCAL'>('ALL');
  const [monthOffset, setMonthOffset] = useState(0);

  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const seq = useRef(0);

  const loadLocal = useCallback(async () => {
    setGateLoading(true);
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      const id = me.affiliation?.local?.id ?? null;
      if (view.phase !== 'D') {
        setGateMessage('승인된 로컬 회원만 일정을 볼 수 있습니다.');
        setLocalId(null);
      } else if (!id) {
        setGateMessage('소속 로컬을 확인할 수 없습니다.');
        setLocalId(null);
      } else {
        setGateMessage(null);
        setLocalId(id);
      }
    } catch (error) {
      setGateMessage(errorMessage(error));
      setLocalId(null);
    } finally {
      setGateLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLocal();
  }, [loadLocal]);

  const monthRange = kstMonthRange(monthOffset);

  const fetchList = useCallback(async () => {
    if (!localId) return;
    const current = ++seq.current;
    const range = { from: monthRange.from, to: monthRange.to };
    setStatus('loading');
    setMessage('');
    try {
      if (tab === 'ALL') {
        const result = await api.localSchedule(localId, range);
        if (current !== seq.current) return;
        setItems(result.items);
      } else {
        const result = await api.localEvents(localId, range);
        if (current !== seq.current) return;
        setCanManage(result.canManage);
        setItems(
          result.items.map((e: LocalEvent) => ({
            source: 'LOCAL' as const,
            id: e.id,
            title: e.title,
            startsAt: e.startsAt,
            endsAt: e.endsAt,
            place: e.place,
            description: e.description,
            status: e.status,
            groupId: null,
            groupName: null,
          })),
        );
      }
      if (tab === 'ALL') {
        const local = await api.localEvents(localId, range);
        if (current !== seq.current) return;
        setCanManage(local.canManage);
      }
      setStatus('ready');
    } catch (error) {
      if (current !== seq.current) return;
      setMessage(errorMessage(error));
      setStatus('error');
    }
  }, [localId, tab, monthRange.from, monthRange.to]);

  useEffect(() => {
    if (gateLoading || gateMessage || !localId) return;
    void fetchList();
  }, [fetchList, gateLoading, gateMessage, localId]);

  const runAction = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setNotice('');
      try {
        await action();
        await fetchList();
        return true;
      } catch (error) {
        setNotice(errorMessage(error));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [fetchList],
  );

  const saveEditor = useCallback(async () => {
    if (!localId || !editor) return;
    const title = editor.title.trim();
    const startsAt = parseKstInput(editor.startsAt);
    const endsAt = editor.endsAt.trim() ? parseKstInput(editor.endsAt) : null;
    if (!title) return setNotice('제목을 입력해 주세요.');
    if (!startsAt) return setNotice('시작 일시를 달력에서 선택해 주세요.');
    if (editor.endsAt.trim() && !endsAt) return setNotice('종료 일시를 달력에서 선택해 주세요.');
    const payload = {
      title,
      startsAt,
      endsAt,
      place: editor.place.trim() || null,
      description: editor.description.trim() || null,
    };
    const ok = await runAction(() =>
      editor.id ? api.localEventUpdate(localId, editor.id, payload) : api.localEventCreate(localId, payload),
    );
    if (ok) setEditor(null);
  }, [editor, localId, runAction]);

  if (gateLoading) return <LoadingState />;
  if (gateMessage) {
    return (
      <View style={styles.gate}>
        <ErrorState message={gateMessage} onRetry={() => void loadLocal()} />
        <Pressable accessibilityRole="button" onPress={() => router.replace('/(app)/local')} style={styles.backLink}>
          <Text style={styles.linkLabel}>내 로컬으로</Text>
        </Pressable>
      </View>
    );
  }

  const groups: { key: string; label: string; items: ScheduleItem[] }[] = [];
  for (const item of items) {
    const p = item.startsAt ? kstParts(item.startsAt) : { key: 'none', label: '날짜 미정' };
    const last = groups[groups.length - 1];
    if (last && last.key === p.key) last.items.push(item);
    else groups.push({ key: p.key, label: p.label, items: [item] });
  }

  return (
    <View style={styles.screen}>
      <View style={styles.tabRow}>
        {(
          [
            { id: 'ALL', label: '전체 일정' },
            { id: 'LOCAL', label: '로컬 일정' },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.id}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === t.id }}
            onPress={() => setTab(t.id)}
            style={[styles.tab, tab === t.id && styles.tabOn]}
          >
            <Text style={[styles.tabLabel, tab === t.id && styles.tabLabelOn]}>{t.label}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" onPress={() => router.push('/(app)/local/notices')} style={styles.tab}>
          <Text style={styles.tabLabel}>공지</Text>
        </Pressable>
      </View>

    <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {canManage && !editor ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setEditor({ id: null, title: '', startsAt: '', endsAt: '', place: '', description: '' })}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryLabel}>로컬 일정 등록</Text>
        </Pressable>
      ) : null}

      {editor ? (
        <View style={styles.editor}>
          <Text style={styles.editorTitle}>{editor.id ? '로컬 일정 수정' : '로컬 일정 등록'}</Text>
          <View style={styles.actionRow}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void saveEditor()} style={styles.primaryButton}>
              <Text style={styles.primaryLabel}>저장</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setEditor(null)} style={styles.secondaryButton}>
              <Text style={styles.linkLabel}>취소</Text>
            </Pressable>
          </View>
          <TextInput
            accessibilityLabel="일정 제목"
            placeholder="제목"
            placeholderTextColor={LOCAL_COLORS.subtle}
            value={editor.title}
            onChangeText={(title) => setEditor({ ...editor, title })}
            style={styles.input}
          />
          <DateTextField
            label="시작 일시"
            mode="datetime"
            value={editor.startsAt}
            onChange={(startsAt) => setEditor({ ...editor, startsAt })}
          />
          <DateTextField
            label="종료 일시 (선택)"
            mode="datetime"
            optional
            value={editor.endsAt}
            onChange={(endsAt) => setEditor({ ...editor, endsAt })}
          />
          <TextInput
            accessibilityLabel="장소"
            placeholder="장소 (선택)"
            placeholderTextColor={LOCAL_COLORS.subtle}
            value={editor.place}
            onChangeText={(place) => setEditor({ ...editor, place })}
            style={styles.input}
          />
          <TextInput
            accessibilityLabel="설명"
            placeholder="설명 (선택)"
            placeholderTextColor={LOCAL_COLORS.subtle}
            value={editor.description}
            onChangeText={(description) => setEditor({ ...editor, description })}
            multiline
            style={[styles.input, styles.textarea]}
          />
        </View>
      ) : null}

      <View style={styles.monthRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="이전 달" onPress={() => setMonthOffset((v) => v - 1)} style={styles.secondaryButton}>
          <Text style={styles.linkLabel}>‹ 이전 달</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="이번 달로" onPress={() => setMonthOffset(0)}>
          <Text style={styles.monthLabel}>{monthRange.label}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="다음 달" onPress={() => setMonthOffset((v) => v + 1)} style={styles.secondaryButton}>
          <Text style={styles.linkLabel}>다음 달 ›</Text>
        </Pressable>
      </View>

      {notice ? <Text style={styles.errorText}>{notice}</Text> : null}
      {status === 'loading' && items.length === 0 ? <LoadingState /> : null}
      {status === 'error' ? <ErrorState message={message} onRetry={() => void fetchList()} /> : null}
      {status === 'ready' && items.length === 0 ? (
        <EmptyState title="이 달에 표시할 일정이 없습니다." description="이전 달·다음 달로 옮겨 볼 수 있습니다." />
      ) : null}

      {status !== 'error'
        ? groups.map((group) => (
            <View key={group.key} style={styles.dayGroup}>
              <Text style={styles.dayLabel}>{group.label}</Text>
              {group.items.map((item) => (
                <View key={item.source + ':' + item.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <Text style={styles.time}>{item.startsAt ? kstParts(item.startsAt).time : ''}</Text>
                    <Text style={[styles.sourceBadge, item.source === 'GATHERING' && styles.sourceGathering]}>
                      {item.source === 'LOCAL' ? '로컬' : '모임' + (item.groupName ? ' · ' + item.groupName : '')}
                    </Text>
                    {item.status === 'CANCELLED' ? <Text style={styles.cancelBadge}>취소</Text> : null}
                  </View>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  {item.place ? <Text style={styles.meta}>{item.place}</Text> : null}
                  {item.description ? <Text style={styles.meta}>{item.description}</Text> : null}
                  {canManage && item.source === 'LOCAL' && localId ? (
                    <View style={styles.actionRow}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() =>
                          setEditor({
                            id: item.id,
                            title: item.title,
                            startsAt: formatKstInput(item.startsAt),
                            endsAt: formatKstInput(item.endsAt),
                            place: item.place ?? '',
                            description: item.description ?? '',
                          })
                        }
                        style={styles.secondaryButton}
                      >
                        <Text style={styles.linkLabel}>수정</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => void runAction(() => api.localEventDelete(localId, item.id))}
                        style={styles.secondaryButton}
                      >
                        <Text style={styles.deleteLabel}>삭제</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          ))
        : null}
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LOCAL_COLORS.bg },
  flex: { flex: 1 },
  content: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 40, gap: 12 },
  gate: { flex: 1, justifyContent: 'center', padding: 16 },
  backLink: { alignSelf: 'center', padding: 12 },
  tabRow: { flexDirection: 'row', backgroundColor: LOCAL_COLORS.bg, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: LOCAL_COLORS.line },
  tabIndicator: { borderBottomWidth: 2, borderBottomColor: LOCAL_COLORS.navy },
  tab: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  tabOn: { borderBottomWidth: 2, borderBottomColor: LOCAL_COLORS.navy },
  tabLabel: { color: LOCAL_COLORS.subtle, fontWeight: '600' },
  tabLabelOn: { color: LOCAL_COLORS.navy },
  primaryButton: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 14, borderRadius: 10, justifyContent: 'center', backgroundColor: LOCAL_COLORS.navy },
  primaryLabel: { color: LOCAL_COLORS.paper, fontWeight: '700' },
  secondaryButton: { minHeight: 36, paddingHorizontal: 12, borderRadius: 8, justifyContent: 'center', borderWidth: 1, borderColor: LOCAL_COLORS.line, backgroundColor: LOCAL_COLORS.paper },
  linkLabel: { color: LOCAL_COLORS.navy, fontWeight: '600' },
  deleteLabel: { color: LOCAL_COLORS.errorChipInk, fontWeight: '600' },
  errorText: { color: LOCAL_COLORS.errorChipInk, fontSize: 13 },
  editor: { gap: 10, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: LOCAL_COLORS.line },
  editorTitle: { color: LOCAL_COLORS.navy, fontWeight: '700', fontSize: 16 },
  input: { minHeight: 44, borderWidth: 1, borderColor: LOCAL_COLORS.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, color: LOCAL_COLORS.ink, backgroundColor: LOCAL_COLORS.paper },
  textarea: { minHeight: 64, textAlignVertical: 'top' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  dayGroup: { gap: 8 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthLabel: { color: LOCAL_COLORS.navy, fontWeight: '700', fontSize: 16, padding: 8 },
  dayLabel: { color: LOCAL_COLORS.navy, fontWeight: '700' },
  card: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: LOCAL_COLORS.line, gap: 4 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  time: { color: LOCAL_COLORS.ink, fontWeight: '700' },
  sourceBadge: { color: LOCAL_COLORS.teal, backgroundColor: LOCAL_COLORS.green, fontSize: 11, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  sourceGathering: { color: LOCAL_COLORS.navy, backgroundColor: LOCAL_COLORS.chipSelectedBg },
  cancelBadge: { color: LOCAL_COLORS.errorChipInk, backgroundColor: LOCAL_COLORS.errorChipBg, fontSize: 11, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  cardTitle: { color: LOCAL_COLORS.ink, fontSize: 15, fontWeight: '700' },
  meta: { color: LOCAL_COLORS.subtle, fontSize: 13 },
});
