import { useCallback, useEffect, useState } from 'react';
import { View, type ViewStyle } from 'react-native';
import { ApiError, api } from '../../api/client';
import { IdPhoto3x4 } from './IdPhoto3x4';
import { assertAspect3x4 } from './member-photo-crop';

type Props = {
  localId: string;
  memberProfileId: string;
  width: number;
  height: number;
  variant?: 'cropped' | 'original';
  style?: ViewStyle;
};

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

  const showUri = uri && !failed ? uri : null;

  return (
    <View style={style}>
      <IdPhoto3x4
        uri={showUri}
        width={width}
        height={height}
        onImageError={() => {
          setFailed(true);
        }}
      />
    </View>
  );
}