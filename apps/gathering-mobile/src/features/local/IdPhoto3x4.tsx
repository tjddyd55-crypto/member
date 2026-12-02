import { Image, StyleSheet, View, type ViewStyle } from 'react-native';
import { LOCAL_COLORS, localPhotoBox3x4 } from './local-tokens';
import { assertAspect3x4 } from './member-photo-crop';

type Props = {
  uri?: string | null;
  width: number;
  height?: number;
  borderRadius?: number;
  borderColor?: string;
  borderWidth?: number;
  style?: ViewStyle;
  accessibilityLabel?: string;
  onImageError?: () => void;
};

function PhotoSilhouette({
  width,
  height,
  borderRadius,
}: {
  width: number;
  height: number;
  borderRadius: number;
}) {
  const headSize = Math.min(width, height) * 0.36;
  return (
    <View
      style={[
        styles.silhouette,
        { width, height, backgroundColor: LOCAL_COLORS.light, borderRadius },
      ]}
      accessibilityLabel="증명사진 없음"
    >
      <View
        style={{
          width: headSize,
          height: headSize,
          borderRadius: headSize / 2,
          backgroundColor: LOCAL_COLORS.subtle,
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
          backgroundColor: LOCAL_COLORS.subtle,
          opacity: 0.28,
          marginTop: height * 0.04,
        }}
      />
    </View>
  );
}

const DEFAULT_RADIUS = 4;

export function IdPhoto3x4({
  uri,
  width,
  height: heightOverride,
  borderRadius = DEFAULT_RADIUS,
  borderColor,
  borderWidth,
  style,
  accessibilityLabel,
  onImageError,
}: Props) {
  const height = heightOverride ?? localPhotoBox3x4(width).height;
  assertAspect3x4(width, height);

  const frameStyle: ViewStyle = {
    width,
    height,
    overflow: 'hidden',
    borderRadius,
    ...(borderColor != null && borderWidth != null
      ? { borderColor, borderWidth }
      : {}),
  };

  if (!uri?.trim()) {
    return (
      <View style={[frameStyle, style]} accessibilityLabel={accessibilityLabel}>
        <PhotoSilhouette width={width} height={height} borderRadius={borderRadius} />
      </View>
    );
  }

  return (
    <View
      style={[frameStyle, style]}
      accessibilityLabel={accessibilityLabel}
      accessible={!!accessibilityLabel}
    >
      <Image
        source={{ uri }}
        style={{ width, height }}
        resizeMode="cover"
        onError={onImageError}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  silhouette: {
    alignItems: 'center',
    overflow: 'hidden',
  },
});