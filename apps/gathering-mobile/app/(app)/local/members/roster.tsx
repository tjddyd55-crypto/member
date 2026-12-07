import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '../../../../src/design/ui';
import { LOCAL_COLORS } from '../../../../src/features/local/local-tokens';
import { PositionRosterPane } from '../../../../src/features/local/PositionRosterPane';

export default function LocalPositionRosterScreen() {
  const header = (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로"
        style={styles.back}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/local/members'))}
      >
        <Text style={styles.backLabel}>←</Text>
      </Pressable>
      <View style={styles.titles}>
        <Text style={styles.title}>연도별 명부</Text>
        <Text style={styles.subtitle}>현역 · 특우</Text>
      </View>
      <View style={styles.back} />
    </View>
  );

  return (
    <Screen header={header} scroll={false}>
      <PositionRosterPane />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: LOCAL_COLORS.navy,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  back: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  backLabel: { color: LOCAL_COLORS.paper, fontSize: 22 },
  titles: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { color: LOCAL_COLORS.paper, fontSize: 20, fontWeight: '700' },
  subtitle: { color: LOCAL_COLORS.line, fontSize: 11 },
});