import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from  '../../../../src/design/ui';
import { LOCAL_COLORS } from  '../../../../src/features/local/local-tokens';
import { SchedulePane } from  '../../../../src/features/local/SchedulePane';

export default function LocalScheduleScreen() {
  const header = (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로"
        style={styles.back}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/local'))}
      >
        <Text style={styles.backLabel}>←</Text>
      </Pressable>
      <View style={styles.titles}>
        <Text accessibilityLabel={`일정 · 공지 · 로컬 · 모임 일정`} style={styles.title}>일정 · 공지</Text>
      </View>
      <View style={styles.back} />
    </View>
  );

  return (
    <Screen flush header={header} scroll={false}>
      <SchedulePane />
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
    paddingVertical: 4,
  },
  back: { width: 44, minHeight: 36, justifyContent: 'center', alignItems: 'center' },
  backLabel: { color: LOCAL_COLORS.paper, fontSize: 22 },
  titles: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { color: LOCAL_COLORS.paper, fontSize: 17, fontWeight: '700' },
  subtitle: { color: LOCAL_COLORS.line, fontSize: 11 },
});
