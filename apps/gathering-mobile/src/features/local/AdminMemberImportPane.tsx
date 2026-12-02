import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { ApiError, api, type LocalAdminImportPreviewRow } from '../../api/client';
import { Button, ErrorState, LoadingState, Notice } from '../../design/ui';
import { theme } from '../../theme';
import { MEMBER_BOOK_COLORS } from './member-book';
import {
  MEMBER_IMPORT_KOREAN_HEADERS,
  assertImportFileSize,
  buildDefaultImportActions,
  buildImportCommitRows,
  computeImportSummary,
  duplicateReasonLabel,
  formatImportTtlLabel,
  importErrorLabel,
  importPreviewRemainingSeconds,
  isImportPreviewExpired,
  maskPhoneForPreview,
  resolveImportFormat,
  type ImportRowAction,
} from './admin-member-import';

type Props = { localId: string };

type Phase = 'pick' | 'preview' | 'done';

function offlineMessage(error: unknown) {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) {
    if (error.status === 403) return '관리자 권한이 없습니다.';
    return error.message;
  }
  return error instanceof Error ? error.message : '요청을 처리하지 못했습니다.';
}

function ActionToggle({
  value,
  disabled,
  onChange,
}: {
  value: ImportRowAction;
  disabled: boolean;
  onChange: (next: ImportRowAction) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      {(['create', 'skip'] as const).map((action) => {
        const selected = value === action;
        const label = action === 'create' ? '등록' : '건너뛰기';
        return (
          <Pressable
            key={action}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(action)}
            style={[styles.toggleChip, selected && styles.toggleChipSelected, disabled && styles.toggleDisabled]}
          >
            <Text style={[styles.toggleLabel, selected && styles.toggleLabelSelected]} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function PreviewCard({
  row,
  action,
  onAction,
}: {
  row: LocalAdminImportPreviewRow;
  action: ImportRowAction;
  onAction: (next: ImportRowAction) => void;
}) {
  const hasErrors = row.errors.length > 0;
  const fileDup = row.duplicateInFile;
  const existDup = row.duplicateExisting;
  const actionDisabled = hasErrors;
  const contactMasked = maskPhoneForPreview(row.values.phone);

  return (
    <View style={styles.card}>
      <Text style={styles.cardRowNum}>행 {row.index + 1}</Text>
      <Text style={styles.cardLine} numberOfLines={2}>
        이름 · {row.values.name ?? '—'}
      </Text>
      <Text style={styles.cardLine} numberOfLines={1}>
        회원번호 · {row.values.memberNumber ?? '—'}
      </Text>
      <Text style={styles.cardLine} numberOfLines={1}>
        연락처 · {contactMasked}
      </Text>
      {hasErrors ? (
        <View style={styles.chipWrap}>
          {row.errors.map((code) => (
            <View key={code} style={styles.errorChip}>
              <Text style={styles.errorChipText}>{importErrorLabel(code)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {fileDup.length > 0 ? (
        <View style={styles.chipWrap}>
          {fileDup.map((r) => (
            <View key={`f-${r}`} style={styles.dupChip}>
              <Text style={styles.dupChipText}>파일 내 중복 · {duplicateReasonLabel(r)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {existDup.length > 0 ? (
        <View style={styles.chipWrap}>
          {existDup.map((r) => (
            <View key={`e-${r}`} style={styles.dupChip}>
              <Text style={styles.dupChipText}>기존 회원과 중복 · {duplicateReasonLabel(r)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <ActionToggle
        value={hasErrors ? 'skip' : action}
        disabled={actionDisabled}
        onChange={onAction}
      />
    </View>
  );
}

export function AdminMemberImportPane({ localId }: Props) {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>('pick');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [previewToken, setPreviewToken] = useState('');
  const [issuedAt, setIssuedAt] = useState(0);
  const [expiresIn, setExpiresIn] = useState(0);
  const [rows, setRows] = useState<LocalAdminImportPreviewRow[]>([]);
  const [actions, setActions] = useState<Record<number, ImportRowAction>>({});
  const [ttlTick, setTtlTick] = useState(0);
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null);

  const remaining = useMemo(() => {
    if (!issuedAt || !expiresIn) return 0;
    return importPreviewRemainingSeconds(issuedAt, expiresIn, Date.now());
  }, [issuedAt, expiresIn, ttlTick]);

  const expired = issuedAt > 0 && isImportPreviewExpired(issuedAt, expiresIn, Date.now());

  useEffect(() => {
    if (phase !== 'preview' || !issuedAt) return undefined;
    const timer = setInterval(() => setTtlTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, [issuedAt, phase]);

  const summary = useMemo(() => computeImportSummary(rows, actions), [rows, actions]);

  const resetPreview = () => {
    setPreviewToken('');
    setIssuedAt(0);
    setExpiresIn(0);
    setRows([]);
    setActions({});
    setPhase('pick');
    setMessage('');
    setResult(null);
  };

  const pickFile = async () => {
    setMessage('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        type: [
          'text/csv',
          'text/comma-separated-values',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ],
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const format = resolveImportFormat(asset.mimeType, asset.name);
      if (!format) {
        setMessage('CSV 또는 XLSX 파일만 선택할 수 있습니다.');
        return;
      }
      const fileBase64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const sizeBytes =
        typeof asset.size === 'number' && asset.size > 0 ? asset.size : Math.floor(fileBase64.length * 0.75);
      const sizeErr = assertImportFileSize(sizeBytes);
      if (sizeErr) {
        setMessage(sizeErr);
        return;
      }
      setBusy(true);
      try {
        const preview = await api.previewLocalMemberImport(localId, { format, fileBase64 });
        setPreviewToken(preview.previewToken);
        setIssuedAt(Date.now());
        setExpiresIn(preview.expiresInSeconds);
        setRows(preview.rows);
        setActions(buildDefaultImportActions(preview.rows));
        setPhase('preview');
      } catch (error) {
        setMessage(offlineMessage(error));
      } finally {
        setBusy(false);
      }
    } catch {
      setMessage('파일을 선택하지 못했습니다.');
    }
  };

  const setRowAction = useCallback((index: number, action: ImportRowAction) => {
    setActions((prev) => ({ ...prev, [index]: action }));
  }, []);

  const confirmCommit = () => {
    if (expired) {
      setMessage('미리보기가 만료되었습니다. 파일을 다시 선택해 주세요.');
      return;
    }
    if (summary.plannedCreate <= 0) return;
    Alert.alert(
      '일괄 등록',
      `${summary.plannedCreate}명을 새 회원으로 등록합니다. 계속할까요?`,
      [
        { text: '취소', style: 'cancel' },
        { text: '등록', onPress: () => void runCommit() },
      ],
    );
  };

  const runCommit = async () => {
    if (!previewToken) return;
    setBusy(true);
    setMessage('');
    try {
      const commitRows = buildImportCommitRows(rows, actions);
      const response = await api.commitLocalMemberImport(localId, {
        previewToken,
        rows: commitRows,
      });
      setResult({ created: response.createdCount, skipped: response.skippedCount });
      setPhase('done');
    } catch (error) {
      setMessage(offlineMessage(error));
    } finally {
      setBusy(false);
    }
  };

  if (busy && phase === 'pick' && rows.length === 0) return <LoadingState />;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + theme.space[16] }]}
      keyboardShouldPersistTaps="handled"
    >
      {message ? <Notice>{message}</Notice> : null}

      {phase === 'pick' ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>파일 선택</Text>
          <Text style={styles.caption}>UTF-8 CSV 또는 XLSX · 최대 2MB · 1,000행</Text>
          <Button label="파일 선택" onPress={() => void pickFile()} loading={busy} />
          <View style={styles.guide}>
            <Text style={styles.guideTitle}>양식 안내 (열 제목)</Text>
            {MEMBER_IMPORT_KOREAN_HEADERS.map((header) => (
              <Text key={header} style={styles.guideLine} numberOfLines={2}>
                · {header}
              </Text>
            ))}
          </View>
        </View>
      ) : null}

      {phase === 'preview' ? (
        <>
          <View style={styles.summaryBand}>
            <Text style={styles.summaryLine} numberOfLines={2}>
              총 {summary.total} · 오류 {summary.withErrors} · 중복 {summary.withDuplicates} · 등록 예정{' '}
              {summary.plannedCreate}
            </Text>
            <Text style={[styles.ttl, expired && styles.ttlExpired]}>{formatImportTtlLabel(remaining)}</Text>
          </View>
          {expired ? (
            <ErrorState message="미리보기가 만료되었습니다. 다시 업로드해 주세요." onRetry={resetPreview} />
          ) : (
            <>
              {rows.map((row) => (
                <PreviewCard
                  key={row.index}
                  row={row}
                  action={actions[row.index] ?? 'skip'}
                  onAction={(next) => setRowAction(row.index, next)}
                />
              ))}
              <Button
                label="선택한 행 등록"
                loading={busy}
                disabled={summary.plannedCreate <= 0 || expired}
                onPress={confirmCommit}
              />
              <Button label="다시 선택" variant="secondary" onPress={resetPreview} />
            </>
          )}
        </>
      ) : null}

      {phase === 'done' && result ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>등록 완료</Text>
          <Text style={styles.caption}>
            등록 {result.created}명 · 건너뜀 {result.skipped}명
          </Text>
          <Button label="다른 파일 등록" onPress={resetPreview} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  content: {
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingTop: theme.space[12],
    gap: theme.space[12],
  },
  section: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: theme.space[12],
    gap: theme.space[8],
  },
  sectionTitle: {
    color: MEMBER_BOOK_COLORS.navy,
    fontSize: 15,
    fontWeight: '700',
  },
  caption: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13, flexShrink: 1 },
  guide: {
    marginTop: theme.space[8],
    padding: theme.space[8],
    backgroundColor: MEMBER_BOOK_COLORS.light,
    borderRadius: theme.radius[12],
    gap: theme.space[4],
  },
  guideTitle: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, fontWeight: '700' },
  guideLine: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13, flexShrink: 1 },
  summaryBand: {
    backgroundColor: MEMBER_BOOK_COLORS.navy,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: theme.space[4],
  },
  summaryLine: { color: '#ffffff', fontSize: 14, fontWeight: '600', flexShrink: 1 },
  ttl: { color: '#d9e0e7', fontSize: 12 },
  ttlExpired: { color: '#ffb4a8' },
  card: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: theme.space[12],
    gap: theme.space[8],
  },
  cardRowNum: { color: MEMBER_BOOK_COLORS.navy, fontSize: 13, fontWeight: '700' },
  cardLine: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, flexShrink: 1 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[4] },
  errorChip: {
    backgroundColor: '#fde8e8',
    borderRadius: theme.radius[12],
    paddingHorizontal: theme.space[8],
    paddingVertical: theme.space[4],
  },
  errorChipText: { color: '#b42318', fontSize: 11 },
  dupChip: {
    backgroundColor: '#fff4e0',
    borderRadius: theme.radius[12],
    paddingHorizontal: theme.space[8],
    paddingVertical: theme.space[4],
  },
  dupChipText: { color: '#9a6700', fontSize: 11 },
  toggleRow: { flexDirection: 'row', gap: theme.space[8], marginTop: theme.space[4] },
  toggleChip: {
    flex: 1,
    paddingVertical: theme.space[8],
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    alignItems: 'center',
  },
  toggleChipSelected: { borderColor: MEMBER_BOOK_COLORS.navy, backgroundColor: '#e8edf5' },
  toggleDisabled: { opacity: 0.5 },
  toggleLabel: { color: MEMBER_BOOK_COLORS.ink, fontSize: 13 },
  toggleLabelSelected: { fontWeight: '700', color: MEMBER_BOOK_COLORS.navy },
});