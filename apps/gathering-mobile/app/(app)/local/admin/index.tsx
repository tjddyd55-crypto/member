import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ApiError, api } from '../../../../src/api/client';
import { ErrorState, LoadingState, Screen } from '../../../../src/design/ui';
import { isLocalAdminRole } from '../../../../src/features/local/admin-member-form';
import { MEMBER_BOOK_COLORS } from '../../../../src/features/local/member-book';
import { resolveLocalScreenView } from '../../../../src/features/local/state';

const NAVY = '#17315b';

const MENU = [
  { id: 'new', title: '회원 직접 등록', subtitle: '한 명씩 정보 입력', href: '/(app)/local/admin/member-new' as const },
  { id: 'import', title: '일괄 등록(CSV·엑셀)', subtitle: '미리보기 후 선택 등록', href: '/(app)/local/admin/import' as const },
] as const;

export default function LocalAdminHubScreen() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setStatus('loading');
    setMessage('');
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      if (view.phase !== 'D' || !me.affiliation?.local?.id) {
        setMessage('승인된 로컬 회원만 이용할 수 있습니다.');
        setStatus('error');
        return;
      }
      if (!isLocalAdminRole(me.membership?.role)) {
        setMessage('로컬 관리자만 회원 관리를 이용할 수 있습니다.');
        setStatus('error');
        return;
      }
      setStatus('ready');
    } catch (error) {
      setMessage(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : '권한을 확인하지 못했습니다.',
      );
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
        <Text numberOfLines={1} ellipsizeMode="tail" style={styles.title}>
          회원 관리
        </Text>
        <Text style={styles.subtitle}>로컬 관리자</Text>
      </View>
      <View style={styles.back} />
    </View>
  );

  if (status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingState />
      </Screen>
    );
  }

  if (status === 'error') {
    return (
      <Screen header={header}>
        <ErrorState message={message} onRetry={() => void load()} />
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {MENU.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            onPress={() => router.push(item.href)}
            style={styles.menuRow}
          >
            <View style={styles.menuAccent} />
            <View style={styles.menuText}>
              <Text style={styles.menuTitle} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={styles.menuSubtitle} numberOfLines={2}>
                {item.subtitle}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        ))}
        <View style={[styles.menuRow, styles.menuFuture]} accessibilityRole="text">
          <View style={[styles.menuAccent, styles.menuAccentMuted]} />
          <View style={styles.menuText}>
            <Text style={styles.menuTitleMuted} numberOfLines={2}>
              중복 회원·계정 연결
            </Text>
            <Text style={styles.menuSubtitle} numberOfLines={2}>
              추후 업데이트에서 제공됩니다.
            </Text>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: NAVY,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  back: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  backLabel: { color: '#ffffff', fontSize: 22 },
  titles: { flex: 1, minWidth: 0, alignItems: 'center' },
  title: { color: '#ffffff', fontSize: 20, fontWeight: '700' },
  subtitle: { color: '#d9e0e7', fontSize: 11 },
  scroll: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  content: { padding: 12, gap: 10 },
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
  menuFuture: { opacity: 0.85 },
  menuAccent: { width: 3, height: 36, borderRadius: 2, backgroundColor: MEMBER_BOOK_COLORS.gold },
  menuAccentMuted: { backgroundColor: MEMBER_BOOK_COLORS.line },
  menuText: { flex: 1, minWidth: 0, gap: 4 },
  menuTitle: { color: MEMBER_BOOK_COLORS.ink, fontSize: 16, fontWeight: '700' },
  menuTitleMuted: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 16, fontWeight: '700' },
  menuSubtitle: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13, flexShrink: 1 },
  chevron: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 22, fontWeight: '300' },
});