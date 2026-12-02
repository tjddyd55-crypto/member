import { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, View, type ViewStyle } from 'react-native';
import { ApiError, api } from '../../api/client';
import { assertAspect3x4 } from './member-photo-crop';

/** Figma 토큰: light #edf2f6, subtle #66768a */
const SILHOUETTE_BG = '#edf2f6';
const SILHOUETTE_FG = '#66768a';

type Props = {
  localId: string;
  memberProfileId: string;
  width: number;
  height: number;
  variant?: 'cropped' | 'original';
  style?: ViewStyle;
};

function PhotoSilhouette({ width, height }: { width: number; height: number }) {
  const headSize = Math.min(width, height) * 0.36;
  return (
    <View style={[styles.silhouette, { width, height, backgroundColor: SILHOUETTE_BG }]}>
      <View
        style={{
          width: headSize,
          height: headSize,
          borderRadius: headSize / 2,
          backgroundColor: SILHOUETTE_FG,
          opacity: 0.35,
          marginTop: height * 0.14,
        }}
      />
      <View
        style={{
          width: width * 0.72,
          height: height * 0.28,
          borderTopLeftRadius: width * 0.36,
          borderTopRightRadius: width * 0.36,
          backgroundColor: SILHOUETTE_FG,
          opacity: 0.28,
          marginTop: height * 0.04,
        }}
      />
    </View>
  );
}

export function MemberPhoto({
  localId,
  memberProfileId,
  width,
  height,
  variant = 'cropped',
  style,
}: Props) {
  assertAspect3x4(width, height);
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const signed = await api.localMemberPhotoUrl(localId, memberProfileId, variant);
      setUri(signed.url);
    } catch (error) {
      if (variant === 'original' && error instanceof ApiError && error.status === 403) {
        try {
          const signed = await api.localMemberPhotoUrl(localId, memberProfileId, 'cropped');
          setUri(signed.url);
          return;
        } catch {
          setUri(null);
          setFailed(true);
          return;
        }
      }
      setUri(null);
      setFailed(true);
    }
  }, [localId, memberProfileId, variant]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!uri || failed) {
    return (
      <View style={style}>
        <PhotoSilhouette width={width} height={height} />
      </View>
    );
  }

  return (
    <View style={[{ width, height, overflow: 'hidden' }, style]}>
      <Image
        source={{ uri }}
        style={{ width, height }}
        resizeMode="cover"
        onError={() => {
          setFailed(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  silhouette: {
    alignItems: 'center',
    overflow: 'hidden',
    borderRadius: 4,
  },
});