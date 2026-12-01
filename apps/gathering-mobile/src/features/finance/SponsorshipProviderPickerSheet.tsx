import { theme } from '../../theme';
import { useMemo, useState } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, View } from 'react-native';
import type { GatheringMemberView } from '@member/contracts';
import { Body, Button, KeyboardSheet, TextField } from '../../design/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { phoneDigits } from '../../utils/phone';
import { CompactMemberRow } from '../group/CompactMemberRow';

export function SponsorshipProviderPickerSheet({
  visible,
  members,
  onClose,
  onPick,
}: {
  visible: boolean;
  members: GatheringMemberView[];
  onClose: () => void;
  onPick: (member: GatheringMemberView) => void;
}) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');

  const filtered = useMemo(
    () =>
      members.filter(
        (item) =>
          `${item.displayName} ${item.phone ?? ''} ${item.localDisplayName}`
            .toLocaleLowerCase()
            .includes(query.trim().toLocaleLowerCase()) ||
          (!!phoneDigits(query) && phoneDigits(item.phone ?? '').includes(phoneDigits(query))),
      ),
    [members, query],
  );

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardSheet>
        <View
          style={{
            backgroundColor: '#fff',
            padding: theme.layout.horizontalGutter,
            paddingLeft: theme.layout.horizontalGutter + insets.left,
            paddingRight: theme.layout.horizontalGutter + insets.right,
            paddingBottom: Math.max(theme.layout.horizontalGutter, insets.bottom),
            gap: 8,
            maxHeight: '85%',
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
          }}
        >
          <Body>제공 회원 선택</Body>
          <TextField label="회원 검색" value={query} onChangeText={setQuery} />
          <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
            {filtered.map((item) => (
              <Pressable
                key={item.membershipId}
                accessibilityRole="button"
                onPress={() => {
                  Keyboard.dismiss();
                  onPick(item);
                  onClose();
                  setQuery('');
                }}
              >
                <CompactMemberRow member={item} />
              </Pressable>
            ))}
          </ScrollView>
          <Button label="닫기" variant="text" onPress={onClose} />
        </View>
      </KeyboardSheet>
    </Modal>
  );
}