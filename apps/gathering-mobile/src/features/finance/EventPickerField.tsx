import { useMemo, useState } from 'react';
import { FlatList, Keyboard, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { GatheringFinanceEntryEvent } from '@member/contracts';
import { Body, Button, EmptyState, LoadingState, Notice, TextField } from '../../design/ui';
import { theme } from '../../theme';
import { findEntryEvent, formatEntryEventLabel } from './entry-form-events';

export const ENTRY_EVENT_FIELD_LABEL = '연결 행사';
export const ENTRY_EVENT_FIELD_NONE_TEXT = '선택 안 함 (어느 행사에도 포함 안 됨)';
export const ENTRY_EVENT_PICKER_NONE_TITLE = '행사 연결 안 함';
export const ENTRY_EVENT_PICKER_NONE_HINT = '어느 행사에도 포함하지 않음';

function eventDate(event: Pick<GatheringFinanceEntryEvent, 'startsAt'>) {
  return new Date(event.startsAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });
}

/**
 * 회계 입력·수정의 행사 연결 필드.
 * 폼에는 한 줄짜리 선택 칸만 두고, 누르면 전체 화면 행사 선택 화면을 연다.
 */
export function EventPickerField({
  events,
  loading,
  error,
  selectedId,
  onSelect,
  onRetry,
}: {
  events: GatheringFinanceEntryEvent[];
  loading: boolean;
  error: string;
  selectedId: string | null;
  onSelect: (eventId: string | null) => void;
  onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = findEntryEvent(events, selectedId);

  let valueText = ENTRY_EVENT_FIELD_NONE_TEXT;
  if (selected) valueText = formatEntryEventLabel(selected);
  else if (selectedId) valueText = loading ? '불러오는 중…' : '연결된 행사';

  return (
    <View style={styles.fieldWrap}>
      <Body>{ENTRY_EVENT_FIELD_LABEL} (선택)</Body>
      {error ? (
        <View style={styles.errorRow}>
          <Notice>{error}</Notice>
          <Button label="다시 시도" variant="text" onPress={onRetry} />
        </View>
      ) : (
        <View style={styles.fieldRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${ENTRY_EVENT_FIELD_LABEL}: ${valueText}. 행사 선택 화면 열기`}
            onPress={() => {
              Keyboard.dismiss();
              setOpen(true);
            }}
            style={({ pressed }) => [styles.field, pressed ? styles.fieldPressed : null]}
          >
            <Text
              numberOfLines={2}
              style={[styles.fieldValue, !selectedId ? styles.fieldValueNone : null]}
            >
              {valueText}
            </Text>
            <Text style={styles.fieldAction}>{selectedId ? '변경' : '행사 선택'}</Text>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.accent} />
          </Pressable>
          {selectedId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="행사 연결 해제"
              hitSlop={8}
              onPress={() => onSelect(null)}
              style={styles.clearButton}
            >
              <Text style={styles.clearText}>해제</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      <EventPickerModal
        visible={open}
        events={events}
        loading={loading}
        selectedId={selectedId}
        onClose={() => setOpen(false)}
        onSelect={(eventId) => {
          onSelect(eventId);
          setOpen(false);
        }}
      />
    </View>
  );
}

function EventPickerModal({
  visible,
  events,
  loading,
  selectedId,
  onClose,
  onSelect,
}: {
  visible: boolean;
  events: GatheringFinanceEntryEvent[];
  loading: boolean;
  selectedId: string | null;
  onClose: () => void;
  onSelect: (eventId: string | null) => void;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return events;
    return events.filter((event) =>
      `${event.title} ${eventDate(event)} ${formatEntryEventLabel(event)}`
        .toLocaleLowerCase()
        .includes(q),
    );
  }, [events, query]);

  const close = () => {
    Keyboard.dismiss();
    setQuery('');
    onClose();
  };

  const pick = (eventId: string | null) => {
    Keyboard.dismiss();
    setQuery('');
    onSelect(eventId);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={close}
    >
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="닫기"
            hitSlop={8}
            onPress={close}
            style={styles.headerButton}
          >
            <Ionicons name="chevron-back" size={26} color={theme.colors.text.primary} />
          </Pressable>
          <Text style={styles.headerTitle} accessibilityRole="header">
            행사 선택
          </Text>
          <View style={styles.headerButton} />
        </View>

        <View style={styles.searchWrap}>
          <TextField
            label="행사 검색"
            placeholder="행사명 또는 날짜"
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            returnKeyType="search"
          />
        </View>

        {loading ? (
          <LoadingState />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(event) => event.id}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListHeaderComponent={
              query.trim() ? null : (
                <PickerRow
                  title={ENTRY_EVENT_PICKER_NONE_TITLE}
                  subtitle={ENTRY_EVENT_PICKER_NONE_HINT}
                  selected={!selectedId}
                  onPress={() => pick(null)}
                />
              )
            }
            renderItem={({ item }) => (
              <PickerRow
                title={item.title}
                subtitle={`${eventDate(item)}${item.status === 'CANCELLED' ? ' · 취소된 행사' : ''}`}
                selected={selectedId === item.id}
                onPress={() => pick(item.id)}
              />
            )}
            ListEmptyComponent={
              <EmptyState
                title={events.length === 0 ? '등록된 행사가 없습니다' : '검색 결과가 없습니다'}
              />
            }
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

function PickerRow({
  title,
  subtitle,
  selected,
  onPress,
}: {
  title: string;
  subtitle: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
    >
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, selected ? styles.rowTitleSelected : null]} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.rowSubtitle}>{subtitle}</Text>
      </View>
      {selected ? <Ionicons name="checkmark" size={22} color={theme.colors.accent} /> : null}
    </Pressable>
  );
}

const GUTTER = theme.layout.horizontalGutter;

const styles = StyleSheet.create({
  fieldWrap: { gap: theme.space[8] },
  errorRow: { gap: theme.space[4] },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space[8] },
  field: {
    flex: 1,
    minHeight: theme.layout.inputMinHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[8],
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.radius[12],
    backgroundColor: theme.colors.bg.default,
  },
  fieldPressed: { backgroundColor: theme.colors.bg.subtle },
  fieldValue: { ...theme.typography.body, flex: 1, color: theme.colors.text.primary },
  fieldValueNone: { color: theme.colors.text.secondary ?? theme.colors.text.primary },
  fieldAction: { ...theme.typography.bodySmall, fontWeight: '600', color: theme.colors.accent },
  clearButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  clearText: { ...theme.typography.bodySmall, fontWeight: '600', color: theme.colors.text.primary },
  screen: { flex: 1, backgroundColor: theme.colors.bg.default },
  header: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border.default,
  },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    ...theme.typography.sectionTitle,
    flex: 1,
    textAlign: 'center',
    color: theme.colors.text.primary,
  },
  searchWrap: { paddingHorizontal: GUTTER, paddingTop: theme.space[12], paddingBottom: theme.space[4] },
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[12],
    paddingHorizontal: GUTTER,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border.default,
    backgroundColor: theme.colors.bg.default,
  },
  rowPressed: { backgroundColor: theme.colors.bg.subtle },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { ...theme.typography.body, color: theme.colors.text.primary },
  rowTitleSelected: { fontWeight: '700', color: theme.colors.accent },
  rowSubtitle: { ...theme.typography.bodySmall, color: theme.colors.text.secondary ?? theme.colors.text.primary },
});
