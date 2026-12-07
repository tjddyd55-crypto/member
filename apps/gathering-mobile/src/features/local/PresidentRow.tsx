import { StyleSheet, Text, View } from 'react-native';
import { theme } from '../../theme';
import { IdPhoto3x4 } from './IdPhoto3x4';
import { MemberPhoto } from './MemberPhoto';
import { LOCAL_COLORS, LOCAL_PHOTO_SIZES } from './local-tokens';
import {
  formatTermLabel,
  formatYearLabel,
  officersLines,
  presidentAccessibilityLabel,
  type PresidentEntry,
} from './presidents';

type Props = {
  localId: string;
  entry: PresidentEntry;
};

const PHOTO = LOCAL_PHOTO_SIZES.presidentsActiveYb;

export function PresidentRow({ localId, entry }: Props) {
  const year = formatYearLabel(entry);
  const termLabel = formatTermLabel(entry);
  const lines = officersLines(entry);

  return (
    <View
      style={styles.row}
      accessibilityLabel={presidentAccessibilityLabel(entry)}
      accessible
    >
      {entry.memberProfileId ? (
        <MemberPhoto
          localId={localId}
          memberProfileId={entry.memberProfileId}
          width={PHOTO.width}
          height={PHOTO.height}
          style={styles.photo}
        />
      ) : (
        <IdPhoto3x4 width={PHOTO.width} height={PHOTO.height} style={styles.photo} />
      )}
      <View style={styles.identity}>
        {termLabel ? <Text style={styles.term}>{termLabel}</Text> : null}
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.name}>
          {entry.name}
        </Text>
        <Text style={styles.year}>({year})</Text>
      </View>
      <View style={styles.divider} />
      <View style={styles.officers}>
        {lines.length === 0 ? (
          <Text style={styles.officersEmpty}>—</Text>
        ) : (
          lines.map((line) => (
            <Text key={line} numberOfLines={2} ellipsizeMode="tail" style={styles.officerLine}>
              {line}
            </Text>
          ))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.space[12],
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingVertical: theme.space[12],
    backgroundColor: LOCAL_COLORS.paper,
  },
  photo: { borderRadius: 4 },
  identity: { width: 72, gap: theme.space[4] },
  term: { color: LOCAL_COLORS.ink, fontSize: 13, fontWeight: '700' },
  name: { color: LOCAL_COLORS.ink, fontSize: 15, fontWeight: '700' },
  year: { color: LOCAL_COLORS.subtle, fontSize: 12 },
  divider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    backgroundColor: LOCAL_COLORS.line,
    marginVertical: theme.space[4],
  },
  officers: { flex: 1, minWidth: 0, gap: theme.space[4], justifyContent: 'center' },
  officerLine: { color: LOCAL_COLORS.ink, fontSize: 12, lineHeight: 17 },
  officersEmpty: { color: LOCAL_COLORS.subtle, fontSize: 12 },
});