import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { ApiError, api } from '../../api/client';
import { Notice } from '../../design/ui';
import { MEMBER_BOOK_COLORS } from './member-book';

type Props = { localId: string };

export function MyInfoSmsConsentSection({ localId }: Props) {
  const [consented, setConsented] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setMessage('');
    try {
      const row = await api.localSmsMyConsentGet(localId);
      setConsented(row.consented);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : '동의 상태를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [localId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (next: boolean) => {
    setSaving(true);
    setMessage('');
    try {
      const row = await api.localSmsMyConsentPut(localId, next);
      setConsented(row.consented);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : '저장하지 못했습니다.');
      await load();
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.row}>
        <ActivityIndicator color={MEMBER_BOOK_COLORS.navy} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: consented, disabled: saving }}
        onPress={() => void save(!consented)}
        style={styles.row}
      >
        <Text style={styles.label}>문자 수신 동의</Text>
        <Switch
          accessibilityLabel="문자 수신 동의"
          value={consented}
          disabled={saving}
          onValueChange={(value) => void save(value)}
        />
      </Pressable>
      <Text style={styles.hint}>로컬 관리자가 보내는 안내 문자 수신 여부입니다. 실제 발송은 비활성 상태입니다.</Text>
      {message ? <Notice>{message}</Notice> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { color: MEMBER_BOOK_COLORS.ink, fontSize: 15, fontWeight: '600', flex: 1 },
  hint: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12, lineHeight: 18 },
});