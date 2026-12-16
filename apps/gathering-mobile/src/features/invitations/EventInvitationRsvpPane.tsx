import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api, type GatheringInvitationRsvpSummary } from '../../api/client';
import { theme } from '../../theme';

/// STEP14 INV-E: 초대장 RSVP 현황. 앱 출석(GatheringEventAttendance)과 나란히 보여 주기만 하며 출석 데이터는 읽지도 쓰지도 않는다.
export function EventInvitationRsvpPane({
  groupId,
  eventId,
  appCounts,
}: {
  groupId: string;
  eventId: string;
  appCounts: { attending: number; declined: number; undecided: number };
}) {
  const [summary, setSummary] = useState<GatheringInvitationRsvpSummary | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setSummary(await api.getEventInvitationRsvpSummary(groupId, eventId));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [groupId, eventId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <View style={styles.box} accessibilityLabel="초대장 응답과 앱 출석">
      <View style={styles.col}>
        <Text style={styles.title}>초대장 응답</Text>
        {summary ? (
          <>
            <Text style={styles.line}>참석 {summary.yes}</Text>
            <Text style={styles.line}>불참 {summary.no}</Text>
            <Text style={styles.line}>미정 {summary.maybe}</Text>
            <Text style={styles.sub}>
              초대 응답 {summary.invitedResponded} · 미응답 {summary.invitedPending} · 공개 링크 {summary.publicResponded}
            </Text>
          </>
        ) : (
          <Text style={styles.sub}>{failed ? '불러오지 못했습니다.' : '불러오는 중…'}</Text>
        )}
      </View>
      <View style={styles.divider} />
      <View style={styles.col}>
        <Text style={styles.title}>앱 출석</Text>
        <Text style={styles.line}>참석 {appCounts.attending}</Text>
        <Text style={styles.line}>불참 {appCounts.declined}</Text>
        <Text style={styles.line}>미정 {appCounts.undecided}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border.default,
    paddingVertical: 10,
    gap: 12,
  },
  col: { flex: 1, gap: 2 },
  divider: { width: 1, backgroundColor: theme.colors.border.default },
  title: { fontSize: 15, fontWeight: '700', color: theme.colors.text.primary, marginBottom: 4 },
  line: { fontSize: 14, color: theme.colors.text.primary },
  sub: { fontSize: 12, color: theme.colors.text.secondary, marginTop: 4 },
});
