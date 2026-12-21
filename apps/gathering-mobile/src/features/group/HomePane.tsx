import { useInvalidatedRefresh, useRefreshLoad } from '../../state/useInvalidatedRefresh';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { GatheringGroupDetail, GatheringHomeSummary } from '@member/contracts';
import { api } from '../../api/client';
import { Button, EmptyState, ErrorState, LoadingState, Notice } from '../../design/ui';
import { theme } from '../../theme';
import { formatWon } from '../finance/amount';
import {
  balanceCardDisplay,
  featuredEventSection,
  homeYearStatusLabel,
  officersBoardSubtitle,
  presidentHeadline,
  type HomeTabView,
} from './home-view';

function formatEventWhen(iso: string) {
  const date = new Date(iso);
  return date.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function HomePane({ group }: { group: GatheringGroupDetail }) {
  const [home, setHome] = useState<GatheringHomeSummary | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const readHome = useCallback(async () => {
    setMessage('');
    setStatus('loading');
    try {
      const result = await api.home(group.id);
      setHome(result);
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '홈을 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [group.id]);

  const refreshHome = useRefreshLoad(readHome);
  useInvalidatedRefresh(group.id, 'all', refreshHome);

  const openTab = (view: HomeTabView) => {
    router.setParams({ view });
  };

  if (status === 'loading' && !home) {
    return <LoadingState />;
  }
  if (status === 'error' && !home) {
    return <ErrorState message={message} onRetry={() => void refreshHome()} />;
  }
  if (!home) {
    return <EmptyState title="홈 정보가 없습니다" />;
  }

  const statusChip = home.year ? homeYearStatusLabel(home.year.status) : null;
  const featured = featuredEventSection(home.nextEvent, home.recentEvent);
  const balance = balanceCardDisplay(home.balanceWon, Boolean(home.year));
  const president = presidentHeadline(home.officers);
  const officersSubtitle = officersBoardSubtitle(home.year?.label, home.officers.count);

  return (
    <View style={styles.stack}>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.sectionTitle}>올해 집행부</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/(app)/groups/${group.id}/settings?section=officers`)}
          >
            <Text style={styles.link}>전체 보기</Text>
          </Pressable>
        </View>
        <Text style={styles.presidentName}>
          {president.title} · {president.name}
        </Text>
        <View style={styles.yearRow}>
          <Text style={styles.eventMeta}>{officersSubtitle}</Text>
          {statusChip ? (
            <View style={styles.chip}>
              <Text style={styles.chipText}>{statusChip}</Text>
            </View>
          ) : null}
          {home.hasArchive ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="지난 기록"
              style={styles.archiveLink}
              onPress={() => router.push(`/(app)/groups/${group.id}/finance/archive`)}
            >
              <Text style={styles.archiveText}>지난 기록 ›</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>한눈에 보는 올해</Text>
        <View style={styles.statsGrid}>
          <StatCard
            label="회원"
            value={`${home.counts.activeMembers}명`}
            hint="현재 활동 회원"
            onPress={() => openTab('members')}
          />
          <StatCard
            label="행사"
            value={`${home.counts.eventsThisYear}건`}
            hint="올해 행사"
            onPress={() => openTab('schedule')}
          />
          <StatCard
            label="사진"
            value={`${home.counts.photosThisYear}장`}
            hint="올해 등록"
            onPress={() => openTab('photos')}
          />
          {balance.mode === 'hidden' ? null : balance.mode === 'denied' ? (
            <View style={styles.statCard} accessibilityLabel="현재 잔액 권한 없음">
              <Text style={styles.statLabel}>현재 잔액</Text>
              <Text style={styles.statDenied}>권한 없음</Text>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => openTab('finance')}
              style={styles.statCard}
            >
              <Text style={styles.statLabel}>현재 잔액</Text>
              <Text style={styles.statValue} adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={1}>{formatWon(balance.amountWon)}</Text>
            </Pressable>
          )}
        </View>
      </View>

      {featured ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{featured.title}</Text>
          <Pressable
            accessibilityRole="button"
            style={styles.eventRow}
            onPress={() =>
              router.push(`/(app)/groups/${group.id}/events/${featured.event.id}`)
            }
          >
            <Text style={styles.eventTitle}>{featured.event.title}</Text>
            <Text style={styles.eventMeta}>{formatEventWhen(featured.event.startsAt)}</Text>
            {featured.event.place ? (
              <Text style={styles.eventMeta} numberOfLines={1}>
                {featured.event.place}
              </Text>
            ) : null}
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>다가오는 행사</Text>
          <Text style={styles.eventMeta}>등록된 행사가 없습니다</Text>
        </View>
      )}

      {!home.year ? (
        <Notice>회계 연도가 아직 없습니다. 장부를 열면 올해 집계가 표시됩니다.</Notice>
      ) : null}

      {status === 'error' ? (
        <View style={styles.reloadRow}>
          <Text style={styles.eventMeta}>{message}</Text>
          <Button label="다시 불러오기" variant="secondary" onPress={() => void refreshHome()} />
        </View>
      ) : null}
    </View>
  );
}

function StatCard({
  label,
  value,
  hint,
  onPress,
}: {
  label: string;
  value: string;
  hint: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={1}>{value}</Text>
      <Text style={styles.statHint}>{hint}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stack: { gap: theme.space[16], paddingBottom: theme.space[16] },
  yearRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: theme.colors.bg.subtle, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  chipText: { color: theme.colors.text.secondary, fontSize: 12, fontWeight: '600' },
  archiveLink: { marginLeft: 'auto', paddingVertical: 8 },
  archiveText: { color: theme.colors.text.primary, fontSize: 14, fontWeight: '600' },
  card: {
    gap: theme.space[8],
    padding: theme.space[16],
    borderRadius: theme.radius[12],
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    backgroundColor: theme.colors.bg.default,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space[8],
  },
  sectionTitle: { ...theme.typography.cardTitle, color: theme.colors.text.primary },
  link: { fontSize: 14, fontWeight: '600', color: theme.colors.accent },
  presidentName: { fontSize: 16, fontWeight: '700', color: theme.colors.text.primary },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.space[8],
  },
  statCard: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 0,
    minHeight: 84,
    gap: 2,
    paddingVertical: theme.space[8],
    paddingHorizontal: theme.space[8],
    borderRadius: theme.radius[8],
    backgroundColor: theme.colors.bg.subtle,
  },
  statLabel: { fontSize: 13, fontWeight: '600', color: theme.colors.text.secondary },
  statLabel: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.85)' },
  statValue: { fontSize: 18, fontWeight: '700', color: theme.colors.text.primary },
  statDenied: { fontSize: 16, fontWeight: '700', color: theme.colors.text.secondary },
  statHint: { fontSize: 12, color: theme.colors.text.secondary },
  eventRow: { gap: 4 },
  eventTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text.primary },
  eventMeta: { fontSize: 14, color: theme.colors.text.secondary },
  reloadRow: { gap: theme.space[8] },
});