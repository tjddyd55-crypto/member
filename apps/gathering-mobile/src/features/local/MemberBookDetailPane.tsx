import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ApiError, api, type LocalMemberProfileDetail } from '../../api/client';
import { ErrorState, LoadingState } from '../../design/ui';
import { theme } from '../../theme';
import { MemberPhoto } from './MemberPhoto';
import { isLocalAdminRole } from './admin-member-form';
import {
  MEMBER_BOOK_COLORS,
  MEMBER_BOOK_DETAIL_PHOTO,
  formatBirthLine,
  formatDisplayName,
  formatMemberBookPhoneDisplay,
  familyRelationshipLabel,
  memberBookTelHref,
  memberClassLabel,
  resolveMemberBookPhotoVariant,
  visibleAddresses,
  visibleCompanies,
  visibleFamilies,
} from './member-book';
import {
  formatPositionHistoryLine,
  loadMemberPositionHistory,
} from './position-history';
import type { LocalMemberPositionHistoryItem } from '../../api/client';

function offlineMessage(error: unknown) {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '회원 정보를 불러오지 못했습니다.';
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  if (children == null || (Array.isArray(children) && children.every((node) => node == null))) return null;
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeading}>
        <View style={styles.sectionAccent} />
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      <View style={styles.sectionDivider} />
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function LabelRow({
  label,
  value,
  telHref,
  fullText = false,
}: {
  label: string;
  value: string | null | undefined;
  telHref?: string | null;
  /** 소개·도움 분야처럼 긴 글은 줄 수 제한 없이 전체를 보여준다 */
  fullText?: boolean;
}) {
  if (!value?.trim()) return null;
  const body = (
    <Text
      style={styles.value}
      numberOfLines={fullText ? undefined : 4}
      ellipsizeMode={fullText ? undefined : 'tail'}
    >
      {value}
    </Text>
  );
  return (
    <View style={styles.labelRow}>
      <Text style={styles.label}>{label}</Text>
      {telHref ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${label} 전화`}
          onPress={() => void Linking.openURL(telHref)}
        >
          <Text style={[styles.value, styles.link]}>{value}</Text>
        </Pressable>
      ) : (
        body
      )}
    </View>
  );
}

export function MemberBookDetailPane({ localId, memberProfileId }: { localId: string; memberProfileId: string }) {
  const [profile, setProfile] = useState<LocalMemberProfileDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [viewerMemberProfileId, setViewerMemberProfileId] = useState<string | null>(null);
  const [viewerRole, setViewerRole] = useState<string | null>(null);
  const [positionHistory, setPositionHistory] = useState<LocalMemberPositionHistoryItem[] | null>(null);

  const hasProfile = useRef(false);
  const profileRequestSeq = useRef(0);
  const positionHistoryRequestSeq = useRef(0);

  const loadPositionHistory = useCallback(async () => {
    positionHistoryRequestSeq.current += 1;
    const requestId = positionHistoryRequestSeq.current;
    const requestMemberProfileId = memberProfileId;
    const requestLocalId = localId;
    try {
      const items = await loadMemberPositionHistory(requestLocalId, requestMemberProfileId);
      if (requestId !== positionHistoryRequestSeq.current) return;
      if (
        requestMemberProfileId !== memberProfileId ||
        requestLocalId !== localId
      ) {
        return;
      }
      setPositionHistory(items);
    } catch {
      if (requestId !== positionHistoryRequestSeq.current) return;
      if (
        requestMemberProfileId !== memberProfileId ||
        requestLocalId !== localId
      ) {
        return;
      }
      setPositionHistory(null);
    }
  }, [localId, memberProfileId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const me = await api.localMe();
        if (cancelled) return;
        setViewerRole(me.membership?.role ?? null);
        try {
          const mine = await api.getLocalMyProfile(localId);
          if (!cancelled) setViewerMemberProfileId(mine.profile.id);
        } catch {
          if (!cancelled) setViewerMemberProfileId(null);
        }
      } catch {
        if (!cancelled) {
          setViewerRole(null);
          setViewerMemberProfileId(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [localId]);

  const load = useCallback(async () => {
    setMessage('');
    if (!hasProfile.current) setStatus('loading');
    void loadPositionHistory();
    profileRequestSeq.current += 1;
    const requestId = profileRequestSeq.current;
    const requestMemberProfileId = memberProfileId;
    const requestLocalId = localId;
    try {
      const next = await api.getLocalMemberProfile(requestLocalId, requestMemberProfileId);
      if (requestId !== profileRequestSeq.current) return;
      if (
        requestMemberProfileId !== memberProfileId ||
        requestLocalId !== localId
      ) {
        return;
      }
      setProfile(next);
      hasProfile.current = true;
      setStatus('ready');
    } catch (error) {
      if (requestId !== profileRequestSeq.current) return;
      if (
        requestMemberProfileId !== memberProfileId ||
        requestLocalId !== localId
      ) {
        return;
      }
      setMessage(offlineMessage(error));
      if (!hasProfile.current) setStatus('error');
    } finally {
      if (requestId === profileRequestSeq.current) {
        setRefreshing(false);
      }
    }
  }, [localId, memberProfileId, loadPositionHistory]);

  useEffect(() => {
    hasProfile.current = false;
    setPositionHistory(null);
    void load();
  }, [load]);

  if (status === 'loading' && !profile) return <LoadingState />;
  if (status === 'error' && !profile) {
    return <ErrorState message={message} onRetry={() => void load()} />;
  }
  if (!profile) {
    return <ErrorState message="회원 정보가 없습니다." onRetry={() => void load()} />;
  }

  const companies = visibleCompanies(profile);
  const addresses = visibleAddresses(profile);
  const families = visibleFamilies(profile);
  const birth = formatBirthLine(profile);
  const mobileDisplay = formatMemberBookPhoneDisplay(profile.phone);
  const mobileTel = memberBookTelHref(profile.phone);
  const homePhoneDisplay = formatMemberBookPhoneDisplay(profile.homePhone);
  const homePhoneTel = memberBookTelHref(profile.homePhone);

  const introParts = [profile.introduction, profile.specialty, profile.hobby, profile.helpOffer, profile.helpWanted]
    .map((line) => line?.trim())
    .filter(Boolean);
  const hasIntro = introParts.length > 0;
  const photoVariant = resolveMemberBookPhotoVariant({
    viewingMemberProfileId: memberProfileId,
    viewerMemberProfileId,
    viewerRole,
    hasPhoto: profile.hasPhoto,
  });

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
          accessibilityLabel="새로 고침"
        />
      }
    >
      <View style={styles.editRow}>
        {viewerMemberProfileId === memberProfileId ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="내 정보 편집"
            onPress={() => router.push('/(app)/local/me/edit')}
            style={styles.editLink}
          >
            <Text style={styles.editLinkLabel}>편집</Text>
          </Pressable>
        ) : null}
        {isLocalAdminRole(viewerRole) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="관리자 수정"
            onPress={() =>
              router.push({
                pathname: '/(app)/local/admin/member-edit',
                params: { memberProfileId },
              })
            }
            style={styles.editLink}
          >
            <Text style={styles.editLinkLabel}>관리자 수정</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.hero}>
        <View style={styles.photoWrap}>
          <MemberPhoto
            localId={localId}
            memberProfileId={memberProfileId}
            width={MEMBER_BOOK_DETAIL_PHOTO.width}
            height={MEMBER_BOOK_DETAIL_PHOTO.height}
            variant={photoVariant}
          />
        </View>
        <View style={styles.heroBody}>
          <Text style={styles.name} numberOfLines={2} ellipsizeMode="tail">
            {formatDisplayName(profile)}
          </Text>
          {memberClassLabel(profile.memberClass as 'YB' | 'OB' | null) ? (
            <Text style={styles.classBadge}>{memberClassLabel(profile.memberClass as 'YB' | 'OB' | null)}</Text>
          ) : null}
          {profile.currentPositionText?.trim() ? (
            <Text style={styles.heroPosition} numberOfLines={2} ellipsizeMode="tail">
              {profile.currentPositionText.trim()}
            </Text>
          ) : null}
        </View>
      </View>

      <Section title="연락처">
        <LabelRow label="회원번호" value={profile.memberNumber} />
        <LabelRow label="휴대폰" value={mobileDisplay} telHref={mobileTel} />
        <LabelRow label="이메일" value={profile.email} />
        <LabelRow label="생년월일" value={birth} />
        <LabelRow label="자택 전화" value={homePhoneDisplay} telHref={homePhoneTel} />
        <LabelRow label="자택 팩스" value={profile.homeFax} />
        <LabelRow label="배우자" value={profile.spouseName} />
      </Section>

      {positionHistory && positionHistory.length > 0 ? (
        <Section title="직책 이력">
          {positionHistory.map((item) => (
            <Text key={item.assignmentId} style={styles.historyLine}>
              {formatPositionHistoryLine(item)}
            </Text>
          ))}
        </Section>
      ) : null}

      {companies.length > 0 ? (
      <Section title="사업체">
        {companies.map((company) => {
          const workPhoneDisplay = formatMemberBookPhoneDisplay(company.phone);
          const workPhoneTel = memberBookTelHref(company.phone);
          return (
            <View key={company.id} style={styles.card}>
              {company.isPrimary ? <Text style={styles.primaryTag}>대표</Text> : null}
              <LabelRow label="회사명" value={company.companyName} />
              <LabelRow label="직위" value={company.position} />
              <LabelRow label="업종" value={company.industry} />
              <LabelRow label="사업분야" value={company.businessField} />
              <LabelRow label="서비스" value={company.services} />
              <LabelRow label="주소" value={company.address} />
              <LabelRow label="직장 전화" value={workPhoneDisplay} telHref={workPhoneTel} />
              <LabelRow label="팩스" value={company.fax} />
              <LabelRow label="이메일" value={company.email} />
              <LabelRow label="홈페이지" value={company.website} />
              <LabelRow label="소개" value={company.description} />
            </View>
          );
        })}
      </Section>
      ) : null}

      {addresses.length > 0 ? (
      <Section title="주소">
        {addresses.map((address) => (
          <View key={address.kind} style={styles.card}>
            <Text style={styles.cardTitle}>{address.label}</Text>
            <Text style={styles.value}>{address.text}</Text>
          </View>
        ))}
      </Section>
      ) : null}

      {families.length > 0 ? (
      <Section title="가족">
        {families.map((family) => {
          const familyPhoneDisplay = formatMemberBookPhoneDisplay(family.phone);
          const familyPhoneTel = memberBookTelHref(family.phone);
          return (
            <View key={family.id} style={styles.card}>
              <LabelRow label="관계" value={familyRelationshipLabel(family.relationship)} />
              <LabelRow label="이름" value={family.name} />
              <LabelRow label="생년월일" value={family.birthDate} />
              <LabelRow label="연락처" value={familyPhoneDisplay} telHref={familyPhoneTel} />
            </View>
          );
        })}
      </Section>
      ) : null}

      {hasIntro ? (
      <Section title="소개 · 도움 분야">
        {profile.introduction?.trim() ? (
          <Text style={styles.paragraph}>{profile.introduction.trim()}</Text>
        ) : null}
        <LabelRow label="전문 분야" value={profile.specialty} fullText />
        <LabelRow label="취미" value={profile.hobby} fullText />
        <LabelRow label="도움 제공" value={profile.helpOffer} fullText />
        <LabelRow label="도움 요청" value={profile.helpWanted} fullText />
      </Section>
      ) : null}

      {message ? (
        <Pressable onPress={() => void load()} style={styles.feedback}>
          <Text style={styles.feedbackText}>{message} · 탭하여 다시 시도</Text>
        </Pressable>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/local/members'))}
        style={styles.listLink}
      >
        <Text style={styles.listLinkLabel}>목록으로</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: MEMBER_BOOK_COLORS.bg },
  content: {
    paddingHorizontal: theme.layout.horizontalGutter,
    paddingBottom: theme.space[24],
    gap: theme.space[12],
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.space[12],
    paddingTop: theme.space[12],
    paddingBottom: theme.space[4],
  },
  heroBody: { flex: 1, minWidth: 0, gap: theme.space[4], justifyContent: 'center' },
  photoWrap: { borderRadius: 6, overflow: 'hidden' },
  name: { color: MEMBER_BOOK_COLORS.ink, fontSize: 20, fontWeight: '700' },
  classBadge: { color: MEMBER_BOOK_COLORS.navy, fontSize: 13, fontWeight: '600' },
  heroPosition: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 14 },
  section: {
    backgroundColor: MEMBER_BOOK_COLORS.paper,
    borderRadius: theme.radius[12],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: MEMBER_BOOK_COLORS.line,
    padding: theme.space[12],
    gap: theme.space[8],
  },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: theme.space[8] },
  sectionAccent: {
    width: 3,
    alignSelf: 'stretch',
    minHeight: 18,
    borderRadius: 2,
    backgroundColor: MEMBER_BOOK_COLORS.gold,
  },
  sectionTitle: {
    color: MEMBER_BOOK_COLORS.navy,
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  sectionDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: MEMBER_BOOK_COLORS.line,
  },
  sectionBody: { gap: theme.space[8] },
  labelRow: {
    gap: theme.space[4],
    paddingBottom: theme.space[8],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: MEMBER_BOOK_COLORS.line,
  },
  label: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 12 },
  value: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14 },
  link: { color: theme.colors.accent, textDecorationLine: 'underline' },
  card: {
    gap: theme.space[4],
    padding: theme.space[8],
    borderRadius: theme.radius[12],
    backgroundColor: MEMBER_BOOK_COLORS.light,
  },
  cardTitle: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, fontWeight: '700' },
  primaryTag: { color: MEMBER_BOOK_COLORS.gold, fontSize: 12, fontWeight: '700' },
  paragraph: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, lineHeight: 20 },
  historyLine: { color: MEMBER_BOOK_COLORS.ink, fontSize: 14, lineHeight: 20 },
  feedback: { padding: theme.space[8] },
  feedbackText: { color: MEMBER_BOOK_COLORS.subtle, fontSize: 13, textAlign: 'center' },
  listLink: { alignSelf: 'center', padding: theme.space[12] },
  listLinkLabel: { color: MEMBER_BOOK_COLORS.navy, fontSize: 15, fontWeight: '600' },
  editRow: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: theme.space[4] },
  editLink: { paddingHorizontal: theme.space[8], paddingVertical: theme.space[4] },
  editLinkLabel: { color: MEMBER_BOOK_COLORS.navy, fontSize: 14, fontWeight: '700' },
});