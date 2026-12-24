import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import type {
  GatheringFinanceEntryEvent,
  GatheringFinanceSummary,
  GatheringMemberView,
} from '@member/contracts';
import { api } from '../../api/client';
import { DateTimeField } from '../../design/pickers';
import {
  Body,
  Button,
  EmptyState,
  LoadingState,
  Notice,
  Screen,
  TextField,
} from '../../design/ui';
import { useAppAlert } from '../../design/dialog';
import { useToast } from '../../design/toast';
import { theme } from '../../theme';
import { paidAtFromCalendarDate } from '../forms/values';
import { canOpenMediaPicker } from '../media/picker-access';
import { prepareAsset, putPreparedFile } from '../media/prepare';
import { formatAmountInput, parseAmountInput } from './amount';
import { duesEntryNotice } from './ledger-view';
import { fileName, receiptMime } from './receipt-mime';
import {
  sponsorshipDraftToBody,
  sponsorshipViewToDraft,
  sponsorshipContentFromDraft,
  sponsorshipContentToFields,
  type SponsorshipDraft,
} from './sponsorship-form';
import { SponsorshipProviderPickerSheet } from './SponsorshipProviderPickerSheet';
import { ProgressBar } from '../../design/ProgressBar';
import { EventPickerField } from './EventPickerField';
import { financeColors } from './financeTheme';

export type EntrySegment = 'income' | 'expense' | 'sponsorship';


type PendingAttachment = {
  uri: string;
  mimeType: string;
  sizeBytes: number;
  originalName?: string;
};

export function EntryFormScreen({
  groupId,
  initialSegment,
  initialEventId,
  sponsorshipId,
  lockEventContext = false,
}: {
  groupId: string;
  initialSegment: EntrySegment;
  initialEventId?: string | null;
  sponsorshipId?: string;
  lockEventContext?: boolean;
}) {
  const toast = useToast();
  const { alert, dialog } = useAppAlert();
  const editingSponsorship = Boolean(sponsorshipId);
  const [segment, setSegment] = useState<EntrySegment>(initialSegment);
  const [summary, setSummary] = useState<GatheringFinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [txnLabel, setTxnLabel] = useState('');
  const [txnAmount, setTxnAmount] = useState('');
  const [txnNote, setTxnNote] = useState('');
  const [txnPaidOn, setTxnPaidOn] = useState(() => new Date());
  const [txnEventId, setTxnEventId] = useState<string | null>(null);
  const [txnRelatedMember, setTxnRelatedMember] = useState<GatheringMemberView | null>(null);
  const [memberPickerFor, setMemberPickerFor] = useState<'provider' | 'related' | null>(null);
  const [members, setMembers] = useState<GatheringMemberView[]>([]);
  const [entryEvents, setEntryEvents] = useState<GatheringFinanceEntryEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState('');

  const [sponsorDraft, setSponsorDraft] = useState<SponsorshipDraft>(() => ({
    kind: 'CHANJO',
    title: '',
    description: '',
    note: '',
    quantity: '',
    valueAmount: '',
    providerMembershipId: null,
    providerName: '',
    occurredOn: new Date(),
    eventId: null,
  }));
  /** 제공자 입력칸에 보이는 이름 (직접 입력 또는 선택한 회원 이름) */
  const [providerText, setProviderText] = useState('');
  /** 찬조·협찬 '내용 또는 금액' 입력칸 원문 */
  const [sponsorContent, setSponsorContent] = useState('');
  /** 수정 화면에서 불러온 원래 '내용 또는 금액' (바꾸지 않았으면 기존 내용·금액·수량 유지) */
  const sponsorContentInitialRef = useRef('');
  const sponsorDraftRef = useRef(sponsorDraft);
  sponsorDraftRef.current = sponsorDraft;
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [uploadProgress, setUploadProgress] = useState<{
    index: number;
    count: number;
    percent: number;
  } | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await api.finance(groupId);
      setSummary(result);
      if (sponsorshipId) {
        const page = await api.yearSponsorships(groupId, result.year);
        const row = page.items.find((item) => item.id === sponsorshipId);
        if (!row) {
          setLoadError('찬조·협찬 기록을 찾을 수 없습니다.');
          return;
        }
        setSponsorDraft(sponsorshipViewToDraft(row));
        setProviderText(row.providerName ?? '');
        const content = sponsorshipContentFromDraft(sponsorshipViewToDraft(row));
        sponsorContentInitialRef.current = content;
        setSponsorContent(content);
        setSegment('sponsorship');
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '회계 정보를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [groupId, sponsorshipId]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (!initialEventId) return;
    setTxnEventId(initialEventId);
    setSponsorDraft((prev) => ({ ...prev, eventId: initialEventId }));
  }, [initialEventId]);

  useEffect(() => {
    if (lockEventContext && initialEventId) {
      setTxnEventId(initialEventId);
      setSponsorDraft((prev) => ({ ...prev, eventId: initialEventId }));
    }
  }, [segment, lockEventContext, initialEventId]);

  useEffect(() => {
    void api.members(groupId).then((res) => {
      setMembers(res.items);
      setProviderText((prev) => {
        if (prev) return prev;
        const id = sponsorDraftRef.current.providerMembershipId;
        return id ? (res.items.find((m) => m.membershipId === id)?.displayName ?? '') : prev;
      });
    });
  }, [groupId]);

  const loadEntryEvents = useCallback(async () => {
    if (lockEventContext) {
      if (!initialEventId) return;
      setEventsLoading(true);
      setEventsError('');
      try {
        const page = await api.financeEntryEvents(groupId);
        setEntryEvents(page.items);
        if (!page.items.some((item) => item.id === initialEventId)) {
          const detail = await api.event(groupId, initialEventId);
          setEntryEvents((prev) => [
            { id: detail.id, title: detail.title, startsAt: detail.startsAt, status: detail.status },
            ...prev,
          ]);
        }
      } catch (error) {
        setEventsError(error instanceof Error ? error.message : '행사 정보를 불러오지 못했습니다.');
      } finally {
        setEventsLoading(false);
      }
      return;
    }
    setEventsLoading(true);
    setEventsError('');
    try {
      const page = await api.financeEntryEvents(groupId);
      setEntryEvents(page.items);
    } catch (error) {
      setEventsError(error instanceof Error ? error.message : '일정 목록을 불러오지 못했습니다.');
    } finally {
      setEventsLoading(false);
    }
  }, [groupId, initialEventId, lockEventContext]);

  useEffect(() => {
    if (loading || loadError || !summary) return;
    void loadEntryEvents();
  }, [loadEntryEvents, loadError, loading, summary]);

  const yearClosed = summary?.status === 'CLOSED';
  const financeYear = summary?.year;

  const duesHint = useMemo(
    () => (segment === 'income' ? duesEntryNotice(txnLabel.trim()) : null),
    [segment, txnLabel],
  );

  const pickAttachments = async () => {
    try {
      const canOpen = await canOpenMediaPicker(Platform.OS, ImagePicker.requestMediaLibraryPermissionsAsync);
      if (!canOpen) throw new Error('사진 접근을 허용해 주세요.');
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 1,
      });
      if (picked.canceled) return;
      const next: PendingAttachment[] = [];
      for (const asset of picked.assets) {
        const prepared = await prepareAsset(asset);
        next.push({
          uri: prepared.uri,
          mimeType: prepared.mimeType,
          sizeBytes: prepared.sizeBytes,
          originalName: prepared.originalName,
        });
      }
      setPendingAttachments((prev) => [...prev, ...next]);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '사진을 선택하지 못했습니다.');
    }
  };

  const pickAttachmentFiles = async () => {
    try {
      const picked = await File.pickFileAsync().catch(() => null);
      if (!picked) return;
      const files = (Array.isArray(picked) ? picked : [picked]).map((item) => {
        const file = new File(item.uri);
        return {
          uri: file.uri,
          mimeType: receiptMime(file),
          sizeBytes: file.size,
          originalName: file.name || fileName(file.uri),
        };
      });
      setPendingAttachments((prev) => [...prev, ...files]);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '파일을 선택하지 못했습니다.');
    }
  };

  const uploadSponsorshipAttachments = async (sponsorshipId: string) => {
    if (pendingAttachments.length === 0) return { failed: 0 };
    let failed = 0;
    for (const [index, file] of pendingAttachments.entries()) {
      setUploadProgress({ index: index + 1, count: pendingAttachments.length, percent: 0 });
      try {
        if (!file.sizeBytes) throw new Error('파일 크기를 확인하지 못했습니다.');
        const created = await api.createSponsorshipAttachmentUploads(groupId, sponsorshipId, [
          { mimeType: file.mimeType, sizeBytes: file.sizeBytes, originalName: file.originalName },
        ]);
        const target = created.items[0];
        if (!target) throw new Error('업로드 주소를 받지 못했습니다.');
        await putPreparedFile(file.uri, target.uploadUrl, target.headers, (loaded, total) =>
          setUploadProgress({
            index: index + 1,
            count: pendingAttachments.length,
            percent: total > 0 ? Math.max(0, Math.min(99, Math.round((loaded / total) * 100))) : 0,
          }),
        );
        await api.completeSponsorshipAttachment(groupId, sponsorshipId, target.id, file.sizeBytes);
        setUploadProgress({ index: index + 1, count: pendingAttachments.length, percent: 100 });
      } catch {
        failed += 1;
      }
    }
    setUploadProgress(null);
    return { failed };
  };

  const saveTransaction = async () => {
    if (savingRef.current) return;
    setFormError('');
    if (!financeYear) {
      setFormError('회계 연도를 확인하지 못했습니다.');
      return;
    }
  if (!txnLabel.trim() || txnLabel.trim().length > 80) {
      setFormError('항목명은 1~80자로 입력해 주세요.');
      return;
    }
    const parsed = parseAmountInput(txnAmount);
    if (!parsed || !Number.isSafeInteger(parsed) || parsed <= 0) {
      setFormError('금액은 1원 이상의 정수로 입력해 주세요.');
      return;
    }
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const direction = segment === 'income' ? 'INCOME' : 'EXPENSE';
      const body: Record<string, unknown> = {
        direction,
        label: txnLabel.trim(),
        amountWon: parsed,
        paidAt: paidAtFromCalendarDate(txnPaidOn),
        note: txnNote.trim() || null,
      };
      if (txnRelatedMember) body.relatedMembershipId = txnRelatedMember.membershipId;
      const eventId = lockEventContext && initialEventId ? initialEventId : txnEventId;
      if (eventId) {
        await api.createTransaction(groupId, eventId, body);
      } else {
        await api.createGeneralTransaction(groupId, { ...body, year: financeYear });
      }
      toast('저장되었습니다.');
      router.back();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '거래를 저장하지 못했습니다.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveSponsorship = async () => {
    if (savingRef.current) return;
    setFormError('');
    if (!financeYear) {
      setFormError('회계 연도를 확인하지 못했습니다.');
      return;
    }
    const unchanged = editingSponsorship && sponsorContent.trim() === sponsorContentInitialRef.current.trim();
    const content = sponsorshipContentToFields(sponsorContent);
    const draft: SponsorshipDraft = {
      ...sponsorDraft,
      description: unchanged ? sponsorDraft.description : content.description,
      valueAmount: unchanged ? sponsorDraft.valueAmount : content.valueAmount,
      eventId: lockEventContext && initialEventId ? initialEventId : sponsorDraft.eventId,
      // 회원을 골랐으면 회원 연결, 아니면 입력칸의 이름을 직접 입력 제공자로 저장
      providerMembershipId: sponsorDraft.providerMembershipId,
      providerName: sponsorDraft.providerMembershipId ? '' : providerText,
    };
    const built = sponsorshipDraftToBody(draft);
    if (!built.ok) {
      setFormError(built.message);
      return;
    }
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const savedId = sponsorshipId
        ? (await api.updateSponsorship(groupId, sponsorshipId, built.body)).id
        : (await api.createSponsorship(groupId, financeYear, built.body)).id;
      const upload = await uploadSponsorshipAttachments(savedId);
      if (upload.failed > 0) {
        toast('저장되었으나 일부 증빙을 올리지 못했습니다.');
      } else {
        toast('저장되었습니다.');
      }
      router.back();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '찬조·협찬을 저장하지 못했습니다.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const removeSponsorship = () => {
    if (!sponsorshipId || savingRef.current) return;
    alert('이 찬조·협찬 기록을 삭제할까요?', undefined, [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => {
          if (savingRef.current) return;
          savingRef.current = true;
          setSaving(true);
          void api
            .deleteSponsorship(groupId, sponsorshipId)
            .then(() => {
              toast('삭제되었습니다.');
              router.back();
            })
            .catch((error: unknown) =>
              setFormError(error instanceof Error ? error.message : '삭제하지 못했습니다.'),
            )
            .finally(() => {
              savingRef.current = false;
              setSaving(false);
            });
        },
      },
    ]);
  };

  if (loading) {
    return (
      <Screen>
        <LoadingState />
        {dialog}
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen>
        <EmptyState title={loadError} />
        <Button label="다시 시도" onPress={() => void loadSummary()} />
        {dialog}
      </Screen>
    );
  }

  if (yearClosed) {
    return (
      <Screen scroll>
        <Text style={styles.title}>{editingSponsorship ? '찬조·협찬 수정' : '내역 추가'}</Text>
        <Notice>
          {editingSponsorship
            ? '마감된 회계연도의 기록은 수정·삭제할 수 없습니다.'
            : '마감된 회계 연도에는 새 내역을 등록할 수 없습니다.'}
        </Notice>
        <Button label="돌아가기" variant="text" onPress={() => router.back()} />
        {dialog}
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <Text style={styles.title}>{editingSponsorship ? '찬조·협찬 수정' : '내역 추가'}</Text>
      {editingSponsorship ? null : (
      <View style={styles.segmentRow}>
        {(
          [
            ['income', '수입'],
            ['expense', '지출'],
            ['sponsorship', '찬조·협찬'],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            style={[styles.segment, segment === key ? styles.segmentActive : null]}
            onPress={() => {
              setSegment(key);
              setFormError('');
            }}
          >
            <Text style={[styles.segmentLabel, segment === key ? styles.segmentLabelActive : null]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      )}

      {segment !== 'sponsorship' ? (
        <View style={styles.stack}>
          <DateTimeField label="거래 날짜" mode="date" value={txnPaidOn} onChange={setTxnPaidOn} />
          <TextField label="항목명" value={txnLabel} onChangeText={setTxnLabel} maxLength={80} />
          <TextField
            label="금액(원)"
            value={formatAmountInput(txnAmount)}
            onChangeText={(raw) => setTxnAmount(formatAmountInput(raw))}
            keyboardType="number-pad"
          />
          {lockEventContext ? null : (
            <EventPickerField
              events={entryEvents}
              loading={eventsLoading}
              error={eventsError}
              selectedId={txnEventId}
              onSelect={setTxnEventId}
              onRetry={() => void loadEntryEvents()}
            />
          )}
          <Body>관련 회원 (선택)</Body>
          <View style={styles.row}>
            <Button
              label={txnRelatedMember ? txnRelatedMember.displayName : '회원 선택'}
              variant="secondary"
              onPress={() => setMemberPickerFor('related')}
            />
            {txnRelatedMember ? (
              <Button label="선택 해제" variant="text" onPress={() => setTxnRelatedMember(null)} />
            ) : null}
          </View>
          <TextField label="비고" value={txnNote} onChangeText={setTxnNote} multiline maxLength={500} />
          {duesHint ? <Notice>{duesHint}</Notice> : null}
          <Button label="저장" loading={saving} onPress={() => void saveTransaction()} />
        </View>
      ) : (
        <View style={styles.stack}>
          <DateTimeField
            label="날짜"
            mode="date"
            value={sponsorDraft.occurredOn}
            onChange={(next) => setSponsorDraft((prev) => ({ ...prev, occurredOn: next }))}
          />
          <Body>제공자</Body>
          <View style={styles.providerRow}>
            <TextInput
              accessibilityLabel="제공자"
              placeholder="이름 직접 입력 또는 회원 선택"
              placeholderTextColor={financeColors.metaLight}
              value={providerText}
              onChangeText={(value) => {
                // 직접 고치면 회원 연결을 풀고 입력한 이름으로 저장한다
                setProviderText(value);
                setSponsorDraft((prev) => ({ ...prev, providerMembershipId: null, providerName: value }));
              }}
              maxLength={60}
              style={styles.providerInput}
            />
            <Button
              label="회원 선택"
              variant="secondary"
              onPress={() => setMemberPickerFor('provider')}
            />
          </View>
          {sponsorDraft.providerMembershipId ? (
            <Text style={styles.providerLinked}>회원 목록에서 선택됨 · 이름을 고치면 직접 입력으로 바뀝니다</Text>
          ) : null}
          <TextField
            label="항목명"
            value={sponsorDraft.title}
            onChangeText={(title) => setSponsorDraft((prev) => ({ ...prev, title }))}
            maxLength={80}
          />
          <TextField
            label="내용 또는 금액 (선택)"
            placeholder="예: 100,000 또는 생수 2박스"
            value={sponsorContent}
            onChangeText={setSponsorContent}
            maxLength={500}
          />
          <Body>사진·증빙 (선택)</Body>
          <View style={styles.row}>
            <Button label="사진 선택" variant="secondary" onPress={() => void pickAttachments()} />
            <Button label="파일 선택" variant="secondary" onPress={() => void pickAttachmentFiles()} />
          </View>
          {pendingAttachments.length > 0 ? (
            <Body>{pendingAttachments.length}개 선택됨 (저장 후 업로드)</Body>
          ) : null}
          {uploadProgress ? (
            <View style={styles.stack}>
              <Body>
                증빙 {uploadProgress.index}/{uploadProgress.count} · {uploadProgress.percent}%
              </Body>
              <ProgressBar percent={uploadProgress.percent} />
            </View>
          ) : null}
          <TextField
            label="비고"
            value={sponsorDraft.note}
            onChangeText={(note) => setSponsorDraft((prev) => ({ ...prev, note }))}
            multiline
            maxLength={500}
          />
          {lockEventContext ? null : (
            <EventPickerField
              events={entryEvents}
              loading={eventsLoading}
              error={eventsError}
              selectedId={sponsorDraft.eventId}
              onSelect={(eventId) => setSponsorDraft((prev) => ({ ...prev, eventId }))}
              onRetry={() => void loadEntryEvents()}
            />
          )}
          <Button label="저장" loading={saving} onPress={() => void saveSponsorship()} />
          {editingSponsorship ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="삭제"
              disabled={saving}
              onPress={removeSponsorship}
              style={{ padding: 12, alignItems: 'center', opacity: saving ? 0.4 : 1 }}
            >
              <Text style={{ color: '#B42318', fontWeight: '600' }}>삭제</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {formError ? <Notice>{formError}</Notice> : null}
      <Button label="닫기" variant="text" disabled={saving} onPress={() => router.back()} />

      <SponsorshipProviderPickerSheet
        visible={memberPickerFor !== null}
        members={members}
        onClose={() => setMemberPickerFor(null)}
        onPick={(member) => {
          if (memberPickerFor === 'provider') {
            setProviderText(member.displayName);
            setSponsorDraft((prev) => ({
              ...prev,
              providerMembershipId: member.membershipId,
              providerName: '',
            }));
          } else if (memberPickerFor === 'related') {
            setTxnRelatedMember(member);
          }
        }}
      />
      {dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: theme.colors.text.primary },
  stack: { gap: theme.space[12] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[8] },
  segmentRow: { flexDirection: 'row', gap: theme.space[8] },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius[12],
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    backgroundColor: theme.colors.bg.subtle,
  },
  segmentActive: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  segmentLabel: { ...theme.typography.bodySmall, fontWeight: '600', color: theme.colors.text.primary },
  segmentLabelActive: { color: '#fff' },
  providerRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space[8] },
  providerInput: {
    flex: 1,
    minHeight: theme.layout.inputMinHeight,
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.radius[12],
    paddingHorizontal: theme.layout.horizontalGutter,
    ...theme.typography.body,
    color: financeColors.itemTitle,
    backgroundColor: theme.colors.bg.default,
  },
  providerLinked: { ...theme.typography.bodySmall, color: financeColors.meta },
});