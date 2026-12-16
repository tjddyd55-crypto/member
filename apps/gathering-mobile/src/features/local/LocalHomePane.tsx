import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, api } from '../../api/client';
import { useAppAlert } from '../../design/dialog';
import { Body, Button, ErrorState, LoadingState, Notice, Title } from '../../design/ui';
import { theme } from '../../theme';
import {
  LOCAL_HOME_GRID_TILES,
  LOCAL_MY_INFO_EDIT_ROUTE,
  resolveLocalHomeTileTarget,
  type LocalHomeGridTileId,
} from './local-home-tiles';
import { isLocalAdminRole } from './admin-member-form';
import { LOCAL_COLORS } from './local-tokens';
import {
  localDisplayName,
  localJoinRequestLabel,
  resolveLocalScreenView,
  type LocalMeResponse,
} from './state';

const figma = LOCAL_COLORS;

function offlineMessage(error: unknown) {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '내 로컬 정보를 불러오지 못했습니다.';
}

function PhaseMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Title>{title}</Title>
      {children}
    </View>
  );
}

function ApprovedHome({ payload }: { payload: LocalMeResponse }) {
  const name = localDisplayName(payload);
  const { width } = useWindowDimensions();
  const gutter = theme.layout.horizontalGutter;
  const tileGap = theme.space[8];
  const tileWidth = Math.floor((width - gutter * 2 - tileGap) / 2);
  const showAdmin = isLocalAdminRole(payload.membership?.role);

  const onTile = (tileId: LocalHomeGridTileId) => {
    const target = resolveLocalHomeTileTarget(tileId);
    if (target.kind === 'route') {
      router.push(target.href);
      return;
    }
    Alert.alert('준비 중', '이 기능은 이후 업데이트에서 제공됩니다.');
  };

  return (
    <View style={styles.approvedRoot}>
      <View style={styles.heroBand} accessibilityRole="header">
        <Text style={styles.heroSubtitle} accessibilityLabel={`${name} 승인된 로컬 회원`}>
          {name} · 승인된 로컬 회원
        </Text>
      </View>
      <View style={styles.approvedBody}>
        <Text style={styles.sectionTitle}>로컬 회원 공통 공간</Text>
        <Text style={styles.sectionCaption}>현역(YB)과 특우(OB)가 동일하게 이용합니다.</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name} 회원수첩`}
          onPress={() => onTile('handbook')}
          style={styles.banner}
        >
          <Text style={styles.bannerTitle} numberOfLines={2}>
            {name} 회원수첩
          </Text>
          <Text style={styles.bannerCaption}>회원명부 · 역대회장 · 연도별 임원</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="로컬 인계·권한"
          onPress={() => router.push('/(app)/local/handover')}
          style={styles.handoverTile}
        >
          <View style={styles.tileTitleRow}>
            <View
              style={[styles.tileAccent, styles.handoverAccent]}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <Text style={styles.handoverTileTitle} numberOfLines={2}>
              로컬 인계·권한
            </Text>
          </View>
          <Text style={styles.handoverTileSubtitle} numberOfLines={2}>
            차기 회장 지정·수락·미리보기
          </Text>
        </Pressable>
        {showAdmin ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="회원 관리"
            onPress={() => router.push('/(app)/local/admin')}
            style={styles.adminTile}
          >
            <View style={styles.tileTitleRow}>
              <View style={[styles.tileAccent, styles.adminAccent]} accessibilityElementsHidden importantForAccessibility="no" />
              <Text style={styles.adminTileTitle} numberOfLines={2}>
                회원 관리
              </Text>
            </View>
            <Text style={styles.adminTileSubtitle} numberOfLines={2}>
              직접 등록 · CSV·엑셀 일괄 등록
            </Text>
          </Pressable>
        ) : null}
        <View style={styles.tileGrid}>
          {LOCAL_HOME_GRID_TILES.map((tile) => (
            <Pressable
              key={tile.id}
              accessibilityRole="button"
              accessibilityLabel={tile.title}
              onPress={() => onTile(tile.id)}
              style={[styles.tile, { width: tileWidth }]}
            >
              <View style={styles.tileTitleRow}>
                <View style={styles.tileAccent} accessibilityElementsHidden importantForAccessibility="no" />
                <Text style={styles.tileTitle} numberOfLines={2}>
                  {tile.title}
                </Text>
              </View>
              <Text style={styles.tileSubtitle} numberOfLines={2}>
                {tile.subtitle}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="내 정보 편집"
          onPress={() => router.push(LOCAL_MY_INFO_EDIT_ROUTE)}
          style={styles.myInfoEditLink}
        >
          <Text style={styles.myInfoEditLinkLabel}>내 정보 편집</Text>
        </Pressable>
        <View style={styles.approvedBadge} accessibilityRole="text">
          <Text style={styles.approvedBadgeTitle}>로컬 가입 승인 완료</Text>
          <Text style={styles.approvedBadgeCaption}>승인된 소속 로컬만 접근할 수 있어요.</Text>
        </View>
      </View>
    </View>
  );
}

export function LocalHomePane() {
  const insets = useSafeAreaInsets();
  const [payload, setPayload] = useState<LocalMeResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const hasPayload = useRef(false);
  const { alert, dialog } = useAppAlert();

  const load = useCallback(async () => {
    if (hasPayload.current) setRefreshing(true);
    setMessage('');
    if (!hasPayload.current) setStatus('loading');
    try {
      const next = await api.localMe();
      setPayload(next);
      hasPayload.current = true;
      setStatus('ready');
    } catch (error) {
      setMessage(offlineMessage(error));
      if (!hasPayload.current) setStatus('error');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const requestJoin = (localId: string, rejected: boolean) => {
    const label = localJoinRequestLabel(rejected);
    alert(
      label,
      '현재 프로필에 등록된 소속 로컬에 가입 승인을 요청합니다. 로컬 관리자가 확인한 뒤 승인합니다.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: label,
          onPress: () => {
            void (async () => {
              setActionLoading(true);
              try {
                await api.requestLocalJoin(localId);
                await load();
              } catch (error) {
                Alert.alert('가입 요청 실패', offlineMessage(error));
              } finally {
                setActionLoading(false);
              }
            })();
          },
        },
      ],
    );
  };

  const cancelJoin = (localId: string) => {
    alert('요청 취소', '가입 요청을 취소할까요?', [
      { text: '닫기', style: 'cancel' },
      {
        text: '요청 취소',
        onPress: () => {
          void (async () => {
            setActionLoading(true);
            try {
              await api.cancelLocalJoin(localId);
              await load();
            } catch (error) {
              Alert.alert('요청 취소 실패', offlineMessage(error));
            } finally {
              setActionLoading(false);
            }
          })();
        },
      },
    ]);
  };

  if (status === 'loading' && !payload) {
    return <LoadingState />;
  }
  if (status === 'error' && !payload) {
    return <ErrorState message={message} onRetry={() => void load()} />;
  }
  if (!payload) {
    return <ErrorState message="내 로컬 정보가 없습니다." onRetry={() => void load()} />;
  }

  const view = resolveLocalScreenView(payload);
  const name = localDisplayName(payload);
  const localId = payload.affiliation?.local?.id;

  let body: ReactNode;
  switch (view.phase) {
    case 'no_affiliation':
      body = (
        <PhaseMessage title="소속 로컬이 없습니다">
          <Body>내 정보 및 설정에서 지구와 로컬을 선택한 뒤 다시 확인해 주세요.</Body>
          <Button label="내 정보 및 설정" onPress={() => router.push('/(app)/profile')} />
        </PhaseMessage>
      );
      break;
    case 'local_not_linked':
      body = (
        <PhaseMessage title="소속 로컬을 다시 확인해 주세요">
          <Body>
            {payload.affiliation?.localJcName
              ? `기존에 입력한 “${payload.affiliation.localJcName}”을(를) 조직 목록에서 찾지 못했습니다.`
              : '프로필의 소속 로컬이 조직 목록과 연결되지 않았습니다.'}
          </Body>
          <Button label="내 정보 및 설정" onPress={() => router.push('/(app)/profile')} />
        </PhaseMessage>
      );
      break;
    case 'A':
      body = (
        <PhaseMessage title="아직 서비스가 열리지 않은 로컬입니다">
          {name ? <Body>{name}</Body> : null}
          <Notice>로컬 관리자가 서비스를 활성화하면 회원 가입과 수첩을 이용할 수 있습니다.</Notice>
        </PhaseMessage>
      );
      break;
    case 'B':
      body = (
        <PhaseMessage title={name || '내 로컬'}>
          {name ? <Body>{name}</Body> : null}
          {view.rejected ? (
            <Notice>이전 가입 요청이 승인되지 않았습니다. 다시 요청할 수 있습니다.</Notice>
          ) : (
            <Body>로컬 회원으로 승인을 받으면 회원수첩과 로컬 자료를 이용할 수 있습니다.</Body>
          )}
          {localId ? (
            <Button
              label={localJoinRequestLabel(view.rejected)}
              loading={actionLoading}
              onPress={() => requestJoin(localId, view.rejected)}
            />
          ) : null}
        </PhaseMessage>
      );
      break;
    case 'C':
      body = (
        <PhaseMessage title="승인 대기 중">
          {name ? <Body>{name}</Body> : null}
          <Notice>로컬 관리자의 승인이 완료되면 회원수첩과 자료를 볼 수 있습니다.</Notice>
          {localId ? (
            <Button
              label="요청 취소"
              variant="secondary"
              loading={actionLoading}
              onPress={() => cancelJoin(localId)}
            />
          ) : null}
        </PhaseMessage>
      );
      break;
    case 'D':
      body = <ApprovedHome payload={payload} />;
      break;
    case 'suspended':
      body = (
        <PhaseMessage title="로컬 이용이 제한되었습니다">
          {name ? <Body>{name}</Body> : null}
          <Notice>로컬 관리자에게 문의해 주세요.</Notice>
        </PhaseMessage>
      );
      break;
    default:
      body = null;
  }

  return (
  <>
      {dialog}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + theme.space[16], paddingHorizontal: theme.layout.horizontalGutter },
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load()}
            accessibilityLabel="새로 고침"
          />
        }
      >
        {message && status === 'ready' ? (
          <ErrorState message={message} onRetry={() => void load()} />
        ) : null}
        {body}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: figma.bg },
  scrollContent: { flexGrow: 1, gap: theme.space[12], paddingTop: theme.space[8] },
  card: {
    backgroundColor: figma.paper,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    gap: theme.space[8],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: figma.line,
  },
  approvedRoot: { marginHorizontal: -theme.layout.horizontalGutter, flex: 1 },
  heroBand: {
    backgroundColor: figma.navy,
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingVertical: theme.space[12],
  },
  heroSubtitle: { color: figma.paper, fontSize: 15, fontWeight: '600' },
  approvedBody: {
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingTop: theme.space[12],
    gap: theme.space[8],
    backgroundColor: figma.bg,
  },
  sectionTitle: { color: figma.ink, fontSize: 16, fontWeight: '700' },
  sectionCaption: { color: figma.subtle, fontSize: 13, marginBottom: theme.space[4] },
  banner: {
    backgroundColor: figma.light,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: figma.line,
    gap: theme.space[4],
  },
  bannerTitle: { color: figma.navy, fontSize: 16, fontWeight: '700' },
  bannerCaption: { color: figma.subtle, fontSize: 13 },
  handoverTile: {
    backgroundColor: figma.paper,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: figma.line,
    gap: theme.space[4],
  },
  handoverTileTitle: { color: figma.ink, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  handoverTileSubtitle: { color: figma.subtle, fontSize: 13, flexShrink: 1 },
  handoverAccent: { backgroundColor: figma.gold },
  adminTile: {
    backgroundColor: figma.paper,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: figma.navy,
    gap: theme.space[4],
  },
  adminTileTitle: { color: figma.navy, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  adminTileSubtitle: { color: figma.subtle, fontSize: 13, flexShrink: 1 },
  adminAccent: { backgroundColor: figma.navy },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[8] },
  tile: {
    backgroundColor: figma.paper,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: figma.line,
    minHeight: 100,
    gap: theme.space[4],
  },
  tileTitleRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space[8] },
  tileAccent: { width: 3, height: 18, borderRadius: 2, backgroundColor: figma.gold },
  tileTitle: { color: figma.ink, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  tileSubtitle: { color: figma.subtle, fontSize: 12, flexShrink: 1 },
  myInfoEditLink: {
    alignSelf: 'flex-start',
    paddingVertical: theme.space[4],
  },
  myInfoEditLinkLabel: {
    color: figma.navy,
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  approvedBadge: {
    backgroundColor: figma.green,
    borderRadius: theme.radius[12],
    padding: theme.space[12],
    marginTop: theme.space[4],
    gap: theme.space[4],
  },
  approvedBadgeTitle: { color: figma.teal, fontSize: 15, fontWeight: '700' },
  approvedBadgeCaption: { color: figma.subtle, fontSize: 13 },
});