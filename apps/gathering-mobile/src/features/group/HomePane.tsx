import { useInvalidatedRefresh, useRefreshLoad } from '../../state/useInvalidatedRefresh';
import { useCallback, useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { GatheringGroupDetail, GatheringHomeSummary } from '@member/contracts';
import { api } from '../../api/client';
import { Button, EmptyState, ErrorState, LoadingState, Notice } from '../../design/ui';
import { theme } from '../../theme';
import { formatWon } from '../finance/amount';
import {
  balanceCardDisplay,
  featuredEventSection,
  homeYearOperatingLabel,
  homeYearStatusLabel,
  officersBoardSubtitle,
  presidentHeadline,
  quickActionTiles,
  type HomeTabView,
} from './home-view';

const NAVY = '#1B3A6B';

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

function quickActionIcon(key: string): ComponentProps<typeof Ionicons>['name'] {
  switch (key) {
    case 'EVENT_CREATE':
      return 'calendar-outline';
    case 'PHOTO_UPLOAD':
      return 'images-outline';
    case 'TRANSACTION_ADD':
      return 'wallet-outline';
    case 'SPONSORSHIP_ADD':
      return 'gift-outline';
    case 'MEMBER_MANAGE':
      return 'people-outline';
    default:
      return 'ellipse-outline';
  }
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

  const yearOperating = homeYearOperatingLabel(home.year?.label);
  const statusChip = home.year ? homeYearStatusLabel(home.year.status) : null;
  const featured = featuredEventSection(home.nextEvent, home.recentEvent);
  const balance = balanceCardDisplay(home.balanceWon, Boolean(home.year));
  const tiles = quickActionTiles(group.id, home.quickActions);
  const president = presidentHeadline(home.officers);
  const officersSubtitle = officersBoardSubtitle(home.year?.label, home.officers.count);

  return (
    <View style={styles.stack}>
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          {yearOperating ? (
            <Text style={styles.heroYear}>{yearOperating}</Text>
          ) : (
            <Text style={styles.heroYear}>회계 연도 미설정</Text>
          )}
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
        <Text style={styles.heroTitle}>{group.name}</Text>
        <Text style={styles.heroSubtitle}>올해의 모임 현황</Text>
      </View>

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
        <Text style={styles.eventMeta}>{officersSubtitle}</Text>
      </View>

      <Text style={styles.sectionHeading}>한눈에 보는 올해</Text>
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
          <View style={[styles.statCard, styles.statNavy]} accessibilityLabel="현재 잔액 권한 없음">
            <Text style={styles.statLabelLight}>현재 잔액</Text>
            <Text style={styles.statDenied}>권한 없음</Text>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => openTab('finance')}
            style={[styles.statCard, styles.statNavy]}
          >
            <Text style={styles.statLabelLight}>현재 잔액</Text>
            <Text style={styles.statValueLight}>{formatWon(balance.amountWon)}</Text>
          </Pressable>
        )}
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

      {tiles.length > 0 ? (
        <>
          <Text style={styles.sectionHeading}>빠른 실행</Text>
          <View style={styles.quickGrid}>
            {tiles.map((tile) => (
              <Pressable
                key={tile.key}
                accessibilityRole="button"
                accessibilityLabel={tile.label}
                style={styles.quickTile}
                onPress={() => {
                  if (tile.nav.kind === 'tab') {
                    openTab(tile.nav.view);
                  } else {
                    router.push(tile.nav.href);
                  }
                }}
              >
                <Ionicons name={quickActionIcon(tile.key)} size={22} color={NAVY} />
                <Text style={styles.quickLabel}>{tile.label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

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
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statHint}>{hint}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stack: { gap: theme.space[8], paddingBottom: theme.space[16] },
  hero: {
    gap: 2,
    paddingVertical: theme.space[12],
    paddingHorizontal: theme.space[16],
    marginHorizontal: -theme.layout.horizontalGutter,
    backgroundColor: NAVY,
  },
  heroTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.space[8],
  },
  heroYear: { color: '#FFFFFF', fontSize: 14, fontWeight: '600', flexShrink: 1 },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  chipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  archiveLink: { marginLeft: 'auto' },
  archiveText: { color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: '600' },
  heroTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '700' },
  heroSubtitle: { display: 'none' },
  card: {
    gap: theme.space[4],
    paddingVertical: theme.space[8],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border.default,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space[8],
  },
  sectionTitle: { ...theme.typography.cardTitle, color: theme.colors.text.primary },
  sectionHeading: {
    marginTop: theme.space[4],
    ...theme.typography.cardTitle,
    color: theme.colors.text.primary,
  },
  link: { fontSize: 14, fontWeight: '600', color: theme.colors.accent },
  presidentName: { fontSize: 16, fontWeight: '700', color: theme.colors.text.primary },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.space[8],
  },
  statCard: {
    flexGrow: 1,
    flexBasis: '22%',
    minHeight: 64,
    gap: 2,
    paddingVertical: theme.space[8],
    paddingHorizontal: theme.space[8],
    borderRadius: theme.radius[8],
    backgroundColor: theme.colors.bg.subtle,
  },
  statNavy: { backgroundColor: NAVY },
  statLabel: { fontSize: 13, fontWeight: '600', color: theme.colors.text.secondary },
  statLabelLight: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.85)' },
  statValue: { fontSize: 20, fontWeight: '700', color: theme.colors.text.primary },
  statValueLight: { fontSize: 20, fontWeight: '700', color: '#FFFFFF' },
  statDenied: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  statHint: { fontSize: 12, color: theme.colors.text.secondary },
  eventRow: { gap: 4 },
  eventTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text.primary },
  eventMeta: { fontSize: 14, color: theme.colors.text.secondary },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.space[8],
  },
  quickTile: {
    flexGrow: 1,
    flexBasis: '30%',
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: theme.space[8],
    borderRadius: theme.radius[12],
    backgroundColor: theme.colors.bg.subtle,
  },
  quickLabel: { fontSize: 12, fontWeight: '600', color: theme.colors.text.primary, textAlign: 'center' },
  reloadRow: { gap: theme.space[8] },
});