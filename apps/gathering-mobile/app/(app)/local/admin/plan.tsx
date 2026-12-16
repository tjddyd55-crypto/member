import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ApiError, api, request } from '../../../../src/api/client';
import { ErrorState, LoadingState, Screen } from '../../../../src/design/ui';
import { MEMBER_BOOK_COLORS } from '../../../../src/features/local/member-book';
import { resolveLocalScreenView } from '../../../../src/features/local/state';

const NAVY = MEMBER_BOOK_COLORS.navy;

type LocalPlan = {
  status: 'UNSET' | 'SCHEDULED' | 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  startsAt: string | null;
  expiresAt: string | null;
  quotaBytes: number;
  usedBytes: number;
  remainingBytes: number;
  overQuota: boolean;
  uploadsAllowed: boolean;
  policy: { annualFeeWon: number; storageQuotaBytes: number; invitationFree: boolean; smsBilledSeparately: boolean };
};

const STATUS_LABEL: Record<LocalPlan['status'], string> = {
  UNSET: '이용 중 (이용권 기록 없음)',
  SCHEDULED: '시작 예정',
  ACTIVE: '이용 중',
  EXPIRED: '기간 만료',
  REVOKED: '정지',
};

const gb = (bytes: number) => `${(bytes / 1_000_000_000).toFixed(2)}GB`;
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '-');

export default function LocalAdminPlanScreen() {
  const [plan, setPlan] = useState<LocalPlan | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setStatus('loading');
    setMessage('');
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      const id = me.affiliation?.local?.id ?? null;
      if (view.phase !== 'D' || !id) {
        setMessage('승인된 로컬 회원만 이용할 수 있습니다.');
        setStatus('error');
        return;
      }
      setPlan(await request<LocalPlan>(`/api/local/${id}/subscription`));
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof ApiError || error instanceof Error ? error.message : '이용권 정보를 불러오지 못했습니다.');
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
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/local/admin'))}
      >
        <Text style={styles.backLabel}>←</Text>
      </Pressable>
      <View style={styles.titles}>
        <Text numberOfLines={1} style={styles.title}>
          이용권·저장공간
        </Text>
      </View>
      <View style={styles.back} />
    </View>
  );

  if (status === 'loading') {
    return (
      <Screen flush header={header}>
        <LoadingState />
      </Screen>
    );
  }
  if (status === 'error' || !plan) {
    return (
      <Screen flush header={header}>
        <ErrorState message={message} onRetry={() => void load()} />
      </Screen>
    );
  }

  const ratio = plan.quotaBytes > 0 ? Math.min(1, plan.usedBytes / plan.quotaBytes) : 0;
  return (
    <Screen flush header={header}>
      <View style={styles.card} testID="local-plan-card">
        <Text style={styles.label}>이용권 상태</Text>
        <Text style={styles.value}>{STATUS_LABEL[plan.status]}</Text>
        <Text style={styles.label}>이용 기간</Text>
        <Text style={styles.value}>
          {day(plan.startsAt)} ~ {day(plan.expiresAt)}
        </Text>
        <Text style={styles.label}>저장공간</Text>
        <Text style={styles.value}>
          {gb(plan.usedBytes)} / {gb(plan.quotaBytes)} (남음 {gb(plan.remainingBytes)})
        </Text>
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${Math.round(ratio * 100)}%` }, plan.overQuota ? styles.barOver : null]} />
        </View>
        {plan.overQuota ? <Text style={styles.warn}>저장공간이 가득 차 새 파일을 올릴 수 없습니다.</Text> : null}
        {!plan.uploadsAllowed && !plan.overQuota ? (
          <Text style={styles.warn}>이용 기간이 끝나 새 파일을 올릴 수 없습니다. 기존 자료는 볼 수 있습니다.</Text>
        ) : null}
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>요금 안내</Text>
        <Text style={styles.value}>단체당 연 {plan.policy.annualFeeWon.toLocaleString('ko-KR')}원</Text>
        <Text style={styles.value}>저장공간 단체당 {gb(plan.policy.storageQuotaBytes)}</Text>
        {plan.policy.invitationFree ? <Text style={styles.value}>초대장 제작·링크 공유 무료</Text> : null}
        {plan.policy.smsBilledSeparately ? <Text style={styles.value}>문자는 별도 요금</Text> : null}
        <Text style={styles.note}>앱 안 결제는 아직 제공하지 않습니다. 갱신은 운영 담당자에게 문의해 주세요.</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: NAVY, paddingHorizontal: 8, paddingVertical: 4 },
  back: { width: 44, minHeight: 36, justifyContent: 'center', alignItems: 'center' },
  backLabel: { color: MEMBER_BOOK_COLORS.paper, fontSize: 22 },
  titles: { flex: 1 },
  title: { color: MEMBER_BOOK_COLORS.paper, fontSize: 18, fontWeight: '700' },
  card: { margin: 12, padding: 14, borderRadius: 12, backgroundColor: '#fff', gap: 4 },
  label: { marginTop: 6, fontSize: 12, color: '#667' },
  value: { fontSize: 15, color: '#122' },
  note: { marginTop: 8, fontSize: 12, color: '#667' },
  warn: { marginTop: 8, fontSize: 13, color: '#b3261e' },
  bar: { marginTop: 6, height: 8, borderRadius: 4, backgroundColor: '#e3e6ee', overflow: 'hidden' },
  barFill: { height: 8, backgroundColor: NAVY },
  barOver: { backgroundColor: '#b3261e' },
});
