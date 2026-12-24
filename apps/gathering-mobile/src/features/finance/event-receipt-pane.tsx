import { ProgressBar } from '../../design/ProgressBar';
import { useAppAlert } from '../../design/dialog';
import { useInvalidatedRefresh, useRefreshLoad } from '../../state/useInvalidatedRefresh';
import { useCallback, useRef, useState } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import type { GatheringReceiptView } from '@member/contracts';
import { api } from '../../api/client';
import { Body, Button, ErrorState, LoadingState, Notice } from '../../design/ui';
import { theme } from '../../theme';
import { financeColors, financeTypography } from './financeTheme';
import { canOpenMediaPicker } from '../media/picker-access';
import { MediaViewer } from '../media/MediaViewer';
import { prepareAsset, putPreparedFile } from '../media/prepare';
import { eventFinanceActions, financeYearState, type FinanceYear } from '../events/detail';
import { fileName, receiptMime } from './receipt-mime';

async function openReceipt(
  groupId: string,
  receipt: GatheringReceiptView,
  thumb: string | undefined,
  zoom: (uri: string) => void,
) {
  const file = thumb ? { url: thumb } : await api.downloadReceipt(groupId, receipt.id);
  if (receipt.mimeType.startsWith('image/')) {
    zoom(file.url);
    return;
  }
  await Linking.openURL(file.url);
}

export function EventReceiptPane({
  groupId,
  eventId,
  startsAt,
  canAttach,
  active = true,
}: {
  groupId: string;
  eventId: string;
  startsAt: string;
  canAttach: boolean;
  active?: boolean;
}) {
  const { dialog } = useAppAlert();
  const [receipts, setReceipts] = useState<GatheringReceiptView[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [receiptUploadMessage, setReceiptUploadMessage] = useState('');
  const [years, setYears] = useState<FinanceYear[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [progress, setProgress] = useState<{
    index: number;
    count: number;
    percent: number;
  } | null>(null);
  const uploadPending = useRef(false);
  const [viewer, setViewer] = useState<{ uri: string; receipt: GatheringReceiptView } | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  const read = useCallback(async () => {
    setMessage('');
    try {
      const [files, summary] = await Promise.all([
        api.receipts(groupId, eventId),
        api.finance(groupId),
      ]);
      setReceipts(files.items);
      setYears(summary.years);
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
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '영수증을 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [eventId, groupId]);
  const load = useRefreshLoad(read);
  useInvalidatedRefresh(groupId, 'finance', load, active);
  const { attachReceipt: attachable } = eventFinanceActions(false, canAttach, startsAt, years);
  const eventYear = financeYearState(startsAt, years);

  const attach = async (photos: boolean) => {
    if (uploadPending.current) return;
    uploadPending.current = true;
    setAttaching(true);
    setMessage('');
    setReceiptUploadMessage('');
    let completed = 0;
    const failures: string[] = [];
    try {
      let files: Array<{ uri: string; mimeType: string; sizeBytes: number; originalName?: string }>;
      if (photos) {
        const canOpen = await canOpenMediaPicker(
          Platform.OS,
          ImagePicker.requestMediaLibraryPermissionsAsync,
        );
        if (!canOpen) throw new Error('사진 접근을 허용해 주세요.');
        const picked = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          quality: 1,
        });
        if (picked.canceled) return;
        files = [];
        for (const asset of picked.assets) {
          try {
            files.push(await prepareAsset(asset));
          } catch {
            failures.push(asset.fileName ?? '사진');
          }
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
      for (const [index, file] of files.entries()) {
        try {
          setProgress({ index: index + 1, count: files.length, percent: 0 });
          if (!file.sizeBytes) throw new Error('파일 크기를 확인하지 못했습니다.');
          const created = await api.createReceiptUploads(groupId, eventId, [
            { mimeType: file.mimeType, sizeBytes: file.sizeBytes, originalName: file.originalName },
          ]);
          const target = created.items[0];
          if (!target) throw new Error('업로드 주소를 받지 못했습니다.');
          await putPreparedFile(file.uri, target.uploadUrl, target.headers, (loaded, total) =>
            setProgress({
              index: index + 1,
              count: files.length,
              percent:
                total > 0 ? Math.max(0, Math.min(99, Math.round((loaded / total) * 100))) : 0,
            }),
          );
          await api.completeReceipt(groupId, eventId, target.id, file.sizeBytes);
          setProgress({ index: index + 1, count: files.length, percent: 100 });
          completed += 1;
        } catch (error) {
          failures.push(
            `${file.originalName ?? '영수증'}: ${error instanceof Error ? error.message : '첨부 실패'}`,
          );
        }
      }
      setReceiptUploadMessage(
        `영수증 ${completed}장 첨부${failures.length ? ` · 실패 ${failures.length}장. 실패한 파일을 다시 선택해 주세요.\n${failures.join('\n')}` : '했습니다.'}`,
      );
    } catch (error) {
      setReceiptUploadMessage(
        error instanceof Error ? error.message : '영수증을 첨부하지 못했습니다.',
      );
    } finally {
      if (completed) await load();
      setProgress(null);
      setAttaching(false);
      uploadPending.current = false;
    }
  };

  const showReceipt = async (receipt: GatheringReceiptView) => {
    try {
      await openReceipt(groupId, receipt, undefined, (uri) => setViewer({ uri, receipt }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '영수증을 열지 못했습니다.');
    }
  };

  if (status === 'loading') return <LoadingState />;
  if (status === 'error')
    return (
      <View style={styles.stack}>
        {!viewer ? dialog : null}
        <ErrorState message={message} onRetry={() => void load()} />
        {receiptUploadMessage ? <Notice>{receiptUploadMessage}</Notice> : null}
      </View>
    );

  return (
    <View style={styles.stack}>
      {!viewer ? dialog : null}
      <Text style={styles.sectionTitle}>영수증</Text>
      {message ? <Notice>{message}</Notice> : null}
      {receiptUploadMessage ? <Notice>{receiptUploadMessage}</Notice> : null}
      {receipts.length === 0 ? <Body>등록된 영수증이 없습니다</Body> : null}
      <View style={styles.row}>
        {receipts.map((receipt) => (
          <Pressable
            key={receipt.id}
            accessibilityRole="button"
            accessibilityLabel={receipt.originalName ?? '영수증 전체 보기'}
            onPress={() => void showReceipt(receipt)}
          >
            {thumbs[receipt.id] ? (
              <Image source={{ uri: thumbs[receipt.id] }} style={styles.thumb} />
            ) : (
              <Text style={styles.line}>{receipt.originalName ?? '영수증'}</Text>
            )}
          </Pressable>
        ))}
      </View>
      {attachable ? (
        <>
          <Button
            label="영수증 여러 장 첨부"
            loading={attaching}
            variant="secondary"
            onPress={() => void attach(true)}
          />
          <Button
            label="파일 첨부(PDF 등)"
            disabled={attaching}
            variant="text"
            onPress={() => void attach(false)}
          />
        </>
      ) : null}
      {progress ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Body>
              영수증 {progress.index}/{progress.count}장
            </Body>
            <Body>{progress.percent}%</Body>
          </View>
          <ProgressBar percent={progress.percent} />
        </View>
      ) : null}
      {eventYear === 'CLOSED' ? <Notice>마감</Notice> : null}
      {eventYear === 'MISSING' && canAttach ? <Notice>회계연도 없음</Notice> : null}
      {viewer ? (
        <MediaViewer
          overlay={dialog}
          kind="PHOTO"
          uri={viewer.uri}
          fileName={viewer.receipt.originalName ?? undefined}
          onClose={() => setViewer(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: theme.space[12] },
  row: { gap: theme.space[8], flexDirection: 'row', flexWrap: 'wrap' },
  line: { ...theme.typography.body, color: theme.colors.text.primary },
  sectionTitle: { ...financeTypography.sectionLabel, color: financeColors.sectionLabel },
  thumb: { width: 96, height: 96, borderRadius: theme.radius[12] },
});