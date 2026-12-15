import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { getDocumentAsync } from 'expo-document-picker';
import { ApiError, api } from '../../api/client';
import { EmptyState, ErrorState, LoadingState } from '../../design/ui';
import { uploadDocument } from '../documents/transfer';
import { LOCAL_COLORS } from './local-tokens';
import { resolveLocalScreenView } from './state';

export type LibraryAudience = 'ALL' | 'YB' | 'OB';

export type LibraryFolder = {
  id: string;
  parentId: string | null;
  name: string;
  audience: LibraryAudience;
  createdAt: string;
  updatedAt: string;
};

export type LibraryFile = {
  id: string;
  name: string;
  audience: LibraryAudience;
  folderId: string | null;
  sizeBytes: number;
  mimeType: string;
  createdAt: string;
};

const AUDIENCE_LABEL: Record<LibraryAudience, string> = { ALL: '전체', YB: '현역', OB: '특우' };

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '자료실을 불러오지 못했습니다.';
}

function formatDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return (
    kst.getUTCFullYear() +
    '.' +
    String(kst.getUTCMonth() + 1).padStart(2, '0') +
    '.' +
    String(kst.getUTCDate()).padStart(2, '0')
  );
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 ** 2) return (bytes / 1024 ** 2).toFixed(1) + ' MB';
  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return bytes + ' B';
}

type TrailItem = { id: string; name: string };

export function LibraryPane() {
  const [localId, setLocalId] = useState<string | null>(null);
  const [gateMessage, setGateMessage] = useState<string | null>(null);
  const [gateLoading, setGateLoading] = useState(true);

  const [folderId, setFolderId] = useState<string | null>(null);
  const [trail, setTrail] = useState<TrailItem[]>([]);
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const seq = useRef(0);

  const loadLocal = useCallback(async () => {
    setGateLoading(true);
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      const id = me.affiliation?.local?.id ?? null;
      if (view.phase !== 'D') {
        setGateMessage('승인된 로컬 회원만 자료실을 볼 수 있습니다.');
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

  const refresh = useCallback(async () => {
    if (!localId) return;
    const current = ++seq.current;
    setStatus('loading');
    setMessage('');
    try {
      const parentQuery = folderId ? { parentId: folderId } : {};
      const fileQuery = folderId ? { folderId } : {};
      const [folderRes, fileRes] = await Promise.all([
        api.localLibraryFolders(localId, parentQuery),
        api.localLibraryFiles(localId, fileQuery),
      ]);
      if (current !== seq.current) return;
      setFolders(folderRes.items);
      setFiles(fileRes.items);
      setCanManage(folderRes.canManage || fileRes.canManage);
      setStatus('ready');
    } catch (error) {
      if (current !== seq.current) return;
      setMessage(errorMessage(error));
      setStatus('error');
    }
  }, [folderId, localId]);

  useEffect(() => {
    if (gateLoading || gateMessage || !localId) return;
    void refresh();
  }, [gateLoading, gateMessage, localId, refresh]);

  const openFolder = useCallback((folder: LibraryFolder) => {
    setTrail((prev) => [...prev, { id: folder.id, name: folder.name }]);
    setFolderId(folder.id);
  }, []);

  const goUp = useCallback(() => {
    setTrail((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.slice(0, -1);
      setFolderId(next.length ? next[next.length - 1]!.id : null);
      return next;
    });
  }, []);

  const openFile = useCallback(
    async (file: LibraryFile) => {
      if (!localId) return;
      setNotice('');
      try {
        const { url } = await api.localLibraryFileDownload(localId, file.id);
        const opened = await Linking.openURL(url);
        if (!opened) setNotice('파일을 열 수 없습니다.');
      } catch (error) {
        setNotice(errorMessage(error));
      }
    },
    [localId],
  );

  const createFolder = useCallback(async () => {
    if (!localId || !newFolderName.trim()) return;
    setBusy(true);
    setNotice('');
    try {
      await api.localLibraryFolderCreate(localId, { name: newFolderName.trim(), audience: 'ALL', parentId: folderId });
      setNewFolderName('');
      await refresh();
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }, [folderId, localId, newFolderName, refresh]);

  const uploadFile = useCallback(async () => {
    if (!localId) return;
    const picked = await getDocumentAsync({ copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    const sizeBytes = asset.size ?? 0;
    if (!sizeBytes) {
      setNotice('파일 크기를 확인할 수 없습니다.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const reserved = await api.localLibraryUploadUrl(localId, {
        name: asset.name,
        mimeType: asset.mimeType ?? undefined,
        sizeBytes,
        folderId,
        audience: 'ALL',
      });
      await uploadDocument(asset, { url: reserved.uploadUrl, headers: reserved.headers }, () => {});
      await api.localLibraryConfirm(localId, {
        fileObjectId: reserved.fileObjectId,
        name: reserved.name,
        folderId: reserved.folderId,
        audience: reserved.audience,
      });
      await refresh();
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }, [folderId, localId, refresh]);

  const deleteFile = useCallback(
    async (fileId: string) => {
      if (!localId) return;
      setBusy(true);
      setNotice('');
      try {
        await api.localLibraryFileDelete(localId, fileId);
        await refresh();
      } catch (error) {
        setNotice(errorMessage(error));
      } finally {
        setBusy(false);
      }
    },
    [localId, refresh],
  );

  const deleteFolder = useCallback(
    async (id: string) => {
      if (!localId) return;
      setBusy(true);
      setNotice('');
      try {
        await api.localLibraryFolderDelete(localId, id);
        await refresh();
      } catch (error) {
        setNotice(errorMessage(error));
      } finally {
        setBusy(false);
      }
    },
    [localId, refresh],
  );

  if (gateLoading) return <LoadingState />;
  if (gateMessage) return <ErrorState message={gateMessage} onRetry={() => void loadLocal()} />;
  if (status === 'loading' && folders.length === 0 && files.length === 0) return <LoadingState />;
  if (status === 'error') return <ErrorState message={message} onRetry={() => void refresh()} />;

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.pathRow}>
        {trail.length > 0 ? (
          <Pressable accessibilityRole="button" onPress={goUp} style={styles.upButton}>
            <Text style={styles.upLabel}>← 상위</Text>
          </Pressable>
        ) : (
          <Text style={styles.path}>자료실</Text>
        )}
        {trail.length > 0 ? <Text style={styles.path}>{['자료실', ...trail.map((t) => t.name)].join(' / ')}</Text> : null}
      </View>

      {canManage ? (
        <View style={styles.manage}>
          <TextInput
            style={styles.input}
            placeholder="새 폴더 이름"
            placeholderTextColor={LOCAL_COLORS.subtle}
            value={newFolderName}
            onChangeText={setNewFolderName}
          />
          <Pressable accessibilityRole="button" style={styles.actionBtn} disabled={busy} onPress={() => void createFolder()}>
            <Text style={styles.actionLabel}>폴더 만들기</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.actionBtn} disabled={busy} onPress={() => void uploadFile()}>
            <Text style={styles.actionLabel}>파일 업로드</Text>
          </Pressable>
        </View>
      ) : null}

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      {folders.map((folder) => (
        <View key={folder.id} style={styles.row}>
          <Pressable accessibilityRole="button" style={styles.rowMain} onPress={() => openFolder(folder)}>
            <Text style={styles.folderName}>📁 {folder.name}</Text>
            <Text style={styles.meta}>{AUDIENCE_LABEL[folder.audience]}</Text>
          </Pressable>
          {canManage ? (
            <Pressable accessibilityRole="button" onPress={() => void deleteFolder(folder.id)} disabled={busy}>
              <Text style={styles.danger}>삭제</Text>
            </Pressable>
          ) : null}
        </View>
      ))}

      {files.map((file) => (
        <View key={file.id} style={styles.row}>
          <Pressable accessibilityRole="button" style={styles.rowMain} onPress={() => void openFile(file)}>
            <Text style={styles.fileName}>{file.name}</Text>
            <Text style={styles.meta}>
              {formatSize(file.sizeBytes)} · {formatDate(file.createdAt)} · {AUDIENCE_LABEL[file.audience]}
            </Text>
          </Pressable>
          {canManage ? (
            <Pressable accessibilityRole="button" onPress={() => void deleteFile(file.id)} disabled={busy}>
              <Text style={styles.danger}>삭제</Text>
            </Pressable>
          ) : null}
        </View>
      ))}

      {folders.length === 0 && files.length === 0 ? <EmptyState title="등록된 항목이 없습니다." /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 10, paddingBottom: 32 },
  pathRow: { gap: 6, marginBottom: 4 },
  path: { color: LOCAL_COLORS.ink, fontSize: 13 },
  upButton: { alignSelf: 'flex-start' },
  upLabel: { color: LOCAL_COLORS.navy, fontWeight: '600' },
  manage: { gap: 8, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: LOCAL_COLORS.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: LOCAL_COLORS.ink,
  },
  actionBtn: {
    backgroundColor: LOCAL_COLORS.navy,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  actionLabel: { color: LOCAL_COLORS.paper, fontWeight: '600' },
  notice: { color: '#b45309', fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LOCAL_COLORS.line,
    paddingVertical: 10,
    gap: 8,
  },
  rowMain: { flex: 1, minWidth: 0 },
  folderName: { color: LOCAL_COLORS.ink, fontWeight: '600' },
  fileName: { color: LOCAL_COLORS.ink, fontWeight: '500' },
  meta: { color: LOCAL_COLORS.subtle, fontSize: 12, marginTop: 2 },
  danger: { color: '#b91c1c', fontSize: 13 },
});