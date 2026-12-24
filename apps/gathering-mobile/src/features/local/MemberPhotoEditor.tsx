import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import {
  MEMBER_PHOTO_MAX_BYTES,
  MEMBER_PHOTO_MIME_TYPES,
  validateMemberPhotoUpload,
} from '@member/gathering-domain';
import { api } from '../../api/client';
import { putPreparedFile } from '../media/prepare';
import { canOpenMediaPicker } from '../media/picker-access';
import { MemberPhoto } from './MemberPhoto';
import { computeCenterCrop3x4 } from './member-photo-crop';
import { LOCAL_COLORS } from './local-tokens';
import { myInfoEditPhotoDimensions } from './my-info-edit';

type Props = {
  localId: string;
  memberProfileId: string;
  previewWidth?: number;
  previewHeight?: number;
};

const ORIGINAL_MIME_SET = new Set<string>(MEMBER_PHOTO_MIME_TYPES);
const DEFAULT_PHOTO = myInfoEditPhotoDimensions();

function fileSize(uri: string) {
  const size = new File(uri).size;
  if (typeof size !== 'number' || size <= 0) throw new Error('파일 크기를 확인하지 못했습니다.');
  return size;
}

function originalMimeFromPicker(mimeType: string | undefined) {
  if (mimeType && ORIGINAL_MIME_SET.has(mimeType)) return mimeType;
  throw new Error('지원하지 않는 이미지 형식입니다.');
}

export function MemberPhotoEditor({
  localId,
  memberProfileId,
  previewWidth = DEFAULT_PHOTO.width,
  previewHeight = DEFAULT_PHOTO.height,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const runUpload = useCallback(async () => {
    setMessage(null);
    const canOpen = await canOpenMediaPicker(
      Platform.OS,
      ImagePicker.requestMediaLibraryPermissionsAsync,
    );
    if (!canOpen) {
      setMessage('사진 접근 권한이 필요합니다.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsEditing: false,
    });
    if (picked.canceled || !picked.assets[0]) return;

    setBusy(true);
    try {
      const asset = picked.assets[0];
      const cropRect = computeCenterCrop3x4(asset.width ?? 0, asset.height ?? 0);
      const originalMime = originalMimeFromPicker(asset.mimeType);
      const originalSize = fileSize(asset.uri);
      const originalCheck = validateMemberPhotoUpload(originalMime, originalSize);
      if (!originalCheck.ok) throw new Error('원본 파일이 업로드 조건을 만족하지 않습니다.');

      const cropped = await ImageManipulator.manipulateAsync(
        asset.uri,
        [{
          crop: {
            originX: cropRect.x,
            originY: cropRect.y,
            width: cropRect.width,
            height: cropRect.height,
          },
        }],
        {
          compress: 0.9,
          format: ImageManipulator.SaveFormat.JPEG,
        },
      );
      const croppedMime = 'image/jpeg';
      const croppedSize = fileSize(cropped.uri);
      const croppedCheck = validateMemberPhotoUpload(croppedMime, croppedSize);
      if (!croppedCheck.ok) throw new Error('크롭 파일이 업로드 조건을 만족하지 않습니다.');
      if (originalSize > MEMBER_PHOTO_MAX_BYTES || croppedSize > MEMBER_PHOTO_MAX_BYTES) {
        throw new Error('파일 크기는 10MB 이하여야 합니다.');
      }

      const originalTarget = await api.localMemberPhotoUploadUrl(localId, {
        kind: 'original',
        mimeType: originalMime,
        size: originalSize,
      });
      const croppedTarget = await api.localMemberPhotoUploadUrl(localId, {
        kind: 'cropped',
        mimeType: croppedMime,
        size: croppedSize,
      });

      await putPreparedFile(asset.uri, originalTarget.uploadUrl, originalTarget.headers, () => {});
      await putPreparedFile(cropped.uri, croppedTarget.uploadUrl, croppedTarget.headers, () => {});

      await api.localMemberPhotoCommit(localId, {
        originalKey: originalTarget.key,
        croppedKey: croppedTarget.key,
        crop: cropRect,
      });

      setRevision((v) => v + 1);
      setMessage('증명사진을 저장했습니다.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '사진 저장에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }, [localId, memberProfileId]);

  const runDelete = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api.localMemberPhotoDelete(localId);
      setRevision((v) => v + 1);
      setMessage('증명사진을 삭제했습니다.');
    } catch {
      setMessage('사진 삭제에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  }, [localId]);

  return (
    <View style={styles.root}>
      <View style={styles.photoWrap}>
        <MemberPhoto
          key={revision}
          localId={localId}
          memberProfileId={memberProfileId}
          width={previewWidth}
          height={previewHeight}
        />
      </View>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="증명사진 선택"
          style={styles.button}
          disabled={busy}
          onPress={() => void runUpload()}
        >
          {busy ? (
            <ActivityIndicator color={LOCAL_COLORS.paper} />
          ) : (
            <Text style={styles.buttonLabelPrimary}>사진 선택</Text>
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="증명사진 삭제"
          style={styles.buttonSecondary}
          disabled={busy}
          onPress={() => void runDelete()}
        >
          <Text style={styles.buttonLabelSecondary}>삭제</Text>
        </Pressable>
      </View>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12, alignItems: 'flex-start', width: '100%', maxWidth: '100%' },
  photoWrap: { borderRadius: 6, overflow: 'hidden' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%' },
  button: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: LOCAL_COLORS.navy,
    borderRadius: 6,
  },
  buttonSecondary: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: LOCAL_COLORS.chipMutedBg,
    borderRadius: 6,
  },
  buttonLabelPrimary: { color: LOCAL_COLORS.paper, fontSize: 14, fontWeight: '600' },
  buttonLabelSecondary: { color: LOCAL_COLORS.ink, fontSize: 14, fontWeight: '600' },
  message: { fontSize: 13, color: LOCAL_COLORS.subtle, flexShrink: 1 },
});