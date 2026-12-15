import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError, api, type LocalMemberSearchItem, type LocalSmsBatchSummary, type LocalSmsPreview } from '../../api/client';
import { Button, EmptyState, ErrorState, LoadingState, Notice } from '../../design/ui';
import { formatMemberSearchIdentity } from './local-handover';
import { MEMBER_BOOK_COLORS } from './member-book';

export type SmsTargetType = 'ALL' | 'YB' | 'OB' | 'SELECTED';

const TARGET_LABEL: Record<SmsTargetType, string> = {
  ALL: '전체',
  YB: '현역',
  OB: '특우',
  SELECTED: '개별 선택',
};

const TARGETS: SmsTargetType[] = ['ALL', 'YB', 'OB', 'SELECTED'];

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '요청을 처리하지 못했습니다.';
}

function formatDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(kst.getUTCDate()).padStart(2, '0');
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mi = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${kst.getUTCFullYear()}.${mm}.${dd} ${hh}:${mi}`;
}

type Props = { localId: string };

export function LocalSmsPane({ localId }: Props) {
  const [targetType, setTargetType] = useState<SmsTargetType>('ALL');
  const [body, setBody] = useState('');
  const [scheduledAtText, setScheduledAtText] = useState('');
  const [preview, setPreview] = useState<LocalSmsPreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [recordBusy, setRecordBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [batches, setBatches] = useState<LocalSmsBatchSummary[]>([]);
  const [listStatus, setListStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [listMessage, setListMessage] = useState('');

  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState<LocalMemberSearchItem[]>([]);
  const [memberSearchStatus, setMemberSearchStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const seq = useRef(0);

  const charCount = [...body].length;

  const fetchBatches = useCallback(async () => {
    const current = ++seq.current;
    setListStatus('loading');
    setListMessage('');
    try {
      const result = await api.localSmsBatches(localId);
      if (current !== seq.current) return;
      setBatches(result.items);
      setListStatus('ready');
    } catch (error) {
      if (current !== seq.current) return;
      setListMessage(errorMessage(error));
      setListStatus('error');
    }
  }, [localId]);

  useEffect(() => {
    void fetchBatches();
  }, [fetchBatches]);

  const runMemberSearch = useCallback(async () => {
    const q = memberQuery.trim();
    if (q.length < 1) {
      setMemberResults([]);
      setMemberSearchStatus('idle');
      return;
    }
    setMemberSearchStatus('loading');
    try {
      const result = await api.searchLocalMembers(localId, { q, field: 'name', class: 'all', limit: 20 });
      setMemberResults(result.items);
      setMemberSearchStatus('ready');
    } catch {
      setMemberResults([]);
      setMemberSearchStatus('ready');
    }
  }, [localId, memberQuery]);

  const parseScheduledAt = useCallback((): string | null | undefined => {
    const t = scheduledAtText.trim();
    if (!t) return undefined;
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(t);
    if (!m) return null;
    const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+09:00`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }, [scheduledAtText]);

  const buildPayload = useCallback(() => {
    const trimmed = body.trim();
    return {
      body: trimmed,
      targetType,
      ...(targetType === 'SELECTED' ? { memberProfileIds: selectedIds } : {}),
    };
  }, [body, selectedIds, targetType]);

  const runPreview = useCallback(async () => {
    setPreviewBusy(true);
    setNotice('');
    try {
      const result = await api.localSmsPreview(localId, buildPayload());
      setPreview(result);
    } catch (error) {
      setPreview(null);
      setNotice(errorMessage(error));
    } finally {
      setPreviewBusy(false);
    }
  }, [buildPayload, localId]);

  const recordBatch = useCallback(async () => {
    setRecordBusy(true);
    setNotice('');
    try {
      const scheduledAt = parseScheduledAt();
      if (scheduledAt === null) {
        setNotice('예약 시각은 YYYY-MM-DD HH:mm 형식으로 입력해 주세요.');
        return;
      }
      const result = await api.localSmsBatchCreate(localId, {
        ...buildPayload(),
        ...(scheduledAt ? { scheduledAt } : {}),
      });
      setNotice(result.deliveryDisabledNotice);
      setPreview(null);
      await fetchBatches();
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setRecordBusy(false);
    }
  }, [buildPayload, fetchBatches, localId, parseScheduledAt]);

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setPreview(null);
  };

  return (
    <FlatList
      data={batches}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={styles.headerBlock}>
          <Notice>
            실제 문자 발송은 비활성 상태입니다(업체 연동·승인 후 사용).
          </Notice>
          <Text style={styles.sectionTitle}>대상</Text>
          <View style={styles.chipRow}>
            {TARGETS.map((t) => (
              <Pressable
                key={t}
                accessibilityRole="button"
                accessibilityState={{ selected: targetType === t }}
                onPress={() => {
                  setTargetType(t);
                  setPreview(null);
                }}
                style={[styles.chip, targetType === t ? styles.chipOn : null]}
              >
                <Text style={[styles.chipLabel, targetType === t ? styles.chipLabelOn : null]}>{TARGET_LABEL[t]}</Text>
              </Pressable>
            ))}
          </View>
          {targetType === 'SELECTED' ? (
            <View style={styles.card}>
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
              {selectedIds.length > 0 ? (
                <Text style={styles.hint}>선택 {selectedIds.length}명</Text>
              ) : null}
              {memberResults.map((m) => {
                const selected = selectedIds.includes(m.id);
                return (
                  <Pressable
                    key={m.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => toggleSelected(m.id)}
                    style={[styles.memberHit, selected ? styles.memberHitSelected : null]}
                  >
                    <Text style={styles.memberHitName}>{m.name}</Text>
                    {formatMemberSearchIdentity(m) ? (
                      <Text style={styles.memberHitHint}>{formatMemberSearchIdentity(m)}</Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <Text style={styles.sectionTitle}>내용</Text>
          <TextInput
            accessibilityLabel="문자 내용"
            placeholder="내용을 입력하세요"
            value={body}
            onChangeText={(text) => {
              setBody(text);
              setPreview(null);
            }}
            style={[styles.input, styles.bodyInput]}
            multiline
            maxLength={2000}
          />
          <Text style={styles.hint}>글자 수 {charCount}</Text>

          <TextInput
            accessibilityLabel="예약 시각(선택)"
            placeholder="예약 시각(선택) YYYY-MM-DD HH:mm"
            value={scheduledAtText}
            onChangeText={setScheduledAtText}
            style={styles.input}
            autoCapitalize="none"
          />
          <Text style={styles.hint}>예약은 기록만 되며 자동 발송되지 않습니다.</Text>

          <View style={styles.actionRow}>
            <Button label="미리보기" variant="secondary" disabled={previewBusy || !body.trim()} onPress={() => void runPreview()} />
            <Button label="기록하기" disabled={recordBusy || !body.trim()} onPress={() => void recordBatch()} />
          </View>

          {previewBusy ? <ActivityIndicator color={MEMBER_BOOK_COLORS.navy} /> : null}
          {preview ? (
            <View style={styles.card}>
              <Text style={styles.previewTitle}>미리보기</Text>
              <Text style={styles.previewLine}>대상 {preview.targetCount}명</Text>
              <Text style={styles.previewLine}>수신 동의 {preview.consentedCount}명</Text>
              <Text style={styles.previewLine}>동의 없음 제외 {preview.excludedNoConsentCount}명</Text>
              <Text style={styles.previewLine}>번호 없음 제외 {preview.excludedNoPhoneCount}명</Text>
              <Text style={styles.previewLine}>
                예상 비용 {preview.estimatedCostKrw != null ? `${preview.estimatedCostKrw}원` : preview.costNote}
              </Text>
              <Text style={styles.previewLine}>
                {preview.messageKind} · {preview.byteCount}바이트 · 제공 {preview.providerStatus === 'mock' ? 'mock' : '비활성'}
              </Text>
              <Text style={styles.costHint}>문자 비용은 별도 청구, 단가 미정</Text>
            </View>
          ) : null}

          {notice ? <Notice>{notice}</Notice> : null}

          <Text style={styles.sectionTitle}>발송 이력</Text>
          {listStatus === 'loading' ? <LoadingState /> : null}
          {listStatus === 'error' ? <ErrorState message={listMessage} onRetry={() => void fetchBatches()} /> : null}
        </View>
      }
      ListEmptyComponent={
        listStatus === 'ready' ? <EmptyState title="기록된 문자 이력이 없습니다." /> : null
      }
      renderItem={({ item }) => (
        <View style={styles.batchRow}>
          <Text style={styles.batchMeta}>{formatDate(item.createdAt)} · {TARGET_LABEL[item.targetType as SmsTargetType] ?? item.targetType}</Text>
          <Text style={styles.batchBody} numberOfLines={2}>{item.body}</Text>
          <Text style={styles.batchStats}>
            대상 {item.recipientCount} · 동의 제외 {item.excludedNoConsentCount} · 번호 제외 {item.excludedNoPhoneCount} · {item.status}{item.scheduledAt ? ` · 예약 ${formatDate(item.scheduledAt)}` : ''}
          </Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  headerBlock: { gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: MEMBER_BOOK_COLORS.navy, marginTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: MEMBER_BOOK_COLORS.line,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipOn: { backgroundColor: MEMBER_BOOK_COLORS.navy, borderColor: MEMBER_BOOK_COLORS.navy },
  chipLabel: { color: MEMBER_BOOK_COLORS.navy, fontSize: 13 },
  chipLabelOn: { color: MEMBER_BOOK_COLORS.paper },
  card: {
    borderWidth: 1,
    borderColor: MEMBER_BOOK_COLORS.line,
    borderRadius: 8,
    padding: 12,
    gap: 8,
    backgroundColor: MEMBER_BOOK_COLORS.paper,
  },
  input: {
    borderWidth: 1,
    borderColor: MEMBER_BOOK_COLORS.line,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 15,
    color: MEMBER_BOOK_COLORS.ink,
    backgroundColor: '#fff',
  },
  bodyInput: { minHeight: 120, textAlignVertical: 'top' },
  hint: { fontSize: 12, color: MEMBER_BOOK_COLORS.subtle },
  actionRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  previewTitle: { fontWeight: '700', color: MEMBER_BOOK_COLORS.navy },
  previewLine: { fontSize: 14, color: MEMBER_BOOK_COLORS.ink },
  costHint: { fontSize: 12, color: MEMBER_BOOK_COLORS.subtle },
  batchRow: {
    borderTopWidth: 1,
    borderTopColor: MEMBER_BOOK_COLORS.line,
    paddingVertical: 12,
    gap: 4,
  },
  batchMeta: { fontSize: 12, color: MEMBER_BOOK_COLORS.subtle },
  batchBody: { fontSize: 15, color: MEMBER_BOOK_COLORS.ink },
  batchStats: { fontSize: 12, color: MEMBER_BOOK_COLORS.subtle },
  memberHit: {
    borderWidth: 1,
    borderColor: MEMBER_BOOK_COLORS.line,
    borderRadius: 8,
    padding: 10,
    gap: 2,
  },
  memberHitSelected: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: '#eef2f8' },
  memberHitName: { fontWeight: '600', color: MEMBER_BOOK_COLORS.ink },
  memberHitHint: { fontSize: 12, color: MEMBER_BOOK_COLORS.subtle },
});