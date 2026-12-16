import { StyleSheet, Text, View } from 'react-native';
import { IdPhoto3x4 } from './IdPhoto3x4';
import { MemberPhoto } from './MemberPhoto';
import { LOCAL_COLORS, LOCAL_PHOTO_SIZES } from './local-tokens';
import {
  formatYearLabel,
  gridCaption,
  presidentAccessibilityLabel,
  type PresidentEntry,
} from './presidents';

type Props = {
  localId: string;
  entry: PresidentEntry;
  cellWidth: number;
};

const PHOTO = LOCAL_PHOTO_SIZES.presidentsOb;

export function PresidentGridCell({ localId, entry, cellWidth }: Props) {
  return (
    <View
      style={[styles.cell, { width: cellWidth }]}
      accessibilityLabel={presidentAccessibilityLabel(entry)}
      accessible
    >
      <View style={styles.photoWrap}>
        {entry.memberProfileId ? (
          <MemberPhoto
            localId={localId}
            memberProfileId={entry.memberProfileId}
            width={PHOTO.width}
            height={PHOTO.height}
          />
        ) : (
          <IdPhoto3x4 width={PHOTO.width} height={PHOTO.height} />
        )}
      </View>
      <Text numberOfLines={2} ellipsizeMode="tail" style={styles.caption}>
        {gridCaption(entry)}
      </Text>
      <Text style={styles.year}>{formatYearLabel(entry)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cell: { alignItems: 'center', gap: 4 },
  photoWrap: { alignItems: 'center' },
  caption: {
    color: LOCAL_COLORS.ink,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    width: '100%',
  },
  year: { color: LOCAL_COLORS.subtle, fontSize: 10, textAlign: 'center' },
});