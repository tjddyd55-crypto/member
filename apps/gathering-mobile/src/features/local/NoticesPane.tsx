import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ApiError, api } from '../../api/client';
import { EmptyState, ErrorState, LoadingState } from '../../design/ui';
import { LOCAL_COLORS } from './local-tokens';
import { resolveLocalScreenView } from './state';

export type NoticeAudience = 'ALL' | 'YB' | 'OB';

export type LocalNotice = {
  id: string;
  title: string;
  body: string | null;
  status: 'DRAFT' | 'PUBLISHED' | string;
  audience: NoticeAudience;
  pinned: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const AUDIENCE_LABEL: Record<NoticeAudience, string> = { ALL: '전체', YB: '현역', OB: '특우' };
const AUDIENCES: NoticeAudience[] = ['ALL', 'YB', 'OB'];

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '공지를 불러오지 못했습니다.';
}

function formatDate(value: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(kst.getUTCDate()).padStart(2, '0');
  return kst.getUTCFullYear() + '.' + mm + '.' + dd;
}

type EditorState = { id: string | null; title: string; body: string; audience: NoticeAudience; pinned: boolean };

export function NoticesPane() {
  const [localId, setLocalId] = useState<string | null>(null);
  const [gateMessage, setGateMessage] = useState<string | null>(null);
  const [gateLoading, setGateLoading] = useState(true);

  const [items, setItems] = useState<LocalNotice[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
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
        setGateMessage('승인된 로컬 회원만 공지를 볼 수 있습니다.');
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

  const fetchList = useCallback(async () => {
    if (!localId) return;
    const current = ++seq.current;
    setStatus('loading');
    setMessage('');
    try {
      const result = await api.localNotices(localId);
      if (current !== seq.current) return;
      setItems(result.items);
      setCanManage(result.canManage);
      setStatus('ready');
    } catch (error) {
      if (current !== seq.current) return;
      setMessage(errorMessage(error));
      setStatus('error');
    }
  }, [localId]);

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
    if (!title) {
      setNotice('제목을 입력해 주세요.');
      return;
    }
    const payload = { title, body: editor.body.trim() || null, audience: editor.audience, pinned: editor.pinned };
    const ok = await runAction(() =>
      editor.id ? api.localNoticeUpdate(localId, editor.id, payload) : api.localNoticeCreate(localId, payload),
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

  const editorView = editor ? (
    <View style={styles.editor}>
      <Text style={styles.editorTitle}>{editor.id ? '공지 수정' : '새 공지'}</Text>
      <TextInput
        accessibilityLabel="공지 제목"
        placeholder="제목"
        placeholderTextColor={LOCAL_COLORS.subtle}
        value={editor.title}
        onChangeText={(title) => setEditor({ ...editor, title })}
        style={styles.input}
      />
      <TextInput
        accessibilityLabel="공지 본문"
        placeholder="본문"
        placeholderTextColor={LOCAL_COLORS.subtle}
        value={editor.body}
        onChangeText={(body) => setEditor({ ...editor, body })}
        multiline
        style={[styles.input, styles.textarea]}
      />
      <View style={styles.chipRow}>
        <Text style={styles.chipCaption}>대상</Text>
        {AUDIENCES.map((a) => (
          <Pressable
            key={a}
            accessibilityRole="button"
            accessibilityState={{ selected: editor.audience === a }}
            onPress={() => setEditor({ ...editor, audience: a })}
            style={[styles.chip, editor.audience === a && styles.chipOn]}
          >
            <Text style={[styles.chipLabel, editor.audience === a && styles.chipLabelOn]}>{AUDIENCE_LABEL[a]}</Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: editor.pinned }}
          onPress={() => setEditor({ ...editor, pinned: !editor.pinned })}
          style={[styles.chip, editor.pinned && styles.chipOn]}
        >
          <Text style={[styles.chipLabel, editor.pinned && styles.chipLabelOn]}>상단 고정</Text>
        </Pressable>
      </View>
      <View style={styles.actionRow}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void saveEditor()} style={styles.primaryButton}>
          <Text style={styles.primaryLabel}>{editor.id ? '저장' : '초안 저장'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setEditor(null)} style={styles.secondaryButton}>
          <Text style={styles.linkLabel}>취소</Text>
        </Pressable>
      </View>
    </View>
  ) : null;

  const header = (
    <View style={styles.listHeader}>
      {canManage && !editor ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setEditor({ id: null, title: '', body: '', audience: 'ALL', pinned: false })}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryLabel}>새 공지 작성</Text>
        </Pressable>
      ) : null}
      {editorView}
      {notice ? <Text style={styles.errorText}>{notice}</Text> : null}
      {status === 'loading' && items.length === 0 ? <LoadingState /> : null}
      {status === 'error' ? <ErrorState message={message} onRetry={() => void fetchList()} /> : null}
    </View>
  );

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={status === 'error' ? [] : items}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={header}
      ListEmptyComponent={
        status === 'ready' ? <EmptyState title="등록된 공지가 없습니다." description="새 공지가 게시되면 이곳에 표시됩니다." /> : null
      }
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) => {
        const expanded = expandedId === item.id;
        return (
          <View style={styles.card}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => setExpandedId(expanded ? null : item.id)}
            >
              <View style={styles.cardTop}>
                {item.pinned ? <Text style={styles.pinBadge}>고정</Text> : null}
                {item.audience !== 'ALL' || canManage ? (
                  <Text style={styles.audienceBadge}>{AUDIENCE_LABEL[item.audience]}</Text>
                ) : null}
                {canManage && item.status !== 'PUBLISHED' ? <Text style={styles.draftBadge}>초안</Text> : null}
                <Text style={styles.date}>{formatDate(item.publishedAt ?? item.createdAt)}</Text>
              </View>
              <Text style={styles.cardTitle}>{item.title}</Text>
            </Pressable>
            {expanded && item.body ? <Text style={styles.body}>{item.body}</Text> : null}
            {expanded && canManage && localId ? (
              <View style={styles.actionRow}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() =>
                    setEditor({
                      id: item.id,
                      title: item.title,
                      body: item.body ?? '',
                      audience: item.audience,
                      pinned: item.pinned,
                    })
                  }
                  style={styles.secondaryButton}
                >
                  <Text style={styles.linkLabel}>수정</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() =>
                    void runAction(() =>
                      item.status === 'PUBLISHED'
                        ? api.localNoticeUnpublish(localId, item.id)
                        : api.localNoticePublish(localId, item.id),
                    )
                  }
                  style={styles.secondaryButton}
                >
                  <Text style={styles.linkLabel}>{item.status === 'PUBLISHED' ? '게시 취소' : '게시'}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void runAction(() => api.localNoticeDelete(localId, item.id))}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.deleteLabel}>삭제</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LOCAL_COLORS.bg },
  content: { padding: 16, paddingBottom: 40 },
  gate: { flex: 1, justifyContent: 'center', padding: 16 },
  backLink: { alignSelf: 'center', padding: 12 },
  listHeader: { gap: 10, marginBottom: 10 },
  editor: { backgroundColor: LOCAL_COLORS.paper, borderRadius: 12, padding: 14, gap: 10, borderWidth: 1, borderColor: LOCAL_COLORS.line },
  editorTitle: { color: LOCAL_COLORS.navy, fontWeight: '700', fontSize: 16 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: LOCAL_COLORS.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: LOCAL_COLORS.ink,
    backgroundColor: LOCAL_COLORS.paper,
  },
  textarea: { minHeight: 120, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  chipCaption: { color: LOCAL_COLORS.subtle, marginRight: 4 },
  chip: { paddingHorizontal: 12, minHeight: 36, justifyContent: 'center', borderRadius: 18, backgroundColor: LOCAL_COLORS.chipMutedBg },
  chipOn: { backgroundColor: LOCAL_COLORS.navy },
  chipLabel: { color: LOCAL_COLORS.ink },
  chipLabelOn: { color: LOCAL_COLORS.paper, fontWeight: '600' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  primaryButton: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 14, borderRadius: 10, justifyContent: 'center', backgroundColor: LOCAL_COLORS.navy },
  primaryLabel: { color: LOCAL_COLORS.paper, fontWeight: '700' },
  secondaryButton: { minHeight: 36, paddingHorizontal: 12, borderRadius: 8, justifyContent: 'center', borderWidth: 1, borderColor: LOCAL_COLORS.line, backgroundColor: LOCAL_COLORS.paper },
  linkLabel: { color: LOCAL_COLORS.navy, fontWeight: '600' },
  deleteLabel: { color: LOCAL_COLORS.errorChipInk, fontWeight: '600' },
  errorText: { color: LOCAL_COLORS.errorChipInk, fontSize: 13 },
  card: { backgroundColor: LOCAL_COLORS.paper, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: LOCAL_COLORS.line },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  pinBadge: { color: LOCAL_COLORS.warningChipInk, backgroundColor: LOCAL_COLORS.warningChipBg, fontSize: 11, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  audienceBadge: { color: LOCAL_COLORS.teal, backgroundColor: LOCAL_COLORS.green, fontSize: 11, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  draftBadge: { color: LOCAL_COLORS.subtle, backgroundColor: LOCAL_COLORS.chipMutedBg, fontSize: 11, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  date: { marginLeft: 'auto', color: LOCAL_COLORS.subtle, fontSize: 12 },
  cardTitle: { color: LOCAL_COLORS.ink, fontSize: 15, fontWeight: '700' },
  body: { color: LOCAL_COLORS.ink, lineHeight: 20, marginTop: 8 },
});
