import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '../../../../src/design/ui';
import { MemberBookListPane } from '../../../../src/features/local/MemberBookListPane';
import { MEMBER_BOOK_COLORS } from '../../../../src/features/local/member-book';

export default function LocalMembersScreen() {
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
        <Text style={styles.title}>회원수첩</Text>
        <Text style={styles.subtitle}>원본형 명부</Text>
      </View>
      <View style={styles.back} />
    </View>
  );

  return (
    <Screen header={header} scroll={false}>
      <MemberBookListPane />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: MEMBER_BOOK_COLORS.navy,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  back: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  backLabel: { color: '#ffffff', fontSize: 22 },
  titles: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { color: '#ffffff', fontSize: 20, fontWeight: '700' },
  subtitle: { color: '#d9e0e7', fontSize: 11 },
});