import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { MEMBER_PHOTO_MAX_BYTES, validateMemberPhotoUpload } from '@member/gathering-domain';
import { api } from '../../api/client';
import { putPreparedFile } from '../media/prepare';
import { MemberPhoto } from './MemberPhoto';
import { computeCenterCrop3x4 } from './member-photo-crop';

type Props = {
  localId: string;
  memberProfileId: string;
  previewWidth?: number;
  previewHeight?: number;
};

function fileSize(uri: string) {
  const size = new File(uri).size;
  if (typeof size !== 'number' || size <= 0) throw new Error('파일 크기를 확인하지 못했습니다.');
  return size;
}

export function MemberPhotoEditor({
  localId,
  memberProfileId,
  previewWidth = 72,
  previewHeight = 96,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const runUpload = useCallback(async () => {
    setMessage(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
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
      const originalMime = asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';

      const originalManip = await ImageManipulator.manipulateAsync(asset.uri, [], {
        compress: 0.92,
        format: originalMime === 'image/png'
          ? ImageManipulator.SaveFormat.PNG
          : ImageManipulator.SaveFormat.JPEG,
      });
      const originalSize = fileSize(originalManip.uri);
      const originalCheck = validateMemberPhotoUpload(originalMime, originalSize);
      if (!originalCheck.ok) throw new Error('원본 파일이 업로드 조건을 만족하지 않습니다.');

      const cropped = await ImageManipulator.manipulateAsync(
        originalManip.uri,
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

      await putPreparedFile(originalManip.uri, originalTarget.uploadUrl, originalTarget.headers, () => {});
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
      <MemberPhoto
        key={revision}
        localId={localId}
        memberProfileId={memberProfileId}
        width={previewWidth}
        height={previewHeight}
      />
      <View style={styles.actions}>
        <Pressable style={styles.button} disabled={busy} onPress={() => void runUpload()}>
          {busy ? <ActivityIndicator /> : <Text style={styles.buttonLabel}>사진 선택</Text>}
        </Pressable>
        <Pressable style={styles.buttonSecondary} disabled={busy} onPress={() => void runDelete()}>
          <Text style={styles.buttonLabel}>삭제</Text>
        </Pressable>
      </View>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  actions: { flexDirection: 'row', gap: 8 },
  button: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#1B3A6B',
    borderRadius: 6,
  },
  buttonSecondary: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#E4E7EB',
    borderRadius: 6,
  },
  buttonLabel: { color: '#1F2933', fontSize: 14 },
  message: { fontSize: 13, color: '#616E7C' },
});