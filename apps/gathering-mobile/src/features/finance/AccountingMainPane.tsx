import { useInvalidatedRefresh, useRefreshLoad } from '../../state/useInvalidatedRefresh';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { canOpenMediaPicker } from '../media/picker-access';
import { File } from 'expo-file-system';
import type {
  GatheringFinanceSummary,
  GatheringLedgerItem,
  GatheringMemberView,
  GatheringReceiptView,
  GatheringTransactionView,
} from '@member/contracts';
import { api } from '../../api/client';
import { DateTimeField } from '../../design/pickers';
import {
  Body,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  Screen,
  TextField,
} from '../../design/ui';
import { calendarDateFromPaidAt, paidAtFromCalendarDate } from '../forms/values';
import { theme } from '../../theme';
import { MediaViewer } from '../media/MediaViewer';
import { prepareAsset, putPreparedFile } from '../media/prepare';
import { useAppAlert } from '../../design/dialog';
import { useToast } from '../../design/toast';
import { formatAmountInput, formatWon, parseAmountInput } from './amount';
import { formatEventCardMeta, receiptLinkCandidates } from './event-ledger-view';
import { duesPaidLine, partitionDues } from './dues-tab-view';
import { fiscalRange } from './fiscal-year';
import { formatLedgerDate } from './ledger-view';
import { AccountingLedgerRow } from './AccountingLedgerRow';
import { MemberOrDirectInputField } from './MemberOrDirectInputField';
import { SponsorshipProviderPickerSheet } from './SponsorshipProviderPickerSheet';
import { financeAmountColor, financeColors } from './financeTheme';
import { canOpenSponsorshipEditor, sponsorshipEditHref } from './sponsorship-edit';
import {
  duesEntryNotice,
  financeYearStatusLabel,
  LEDGER_FILTER_CHIPS,
  type LedgerFilterType,
} from './ledger-view';
import { ProgressBar } from '../../design/ProgressBar';
import { fileName, receiptMime } from './receipt-mime';
import {
  READ_ONLY_CLOSED_NOTICE,
  READ_ONLY_EXPENSE_HINT,
  READ_ONLY_INCOME_HINT,
  archiveEventLedgerHref,
  readOnlyBalanceLabel,
  readOnlyYearLine,
} from './archive-view';
const WON = new Intl.NumberFormat('ko-KR');

type MainTab = 'all' | 'events' | 'dues' | 'receipts';

export function GroupFinancePane({
  groupId,
  canWrite,
  canAttach = canWrite,
  yearOverride,
  readOnly = false,
}: {
  groupId: string;
  canWrite: boolean;
  canAttach?: boolean;
  yearOverride?: number;
  readOnly?: boolean;
}) {
  const [summary, setSummary] = useState<GatheringFinanceSummary | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [mainTab, setMainTab] = useState<MainTab>('all');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilterType>('all');
  const [ledgerItems, setLedgerItems] = useState<GatheringLedgerItem[]>([]);
  const [ledgerCursor, setLedgerCursor] = useState<string | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [summaryEpoch, setSummaryEpoch] = useState(0);
  const ledgerRequestSeq = useRef(0);
  const summaryLoadedOnce = useRef(false);

  const readSummary = useCallback(async () => {
    setMessage('');
    setStatus('loading');
    try {
      const result =
        yearOverride !== undefined
          ? await api.finance(groupId, yearOverride)
          : await api.finance(groupId);
      setSummary(result);
      setStatus('ready');
      if (summaryLoadedOnce.current) {
        setSummaryEpoch((epoch) => epoch + 1);
      } else {
        summaryLoadedOnce.current = true;
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '장부를 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [groupId, yearOverride]);
  const loadSummary = useRefreshLoad(readSummary);
  useInvalidatedRefresh(groupId, 'finance', loadSummary);

  const financeYear = summary?.year;

  const loadLedger = useCallback(
    async (filter: LedgerFilterType, cursor?: string | null, append = false) => {
      if (financeYear === undefined) return;
      if (!append) {
        ledgerRequestSeq.current += 1;
      }
      const requestId = ledgerRequestSeq.current;
      setLedgerLoading(true);
      try {
        const page = await api.financeLedger(groupId, financeYear, {
          type: filter,
          cursor: cursor ?? undefined,
        });
        if (requestId !== ledgerRequestSeq.current) return;
        setLedgerCursor(page.nextCursor);
        setLedgerItems((prev) => (append ? [...prev, ...page.items] : page.items));
      } catch (error) {
        if (requestId !== ledgerRequestSeq.current) return;
        setMessage(error instanceof Error ? error.message : '장부 목록을 불러오지 못했습니다.');
      } finally {
        if (requestId === ledgerRequestSeq.current) {
          setLedgerLoading(false);
        }
      }
    },
    [groupId, financeYear],
  );

  useEffect(() => {
    if (financeYear === undefined || mainTab !== 'all') return;
    setLedgerCursor(null);
    void loadLedger(ledgerFilter);
  }, [financeYear, ledgerFilter, loadLedger, mainTab, summaryEpoch]);

  const closed = summary?.status === 'CLOSED';
  const writable = canWrite && !closed && !readOnly;
  const totals = summary?.presentTotals ?? null;
  const eventTitles = useMemo(() => {
    if (!summary) return {};
    return Object.fromEntries(summary.events.map((event) => [event.eventId, event.title]));
  }, [summary]);

  if (!summary) {
    return status === 'error' ? (
      <ErrorState message={message} onRetry={() => void loadSummary()} />
    ) : (
      <LoadingState />
    );
  }

  return (
    <View style={styles.stack}>
      {readOnly ? null : (
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.screenTitle}>회계</Text>
            <Text style={styles.yearLine}>
              {summary.year}년도 · {financeYearStatusLabel(summary.status)}
            </Text>
            <Text style={styles.period}>회계기간 {fiscalRange(summary.startsAt, summary.endsAt)}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="지난 기록"
            style={styles.archiveBtn}
            onPress={() => router.push(`/(app)/groups/${groupId}/finance/archive`)}
          >
            <Text style={styles.archiveBtnText}>지난 기록</Text>
          </Pressable>
        </View>
      )}
      {readOnly ? (
        <View style={styles.headerText}>
          <Text style={styles.yearLine}>{readOnlyYearLine(summary.year)}</Text>
          <Text style={styles.period}>회계기간 {fiscalRange(summary.startsAt, summary.endsAt)}</Text>
        </View>
      ) : null}

      {totals ? (
        <View style={styles.summaryBlock}>
          <View style={styles.summaryRow}>
            <SummaryHalf
              label="총수입"
              hint={readOnly ? READ_ONLY_INCOME_HINT : '올해 누적 수입 · 이월금 포함'}
              value={formatWon(totals.totalIncomeWon)}
              color={financeAmountColor('income')}
            />
            <SummaryHalf
              label="총지출"
              hint={readOnly ? READ_ONLY_EXPENSE_HINT : '올해 누적 지출'}
              value={formatWon(totals.totalExpenseWon)}
              color={financeAmountColor('expense')}
            />
          </View>
          <View style={styles.balanceCard}>
            <Text style={styles.balanceLabel}>
              {readOnly ? readOnlyBalanceLabel(summary.year) : '현재 잔액'}
            </Text>
            <Text
              style={[
                styles.balanceValue,
                { color: financeAmountColor('balance', totals.balanceWon < 0) },
              ]}
            >
              {formatWon(totals.balanceWon)}
            </Text>
            <Text style={styles.balanceHint}>총수입 − 총지출 · 찬조·협찬은 반영되지 않음</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.mainTabs}>
        {(
          [
            ['all', '전체'],
            ['events', '행사별 장부'],
            ['dues', '회원 회비'],
            ['receipts', '영수증'],
          ] as const
        ).map(([id, label]) => {
          const selected = mainTab === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setMainTab(id)}
              style={[styles.mainTab, selected && styles.mainTabOn]}
            >
              <Text style={[styles.mainTabLabel, selected && styles.mainTabLabelOn]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {readOnly ? <Notice>{READ_ONLY_CLOSED_NOTICE}</Notice> : null}
      {!readOnly && closed ? <Notice>마감된 회계연도는 읽기 전용입니다.</Notice> : null}
      {message ? <Notice>{message}</Notice> : null}

      {mainTab === 'all' ? (
        <AllLedgerTab
          groupId={groupId}
          year={summary.year}
          writable={writable}
          readOnly={readOnly}
          filter={ledgerFilter}
          onFilterChange={setLedgerFilter}
          items={ledgerItems}
          loading={ledgerLoading}
          eventTitles={eventTitles}
          onLoadMore={() => ledgerCursor && void loadLedger(ledgerFilter, ledgerCursor, true)}
          hasMore={Boolean(ledgerCursor)}
          onChanged={() => void loadSummary()}
        />
      ) : null}
      {mainTab === 'events' ? (
        <EventsTab summary={summary} groupId={groupId} ledgerYear={readOnly ? summary.year : undefined} />
      ) : null}
      {mainTab === 'dues' ? (
        <DuesTab groupId={groupId} summary={summary} writable={writable} onChanged={() => void loadSummary()} />
      ) : null}
      {mainTab === 'receipts' ? (
        <ReceiptsTab
          groupId={groupId}
          year={summary.year}
          canAttach={canAttach && !closed}
          canLinkReceipt={canAttach && !closed}
        />
      ) : null}
    </View>
  );
}

function SummaryHalf({ label, hint, value, color }: { label: string; hint: string; value: string; color: string }) {
  return (
    <View style={styles.summaryHalf}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={[styles.summaryValue, { color }]} adjustsFontSizeToFit minimumFontScale={0.75} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.summaryHint}>{hint}</Text>
    </View>
  );
}

function AllLedgerTab({
  groupId,
  year,
  writable,
  readOnly = false,
  filter,
  onFilterChange,
  items,
  loading,
  eventTitles,
  onLoadMore,
  hasMore,
  onChanged,
}: {
  groupId: string;
  year: number;
  writable: boolean;
  readOnly?: boolean;
  filter: LedgerFilterType;
  onFilterChange: (next: LedgerFilterType) => void;
  items: GatheringLedgerItem[];
  loading: boolean;
  eventTitles: Readonly<Record<string, string>>;
  onLoadMore: () => void;
  hasMore: boolean;
  onChanged: () => void;
}) {
  const [selectedTransaction, setSelectedTransaction] = useState<GatheringTransactionView | null>(null);
  const closeEditor = () => {
    setSelectedTransaction(null);
  };
  return (
    <View style={styles.stack}>
      <View style={styles.filterRow}>
        {LEDGER_FILTER_CHIPS.map((chip) => {
          const selected = filter === chip.type;
          return (
            <Pressable
              key={chip.type}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onFilterChange(chip.type)}
              style={[styles.filterChip, selected && styles.filterChipOn]}
            >
              <Text style={[styles.filterChipText, selected && styles.filterChipTextOn]}>{chip.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {loading && items.length === 0 ? <LoadingState /> : null}
      {!loading && items.length === 0 ? <EmptyState title="표시할 내역이 없습니다" /> : null}
      {items.map((item) => {
        const canEditTransaction =
          writable &&
          item.entryType === 'TRANSACTION' &&
          item.transaction &&
          !item.transaction.locked;
        const canEditSponsorship =
          canOpenSponsorshipEditor(writable) &&
          item.entryType === 'SPONSORSHIP' &&
          Boolean(item.sponsorshipId ?? item.sponsorship?.id);
        if (canEditSponsorship) {
          const sponsorshipId = item.sponsorshipId ?? item.sponsorship!.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel="찬조·협찬 수정"
              onPress={() => router.push(sponsorshipEditHref(groupId, sponsorshipId))}
            >
              <AccountingLedgerRow item={item} eventTitles={eventTitles} />
            </Pressable>
          );
        }
        if (!canEditTransaction) {
          return <AccountingLedgerRow key={item.id} item={item} eventTitles={eventTitles} />;
        }
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            onPress={() => setSelectedTransaction(item.transaction!)}
          >
            <AccountingLedgerRow item={item} eventTitles={eventTitles} />
          </Pressable>
        );
      })}
      {hasMore ? (
        <Button label="더 보기" variant="text" loading={loading} onPress={onLoadMore} />
      ) : null}
      {writable ? (
        <Button
          label="+ 내역 추가"
          variant="primary"
          onPress={() => router.push(`/(app)/groups/${groupId}/finance/add`)}
        />
      ) : null}
      {readOnly && !writable ? <Notice>{READ_ONLY_CLOSED_NOTICE}</Notice> : null}
      {selectedTransaction ? (
        <TransactionEditorModal
          groupId={groupId}
          summaryYear={year}
          selected={selectedTransaction}
          onClose={closeEditor}
          onSaved={() => {
            closeEditor();
            onChanged();
          }}
        />
      ) : null}
    </View>
  );
}

function EventsTab({
  summary,
  groupId,
  ledgerYear,
}: {
  summary: GatheringFinanceSummary;
  groupId: string;
  ledgerYear?: number;
}) {
  if (summary.events.length === 0) {
    return <EmptyState title="기록된 행사가 없습니다" />;
  }
  return (
    <View style={styles.stack}>
      {summary.events.map((event) => {
        const meta = formatEventCardMeta(event);
        const dateLabel = event.startsAt ? formatLedgerDate(event.startsAt) : null;
        return (
          <Pressable
            key={event.eventId}
            style={styles.eventCard}
            onPress={() =>
              router.push(
                ledgerYear !== undefined
                  ? archiveEventLedgerHref(groupId, event.eventId, ledgerYear)
                  : `/(app)/groups/${groupId}/finance/events/${event.eventId}`,
              )
            }
          >
            <Text style={styles.eventTitle}>{event.title}</Text>
            {dateLabel ? <Text style={styles.eventMeta}>{dateLabel}</Text> : null}
            <Text style={styles.line}>
              수입 {WON.format(event.incomeWon)}원 · 지출 {WON.format(event.expenseWon)}원 · 잔액{' '}
              {WON.format(event.netWon)}원
            </Text>
            {meta ? <Text style={styles.eventMeta}>{meta}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function DuesTab({
  groupId,
  summary,
  writable,
  onChanged,
}: {
  groupId: string;
  summary: GatheringFinanceSummary;
  writable: boolean;
  onChanged: () => void;
}) {
  const [activeMembers, setActiveMembers] = useState<GatheringMemberView[]>([]);
  const [picked, setPicked] = useState<GatheringMemberView | null>(null);
  const [manualName, setManualName] = useState('');
  const [manualMode, setManualMode] = useState(false);
  const [paid, setPaid] = useState('');
  const [paidOn, setPaidOn] = useState<Date | null>(new Date());
  const [message, setMessage] = useState('');
  const savePending = useRef(false);
  const idempotencyKey = useRef(`due-${Date.now()}`);

  useEffect(() => {
    void api.members(groupId).then((res) => setActiveMembers(res.items));
  }, [groupId]);

  useEffect(() => {
    idempotencyKey.current = `due-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }, [picked?.membershipId, manualMode, manualName, paid, paidOn]);

  const sections = useMemo(
    () => partitionDues(summary.dues, activeMembers),
    [activeMembers, summary.dues],
  );

  const save = () => {
    if (savePending.current) return;
    const paymentWon = parseAmountInput(paid);
    if (!paymentWon || paymentWon <= 0) {
      setMessage('납부금액을 입력하세요.');
      return;
    }
    if (!paidOn) {
      setMessage('납부일을 선택하세요.');
      return;
    }
    const body = manualMode
      ? {
          manualPayerName: manualName.trim(),
          year: summary.year,
          paidAmountWon: paymentWon,
          paidAt: paidAtFromCalendarDate(paidOn),
          increment: true,
          idempotencyKey: idempotencyKey.current,
        }
      : {
          membershipId: picked?.membershipId,
          userId: picked?.userId ?? undefined,
          year: summary.year,
          paidAmountWon: paymentWon,
          paidAt: paidAtFromCalendarDate(paidOn),
          increment: true,
          idempotencyKey: idempotencyKey.current,
        };
    if (!manualMode && !picked) {
      setMessage('회원을 선택하세요.');
      return;
    }
    if (manualMode && !manualName.trim()) {
      setMessage('이름을 입력하세요.');
      return;
    }
    savePending.current = true;
    void api
      .saveDue(groupId, body)
      .then(() => {
        idempotencyKey.current = `due-${Date.now()}`;
        setPaid('');
        onChanged();
      })
      .catch((error: unknown) =>
        setMessage(error instanceof Error ? error.message : '회비를 저장하지 못했습니다.'),
      )
      .finally(() => {
        savePending.current = false;
      });
  };

  return (
    <View style={styles.stack}>
      {sections.unpaidMembers.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>미납 회원</Text>
          {sections.unpaidMembers.map((row) => (
            <Text key={row.membershipId} style={styles.line}>
              {row.displayName}
            </Text>
          ))}
        </>
      ) : null}
      {sections.members.length === 0 && sections.manualEntries.length === 0 ? (
        <EmptyState title="회비 납부 내역이 없습니다" />
      ) : null}
      {sections.members.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>회원 납부</Text>
          {sections.members.map((due) => (
            <Text key={due.id} style={styles.line}>
              {due.displayName} · {dueLabel(due.status)} · {duesPaidLine(due)}
            </Text>
          ))}
        </>
      ) : null}
      {sections.manualEntries.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>직접 입력 이름</Text>
          {sections.manualEntries.map((due) => (
            <Text key={due.id} style={styles.line}>
              {due.displayName} · {duesPaidLine(due)}
            </Text>
          ))}
        </>
      ) : null}
      {writable ? (
        <>
          <Button
            label={manualMode ? '모임 회원에서 선택' : '이름 직접 입력'}
            variant="secondary"
            onPress={() => {
              setManualMode((value) => !value);
              setMessage('');
            }}
          />
          {manualMode ? (
            <TextField label="이름" value={manualName} onChangeText={setManualName} />
          ) : (
            <>
              {activeMembers.map((member) => (
                <Button
                  key={member.membershipId}
                  label={
                    picked?.membershipId === member.membershipId
                      ? `${member.displayName} 선택됨`
                      : member.displayName
                  }
                  variant={picked?.membershipId === member.membershipId ? 'primary' : 'secondary'}
                  onPress={() => setPicked(member)}
                />
              ))}
            </>
          )}
          <TextField
            label="납부금액(원)"
            value={formatAmountInput(paid)}
            onChangeText={(raw) => setPaid(formatAmountInput(raw))}
            keyboardType="number-pad"
          />
          <DateTimeField label="납부일" mode="date" value={paidOn ?? new Date()} onChange={setPaidOn} />
          <Button label="회비 저장" onPress={save} />
        </>
      ) : null}
      {message ? <Notice>{message}</Notice> : null}
    </View>
  );
}

function ReceiptsTab({
  groupId,
  year,
  canAttach,
  canLinkReceipt,
}: {
  groupId: string;
  year: number;
  canAttach: boolean;
  canLinkReceipt: boolean;
}) {
  const [receipts, setReceipts] = useState<GatheringReceiptView[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [viewer, setViewer] = useState<{ uri: string; receipt: GatheringReceiptView } | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [attaching, setAttaching] = useState(false);
  const [progress, setProgress] = useState<{ index: number; count: number; percent: number } | null>(null);
  const [linkTarget, setLinkTarget] = useState<GatheringReceiptView | null>(null);
  const [linkCandidates, setLinkCandidates] = useState<GatheringTransactionView[]>([]);
  const [linkLoading, setLinkLoading] = useState(false);
  const uploadPending = useRef(false);
  const linkPending = useRef(false);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const files = await api.receipts(groupId, year);
      setReceipts(files.items);
      const urls = await Promise.all(
        files.items
          .filter((item) => item.mimeType.startsWith('image/'))
          .map(async (item) => {
            try {
              return [item.id, (await api.downloadReceipt(groupId, item.id)).url] as const;
            } catch {
              return null;
            }
          }),
      );
      setThumbs(Object.fromEntries(urls.filter((entry) => entry !== null)));
      if (files.items.some((row) => row.transactionId) || canLinkReceipt) {
        const collected: GatheringTransactionView[] = [];
        let cursor: string | undefined;
        for (let page = 0; page < 20; page += 1) {
          const ledger = await api.financeLedger(groupId, year, {
            type: 'all',
            cursor,
            limit: 50,
          });
          collected.push(...receiptLinkCandidates(ledger.items));
          if (!ledger.nextCursor) break;
          cursor = ledger.nextCursor;
        }
        setLinkCandidates(collected);
      }
      setMessage('');
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '영수증을 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [canLinkReceipt, groupId, year]);

  useEffect(() => {
    void load();
  }, [load]);

  const transactionLabels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const candidate of linkCandidates) {
      map[candidate.id] = candidate.label;
    }
    return map;
  }, [linkCandidates]);

  const ensureLinkCandidates = useCallback(async () => {
    if (linkCandidates.length > 0) return linkCandidates;
    setLinkLoading(true);
    try {
      const collected: GatheringTransactionView[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 20; page += 1) {
        const ledger = await api.financeLedger(groupId, year, {
          type: 'all',
          cursor,
          limit: 50,
        });
          collected.push(...receiptLinkCandidates(ledger.items));
        if (!ledger.nextCursor) break;
        cursor = ledger.nextCursor;
      }
      setLinkCandidates(collected);
      return collected;
    } finally {
      setLinkLoading(false);
    }
  }, [groupId, linkCandidates.length, year]);

  const openLinkSheet = async (receipt: GatheringReceiptView) => {
    if (linkPending.current) return;
    linkPending.current = true;
    setMessage('');
    try {
      await ensureLinkCandidates();
      setLinkTarget(receipt);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '거래 목록을 불러오지 못했습니다.');
    } finally {
      linkPending.current = false;
    }
  };

  const applyReceiptLink = async (receiptId: string, transactionId: string | null) => {
    if (linkPending.current) return;
    linkPending.current = true;
    setMessage('');
    try {
      await api.linkReceiptTransaction(groupId, receiptId, transactionId);
      setLinkTarget(null);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '영수증 연결을 바꾸지 못했습니다.');
    } finally {
      linkPending.current = false;
    }
  };

  const attach = async (photos: boolean) => {
    if (uploadPending.current) return;
    uploadPending.current = true;
    setMessage('');
    setAttaching(true);
    try {
      let files: Array<{ uri: string; mimeType: string; sizeBytes: number; originalName?: string }>;
      if (photos) {
        const canOpen = await canOpenMediaPicker(Platform.OS, ImagePicker.requestMediaLibraryPermissionsAsync);
        if (!canOpen) throw new Error('사진 접근을 허용해 주세요.');
        const picked = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          quality: 1,
        });
        if (picked.canceled) return;
        files = [];
        for (const asset of picked.assets) {
          files.push(await prepareAsset(asset));
        }
      } else {
        const picked = await File.pickFileAsync().catch(() => null);
        if (!picked) return;
        files = (Array.isArray(picked) ? picked : [picked]).map((pickedFile) => {
          const file = new File(pickedFile.uri);
          return {
            uri: file.uri,
            mimeType: receiptMime(file),
            sizeBytes: file.size,
            originalName: file.name || fileName(file.uri),
          };
        });
      }
      let completed = 0;
      for (const [index, file] of files.entries()) {
        setProgress({ index: index + 1, count: files.length, percent: 0 });
        const created = await api.createReceiptUploads(groupId, year, [
          { mimeType: file.mimeType, sizeBytes: file.sizeBytes, originalName: file.originalName },
        ]);
        const target = created.items[0];
        if (!target) throw new Error('업로드 주소를 받지 못했습니다.');
        await putPreparedFile(file.uri, target.uploadUrl, target.headers, (loaded, total) =>
          setProgress({
            index: index + 1,
            count: files.length,
            percent: total > 0 ? Math.max(0, Math.min(99, Math.round((loaded / total) * 100))) : 0,
          }),
        );
        await api.completeReceipt(groupId, year, target.id, file.sizeBytes);
        completed += 1;
      }
      if (completed) await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '영수증을 첨부하지 못했습니다.');
    } finally {
      setProgress(null);
      setAttaching(false);
      uploadPending.current = false;
    }
  };

  if (status === 'loading') return <LoadingState />;
  if (status === 'error') return <ErrorState message={message} onRetry={() => void load()} />;

  return (
    <View style={styles.stack}>
      {receipts.length === 0 ? <Body>등록된 영수증이 없습니다</Body> : null}
      <View style={styles.receiptList}>
        {receipts.map((receipt) => {
          const linkedLabel =
            receipt.transactionId != null ? transactionLabels[receipt.transactionId] : null;
          return (
            <View key={receipt.id} style={styles.receiptRow}>
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  setMessage('');
                  try {
                    const file = thumbs[receipt.id]
                      ? { url: thumbs[receipt.id] }
                      : await api.downloadReceipt(groupId, receipt.id);
                    if (receipt.mimeType.startsWith('image/')) {
                      setViewer({ uri: file.url, receipt });
                    } else {
                      await Linking.openURL(file.url);
                    }
                  } catch (error) {
                    setMessage(error instanceof Error ? error.message : '영수증을 열지 못했습니다.');
                  }
                }}
              >
                {thumbs[receipt.id] ? (
                  <Image source={{ uri: thumbs[receipt.id] }} style={styles.thumb} />
                ) : (
                  <Text style={styles.line}>{receipt.originalName ?? '영수증'}</Text>
                )}
              </Pressable>
              {linkedLabel ? <Text style={styles.receiptLinked}>연결: {linkedLabel}</Text> : null}
              {canLinkReceipt ? (
                <View style={styles.receiptActions}>
                  <Button
                    label="거래 연결"
                    variant="text"
                    loading={linkLoading}
                    onPress={() => void openLinkSheet(receipt)}
                  />
                  {receipt.transactionId ? (
                    <Button
                      label="연결 해제"
                      variant="text"
                      onPress={() => void applyReceiptLink(receipt.id, null)}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      {canAttach ? (
        <>
          <Button label="영수증 여러 장 첨부" loading={attaching} variant="secondary" onPress={() => void attach(true)} />
          <Button label="파일 첨부(PDF 등)" disabled={attaching} variant="text" onPress={() => void attach(false)} />
        </>
      ) : null}
      {progress ? (
        <View style={{ gap: 8 }}>
          <Body>
            영수증 {progress.index}/{progress.count}장 · {progress.percent}%
          </Body>
          <ProgressBar percent={progress.percent} />
        </View>
      ) : null}
      {message ? <Notice>{message}</Notice> : null}
      {viewer ? (
        <MediaViewer
          kind="PHOTO"
          uri={viewer.uri}
          fileName={viewer.receipt.originalName ?? undefined}
          onClose={() => setViewer(null)}
        />
      ) : null}
      {linkTarget ? (
        <Modal visible animationType="slide" onRequestClose={() => setLinkTarget(null)}>
          <Screen modal>
            <Text style={styles.line}>거래 연결</Text>
            {linkCandidates.length === 0 ? <Body>연결할 수 있는 거래가 없습니다</Body> : null}
            {linkCandidates.map((txn) => (
              <Button
                key={txn.id}
                label={`${txn.label} · ${formatWon(txn.amountWon)}`}
                variant="text"
                onPress={() => void applyReceiptLink(linkTarget.id, txn.id)}
              />
            ))}
            <Button label="닫기" variant="text" onPress={() => setLinkTarget(null)} />
          </Screen>
        </Modal>
      ) : null}
    </View>
  );
}

export function TransactionEditorModal({
  groupId,
  summaryYear,
  selected,
  onClose,
  onSaved,
}: {
  groupId: string;
  summaryYear?: number;
  selected?: GatheringTransactionView | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const { alert, dialog } = useAppAlert();
  const [label, setLabel] = useState(selected?.label ?? '');
  const [amount, setAmount] = useState(selected ? formatAmountInput(String(selected.amountWon)) : '');
  const [paidOn, setPaidOn] = useState(() =>
    selected ? calendarDateFromPaidAt(selected.paidAt) : new Date(),
  );
  const [note, setNote] = useState(selected?.note ?? '');
  const [direction, setDirection] = useState<'INCOME' | 'EXPENSE'>(selected?.direction ?? 'EXPENSE');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  /** 관련 회원: 회원 목록에서 고른 회원 id (직접 입력이면 null) */
  const [relatedMemberId, setRelatedMemberId] = useState<string | null>(selected?.relatedMembershipId ?? null);
  /** 관련 회원 입력칸에 보이는 이름 (직접 입력 또는 선택한 회원 이름) */
  const [relatedText, setRelatedText] = useState(selected?.counterpartyName ?? '');
  const [relatedMembers, setRelatedMembers] = useState<GatheringMemberView[]>([]);
  const [relatedPickerOpen, setRelatedPickerOpen] = useState(false);

  useEffect(() => {
    void api
      .members(groupId)
      .then((res) => {
        setRelatedMembers(res.items);
        const id = selected?.relatedMembershipId;
        if (id) {
          const name = res.items.find((m) => m.membershipId === id)?.displayName;
          if (name) setRelatedText((prev) => prev || name);
        }
      })
      .catch(() => undefined);
  }, [groupId, selected?.relatedMembershipId]);
  const duesHint = direction === 'INCOME' ? duesEntryNotice(label.trim()) : null;

  const save = async () => {
    if (saving) return;
    setFormError('');
    if (!label.trim() || label.trim().length > 80) {
      setFormError('항목명은 1~80자로 입력해 주세요.');
      return;
    }
    const parsed = parseAmountInput(amount);
    if (!parsed || !Number.isSafeInteger(parsed) || parsed <= 0) {
      setFormError('금액은 1원 이상의 정수로 입력해 주세요.');
      return;
    }
    setSaving(true);
    try {
      const body = {
        direction,
        label: label.trim(),
        amountWon: parsed,
        paidAt: paidAtFromCalendarDate(paidOn),
        note: note.trim() || null,
        adjustment: selected?.adjustment,
        year: summaryYear,
        // 수정 시 관련 회원을 빼먹으면 서버가 비우므로 항상 함께 보낸다 (입력칸을 비우면 해제)
        relatedMembershipId: relatedMemberId,
        counterpartyName: relatedMemberId ? null : relatedText.trim() || null,
      };
      if (selected) await api.updateTransaction(groupId, selected.id, body);
      else await api.createGeneralTransaction(groupId, body);
      toast('저장되었습니다.');
      onSaved();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '거래를 저장하지 못했습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={() => !saving && onClose()}>
      <Screen modal>
        <Text style={styles.line}>{selected ? '수입·지출 수정' : '수입·지출 추가'}</Text>
        <View style={styles.row}>
          <Button
            label="지출"
            variant={direction === 'EXPENSE' ? 'primary' : 'secondary'}
            onPress={() => setDirection('EXPENSE')}
          />
          <Button
            label="수입"
            variant={direction === 'INCOME' ? 'primary' : 'secondary'}
            onPress={() => setDirection('INCOME')}
          />
        </View>
        <DateTimeField label="거래 날짜" mode="date" value={paidOn} onChange={setPaidOn} />
        <TextField label="항목명" value={label} onChangeText={setLabel} maxLength={80} />
        <TextField
          label="금액(원)"
          value={formatAmountInput(amount)}
          onChangeText={(raw) => setAmount(formatAmountInput(raw))}
          keyboardType="number-pad"
        />
        <MemberOrDirectInputField
          label="관련 회원 (선택)"
          accessibilityLabel="관련 회원"
          value={relatedText}
          linked={relatedMemberId !== null}
          onChangeText={(value) => {
            setRelatedText(value);
            setRelatedMemberId(null);
          }}
          onPressSelect={() => setRelatedPickerOpen(true)}
        />
        <TextField label="비고" value={note} onChangeText={setNote} multiline maxLength={500} />
        {duesHint ? <Notice>{duesHint}</Notice> : null}
        {formError ? <Notice>{formError}</Notice> : null}
        <Button
          label="저장"
          loading={saving}
          disabled={selected?.locked}
          onPress={() => void save()}
        />
        {selected ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="삭제"
            disabled={saving || selected.locked}
            style={{
              padding: 12,
              alignItems: 'center',
              opacity: saving || selected.locked ? 0.4 : 1,
            }}
            onPress={() =>
              alert('이 거래를 삭제할까요?', undefined, [
                { text: '취소', style: 'cancel' },
                {
                  text: '삭제',
                  style: 'destructive',
                  onPress: () => {
                    setSaving(true);
                    void api
                      .deleteTransaction(groupId, selected.id)
                      .then(() => {
                        toast('삭제되었습니다.');
                        onSaved();
                      })
                      .catch((error: unknown) =>
                        setFormError(error instanceof Error ? error.message : '삭제하지 못했습니다.'),
                      )
                      .finally(() => setSaving(false));
                  },
                },
              ])
            }
          >
            <Text style={{ color: '#B42318', fontWeight: '600' }}>삭제</Text>
          </Pressable>
        ) : null}
        <Button label="닫기" disabled={saving} variant="text" onPress={onClose} />
        <SponsorshipProviderPickerSheet
          visible={relatedPickerOpen}
          members={relatedMembers}
          onClose={() => setRelatedPickerOpen(false)}
          onPick={(member) => {
            setRelatedMemberId(member.membershipId);
            setRelatedText(member.displayName);
          }}
        />
        {dialog}
      </Screen>
    </Modal>
  );
}

function dueLabel(status: string) {
  if (status === 'PAID') return '완납';
  if (status === 'PARTIAL') return '일부';
  if (status === 'WAIVED') return '면제';
  return '미납';
}

const styles = StyleSheet.create({
  stack: { gap: theme.space[16] },
  sectionTitle: { ...theme.typography.bodySmall, fontWeight: '700', color: financeColors.sectionLabel },
  row: { gap: theme.space[8], flexDirection: 'row', flexWrap: 'wrap' },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  headerText: { flex: 1, gap: 4 },
  screenTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: theme.colors.text.primary },
  yearLine: { ...theme.typography.body, fontWeight: '600', color: theme.colors.text.primary },
  period: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  archiveBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius[12],
    borderWidth: 1,
    borderColor: theme.colors.border.default,
  },
  archiveBtnText: { ...theme.typography.bodySmall, fontWeight: '600', color: theme.colors.text.primary },
  summaryBlock: { gap: theme.space[8] },
  summaryRow: { flexDirection: 'row', gap: theme.space[8] },
  summaryHalf: {
    flex: 1,
    backgroundColor: theme.colors.bg.subtle,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: 4,
  },
  summaryLabel: { ...theme.typography.bodySmall, fontWeight: '600', color: financeColors.sectionLabel },
  summaryHint: { fontSize: 12, color: financeColors.meta },
  summaryValue: { fontSize: 18, fontVariant: ['tabular-nums'], fontWeight: '700', color: theme.colors.text.primary },
  balanceCard: {
    backgroundColor: theme.colors.bg.default,
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: 6,
  },
  balanceLabel: { color: financeColors.sectionLabel, fontSize: 14, fontWeight: '600' },
  balanceValue: { color: theme.colors.text.primary, fontSize: 21, fontVariant: ['tabular-nums'], fontWeight: '700' },
  balanceNegative: { color: '#B42318' },
  balanceHint: { color: financeColors.meta, fontSize: 12 },
  mainTabs: {
    flexDirection: 'row',
    borderRadius: theme.radius[12],
    overflow: 'hidden',
    backgroundColor: theme.colors.bg.subtle,
  },
  mainTab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  mainTabOn: { backgroundColor: '#1B3A6B' },
  mainTabLabel: { fontSize: 12, fontWeight: '600', color: '#1B3A6B' },
  mainTabLabelOn: { color: '#FFFFFF' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.colors.bg.subtle,
  },
  filterChipOn: { backgroundColor: '#E1ECFA' },
  filterChipText: { fontSize: 13, fontWeight: '600', color: '#1B3A6B' },
  filterChipTextOn: { color: theme.colors.text.primary, fontWeight: '700' },
  eventCard: {
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    backgroundColor: theme.colors.bg.default,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: 4,
  },
  eventTitle: { ...theme.typography.body, fontWeight: '600', color: theme.colors.text.primary },
  eventMeta: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  duesTotal: { ...theme.typography.body, fontWeight: '700', color: '#B42318' },
  line: { ...theme.typography.body, color: theme.colors.text.primary },
  thumb: { width: 96, height: 96, borderRadius: theme.radius[12] },
  receiptList: { gap: theme.space[12] },
  receiptRow: { gap: theme.space[8] },
  receiptLinked: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  receiptActions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[4] },
});