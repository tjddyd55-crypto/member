import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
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
  type SponsorshipDraft,
  type SponsorshipKind,
} from './sponsorship-form';
import { SponsorshipProviderPickerSheet } from './SponsorshipProviderPickerSheet';
import { ProgressBar } from '../../design/ProgressBar';
import {
  ENTRY_EVENT_NONE_LABEL,
  findEntryEvent,
  formatEntryEventLabel,
} from './entry-form-events';

export type EntrySegment = 'income' | 'expense' | 'sponsorship';

const SPONSORSHIP_NOTICE_BG = '#FBF6EC';
const SPONSORSHIP_NOTICE_BORDER = '#ECDCB8';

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
  const [txnCounterparty, setTxnCounterparty] = useState('');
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
  const [providerManual, setProviderManual] = useState(false);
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
        setProviderManual(!row.providerMembershipId);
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
    void api.members(groupId).then((res) => setMembers(res.items));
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
  const lockedEvent = findEntryEvent(entryEvents, lockEventContext ? initialEventId : null);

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
    const counterparty = txnCounterparty.trim();
    if (counterparty.length > 60) {
      setFormError('거래처 이름은 60자 이하여야 합니다.');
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
      if (counterparty) body.counterpartyName = counterparty;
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
    const draft: SponsorshipDraft = {
      ...sponsorDraft,
      eventId: lockEventContext && initialEventId ? initialEventId : sponsorDraft.eventId,
      providerMembershipId: providerManual ? null : sponsorDraft.providerMembershipId,
      providerName: providerManual ? sponsorDraft.providerName : '',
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

      {segment === 'sponsorship' ? (
        <View
          style={[
            styles.sponsorBanner,
            { backgroundColor: SPONSORSHIP_NOTICE_BG, borderColor: SPONSORSHIP_NOTICE_BORDER },
          ]}
        >
          <Text style={styles.sponsorBannerText}>찬조·협찬은 잔액에 반영되지 않습니다</Text>
        </View>
      ) : null}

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
          <TextField label="비고" value={txnNote} onChangeText={setTxnNote} multiline maxLength={500} />
          {lockEventContext ? (
            lockedEvent ? (
              <>
                <Body>관련 행사</Body>
                <Text style={styles.readOnlyEvent}>{formatEntryEventLabel(lockedEvent)}</Text>
              </>
            ) : eventsLoading ? (
              <LoadingState />
            ) : eventsError ? (
              <Notice>{eventsError}</Notice>
            ) : null
          ) : (
            <EntryEventPicker
              events={entryEvents}
              loading={eventsLoading}
              error={eventsError}
              selectedId={txnEventId}
              onSelect={setTxnEventId}
              onRetry={() => void loadEntryEvents()}
            />
          )}
          <TextField
            label={segment === 'expense' ? '지급 대상' : '거래처'}
            value={txnCounterparty}
            onChangeText={setTxnCounterparty}
            maxLength={60}
          />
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
          <Body>구분</Body>
          <View style={styles.row}>
            {(
              [
                ['CHANJO', '찬조'],
                ['HYEOPCHAN', '협찬'],
              ] as const
            ).map(([kind, label]) => (
              <Button
                key={kind}
                label={label}
                variant={sponsorDraft.kind === kind ? 'primary' : 'secondary'}
                onPress={() => setSponsorDraft((prev) => ({ ...prev, kind: kind as SponsorshipKind }))}
              />
            ))}
          </View>
          <Body>제공자</Body>
          <View style={styles.row}>
            <Button
              label="회원 선택"
              variant={!providerManual ? 'primary' : 'secondary'}
              onPress={() => {
                setProviderManual(false);
                setSponsorDraft((prev) => ({ ...prev, providerName: '' }));
              }}
            />
            <Button
              label="직접 입력"
              variant={providerManual ? 'primary' : 'secondary'}
              onPress={() => {
                setProviderManual(true);
                setSponsorDraft((prev) => ({ ...prev, providerMembershipId: null }));
              }}
            />
          </View>
          {providerManual ? (
            <TextField
              label="제공자 이름"
              value={sponsorDraft.providerName}
              onChangeText={(value) => setSponsorDraft((prev) => ({ ...prev, providerName: value }))}
              maxLength={60}
            />
          ) : (
            <View style={styles.row}>
              <Button
                label={
                  sponsorDraft.providerMembershipId
                    ? members.find((m) => m.membershipId === sponsorDraft.providerMembershipId)
                        ?.displayName ?? '회원 선택됨'
                    : '회원 선택'
                }
                variant="secondary"
                onPress={() => setMemberPickerFor('provider')}
              />
            </View>
          )}
          {lockEventContext ? (
            lockedEvent ? (
              <>
                <Body>관련 행사</Body>
                <Text style={styles.readOnlyEvent}>{formatEntryEventLabel(lockedEvent)}</Text>
              </>
            ) : eventsLoading ? (
              <LoadingState />
            ) : eventsError ? (
              <Notice>{eventsError}</Notice>
            ) : null
          ) : (
            <EntryEventPicker
              events={entryEvents}
              loading={eventsLoading}
              error={eventsError}
              selectedId={sponsorDraft.eventId}
              onSelect={(eventId) => setSponsorDraft((prev) => ({ ...prev, eventId }))}
              onRetry={() => void loadEntryEvents()}
            />
          )}
          <TextField
            label="항목명"
            value={sponsorDraft.title}
            onChangeText={(title) => setSponsorDraft((prev) => ({ ...prev, title }))}
            maxLength={80}
          />
          <TextField
            label="내용 (선택)"
            value={sponsorDraft.description}
            onChangeText={(description) => setSponsorDraft((prev) => ({ ...prev, description }))}
            multiline
            maxLength={500}
          />
          <TextField
            label="금액 또는 추정가액 (선택)"
            value={formatAmountInput(sponsorDraft.valueAmount)}
            onChangeText={(raw) =>
              setSponsorDraft((prev) => ({ ...prev, valueAmount: formatAmountInput(raw) }))
            }
            keyboardType="number-pad"
          />
          <TextField
            label="수량 (선택)"
            value={sponsorDraft.quantity}
            onChangeText={(quantity) => setSponsorDraft((prev) => ({ ...prev, quantity }))}
            maxLength={40}
            placeholder="예: 2개"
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

function EntryEventPicker({
  events,
  loading,
  error,
  selectedId,
  onSelect,
  onRetry,
}: {
  events: GatheringFinanceEntryEvent[];
  loading: boolean;
  error: string;
  selectedId: string | null;
  onSelect: (eventId: string | null) => void;
  onRetry: () => void;
}) {
  if (loading) return <LoadingState />;
  if (error) {
    return (
      <View style={styles.stack}>
        <Notice>{error}</Notice>
        <Button label="다시 시도" variant="text" onPress={onRetry} />
      </View>
    );
  }
  return (
    <>
      <Body>관련 행사 (선택)</Body>
      {events.length === 0 ? <EmptyState title="등록된 일정이 없습니다" /> : null}
      <View style={styles.chipRow}>
        <Pressable
          accessibilityRole="button"
          style={[styles.chip, !selectedId ? styles.chipActive : null]}
          onPress={() => onSelect(null)}
        >
          <Text style={styles.chipText}>{ENTRY_EVENT_NONE_LABEL}</Text>
        </Pressable>
        {events.map((event) => (
          <Pressable
            key={event.id}
            accessibilityRole="button"
            style={[styles.chip, selectedId === event.id ? styles.chipActive : null]}
            onPress={() => onSelect(event.id)}
          >
            <Text style={styles.chipText}>{formatEntryEventLabel(event)}</Text>
          </Pressable>
        ))}
      </View>
    </>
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
  sponsorBanner: {
    borderWidth: 1,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
  },
  sponsorBannerText: { ...theme.typography.bodySmall, fontWeight: '600', color: theme.colors.text.primary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius[12],
    borderWidth: 1,
    borderColor: theme.colors.border.default,
  },
  chipActive: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.bg.subtle,
  },
  chipText: { ...theme.typography.bodySmall, color: theme.colors.text.primary },
  readOnlyEvent: { ...theme.typography.body, fontWeight: '600', color: theme.colors.text.primary },
});