import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Body, Button } from '../../design/ui';
import { theme } from '../../theme';
import { financeColors } from './financeTheme';

/**
 * 재무 입력 공통: 이름 직접 입력칸(왼쪽) + '회원 선택' 버튼(오른쪽) 한 줄.
 * 수입·지출 '관련 회원 (선택)'과 찬조·협찬 '제공자'가 같은 모양·동작을 쓰도록 공유한다.
 */
export const MEMBER_OR_DIRECT_PLACEHOLDER = '이름 직접 입력 또는 회원 선택';

export function MemberOrDirectInputField({
  label,
  accessibilityLabel,
  value,
  linked,
  onChangeText,
  onPressSelect,
}: {
  label: string;
  accessibilityLabel: string;
  /** 입력칸에 보이는 이름 (직접 입력 또는 선택한 회원 이름) */
  value: string;
  /** 회원 목록에서 골라 연결된 상태인지 */
  linked: boolean;
  onChangeText: (value: string) => void;
  onPressSelect: () => void;
}) {
  return (
    <View style={styles.field}>
      <Body>{label}</Body>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel={accessibilityLabel}
          placeholder={MEMBER_OR_DIRECT_PLACEHOLDER}
          placeholderTextColor={financeColors.metaLight}
          value={value}
          onChangeText={onChangeText}
          maxLength={60}
          style={styles.input}
        />
        <Button label="회원 선택" variant="secondary" onPress={onPressSelect} />
      </View>
      {linked ? (
        <Text style={styles.linked}>회원 목록에서 선택됨 · 이름을 고치면 직접 입력으로 바뀝니다</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: theme.space[12] },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space[8] },
  input: {
    flex: 1,
    minHeight: theme.layout.inputMinHeight,
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    borderRadius: theme.radius[12],
    paddingHorizontal: theme.layout.horizontalGutter,
    ...theme.typography.body,
    color: financeColors.itemTitle,
    backgroundColor: theme.colors.bg.default,
  },
  linked: { ...theme.typography.bodySmall, color: financeColors.meta },
});
