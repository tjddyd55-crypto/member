import { SHOW_INVITATIONS } from '../../invitations/visibility';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api } from '../../../api/client';
import { theme } from '../../../theme';

type Plan = Awaited<ReturnType<typeof api.subscription>>;

const STATUS_LABEL: Record<string, string> = { ACTIVE: '이용 중', EXPIRED: '기간 만료', NONE: '이용권 없음' };
const gb = (bytes: number) => `${(bytes / 1_000_000_000).toFixed(2)}GB`;

/** STEP15: 모임 이용권 상태·만료·저장공간(초대장 용량 포함)과 공통 정책 표시. 결제 기능 없음. */
export function PlanSummary({ groupId }: { groupId: string }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  useEffect(() => {
    let active = true;
    api
      .subscription(groupId)
      .then((row) => {
        if (active) setPlan(row);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [groupId]);
  if (!plan) return null;
  const fee = plan.policy?.annualFeeWon ?? 60_000;
  return (
    <View style={styles.card} testID="group-plan-summary">
      <Text style={styles.title}>이용권·저장공간</Text>
      <Text style={styles.line}>
        상태 {STATUS_LABEL[plan.status] ?? plan.status} · 만료 {plan.expiresAt ? plan.expiresAt.slice(0, 10) : '-'}
      </Text>
      <Text style={styles.line}>
        저장공간 {gb(plan.usedBytes)} / {gb(plan.quotaBytes)}
      </Text>
      {!plan.uploadsAllowed ? (
        <Text style={styles.warn}>지금은 새 자료를 올릴 수 없습니다. 기존 자료는 볼 수 있습니다.</Text>
      ) : null}
      <Text style={styles.note}>
        단체당 연 {fee.toLocaleString('ko-KR')}원 · 저장공간 단체당 50GB{SHOW_INVITATIONS ? ' · 초대장 무료 · 문자 별도 요금' : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: theme.space[12], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border.default, gap: 4 },
  title: { fontSize: 15, fontWeight: '700', color: theme.colors.text.primary },
  line: { fontSize: 14, color: theme.colors.text.primary },
  warn: { fontSize: 13, color: '#b3261e' },
  note: { fontSize: 12, color: theme.colors.text.primary },
});
