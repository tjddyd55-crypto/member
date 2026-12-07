import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { MEMBER_BOOK_COLORS } from './member-book';

type HubMenuItem = {
  id: string;
  title: string;
  subtitle: string;
  href?:
    | '/(app)/local/handover/successors'
    | '/(app)/local/handover/permissions'
    | '/(app)/local/handover/secretary'
    | '/(app)/local/handover/apply';
  disabled?: boolean;
};

/** 화면·테스트에서 로컬 인계 영역 식별용 */
export const LOCAL_HANDOVER_AREA_LABEL = '로컬 인계' as const;

const DISCLAIMER =
  '모임 차기 협의회장 인계와 다른 로컬 기능입니다' as const;

const MENU: HubMenuItem[] = [
  {
    id: 'successors',
    title: '차기 회장 지정·수락',
    subtitle: '연도·조직별 지정, 후보 수락·거절',
    href: '/(app)/local/handover/successors',
  },
  {
    id: 'preview',
    title: '차기 회장단 미리보기',
    subtitle: '지정 화면에서 미리보기를 이용할 수 있습니다',
    disabled: true,
  },
  {
    id: 'permissions',
    title: '권한 부여 관리',
    subtitle: '회원별 권한 부여·철회',
    href: '/(app)/local/handover/permissions',
  },
  {
    id: 'secretary',
    title: '사무국장 지정·명부 확정',
    subtitle: '연도·조직별 사무국장 지정·명부 확정',
    href: '/(app)/local/handover/secretary',
  },
  {
    id: 'apply',
    title: '인계 적용',
    subtitle: '효력일 도래 지정 적용·비상 인계 요청',
    href: '/(app)/local/handover/apply',
  },
];

export function LocalHandoverHubPane() {
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.disclaimer}>{DISCLAIMER}</Text>
      {MENU.map((item) => {
        const disabled = item.disabled === true;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => {
              if (item.href) router.push(item.href);
            }}
            style={[styles.menuRow, disabled ? styles.menuRowDisabled : null]}
          >
            <View style={styles.menuAccent} />
            <View style={styles.menuText}>
              <Text style={[styles.menuTitle, disabled ? styles.menuTitleDisabled : null]} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={styles.menuSubtitle} numberOfLines={2}>
                {item.subtitle}
              </Text>
            </View>
            {disabled ? null : <Text style={styles.chevron}>›</Text>}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  content: { padding: 12, gap: 10 },
  disclaimer: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13, marginBottom: 4 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: 12,
    gap: 10,
    minHeight: 64,
  },
  menuRowDisabled: { opacity: 0.55 },
  menuAccent: { width: 3, height: 36, borderRadius: 2, backgroundColor: MEMBER_BOOK_COLORS.gold },
  menuText: { flex: 1, minWidth: 0, gap: 4 },
  menuTitle: { color: MEMBER_BOOK_COLORS.ink, fontSize: 16, fontWeight: '700' },
  menuTitleDisabled: { color: MEMBER_BOOK_COLORS.subtle },
  menuSubtitle: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13, flexShrink: 1 },
  chevron: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 22, fontWeight: '300' },
});