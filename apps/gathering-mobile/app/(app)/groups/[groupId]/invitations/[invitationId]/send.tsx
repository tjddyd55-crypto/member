import { useCallback, useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import type {
  GatheringInvitationRecipientCandidate,
  GatheringInvitationRecipientView,
  GatheringInvitationRsvpSummary,
} from '../../../../../../src/api/client';
import { api, ApiError } from '../../../../../../src/api/client';
import { useToast } from '../../../../../../src/design/toast';
import {
  Body,
  Button,
  ErrorState,
  LoadingState,
  Notice,
  Screen,
  TextField,
} from '../../../../../../src/design/ui';
import { theme } from '../../../../../../src/theme';

export default function InvitationSendScreen() {
  const params = useLocalSearchParams<{ groupId: string; invitationId: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const invitationId = typeof params.invitationId === 'string' ? params.invitationId : '';
  const showToast = useToast();

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [publicUrl, setPublicUrl] = useState<string | null>(null);
  const [shareText, setShareText] = useState('');
  const [urlDraft, setUrlDraft] = useState('');
  const [candidates, setCandidates] = useState<GatheringInvitationRecipientCandidate[]>([]);
  const [recipients, setRecipients] = useState<GatheringInvitationRecipientView[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [externalName, setExternalName] = useState('');
  const [rsvp, setRsvp] = useState<GatheringInvitationRsvpSummary | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [smsQuote, setSmsQuote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeRecipients = useMemo(
    () => recipients.filter((r) => !r.revokedAt),
    [recipients],
  );

  const load = useCallback(async () => {
    if (!groupId || !invitationId) return;
    setStatus('loading');
    setMessage('');
    try {
      const [share, cand, recip, summary] = await Promise.all([
        api.getInvitationShare(groupId, invitationId),
        api.listInvitationRecipientCandidates(groupId, invitationId),
        api.listInvitationRecipients(groupId, invitationId),
        api.getInvitationRsvpSummary(groupId, invitationId),
      ]);
      setPublicUrl(share.publicUrl);
      setShareText(share.shareText);
      setUrlDraft(share.publicUrl ?? '');
      setCandidates(cand.items);
      setRecipients(recip.items);
      setRsvp(summary);
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '발송 화면을 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [groupId, invitationId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const toggleMember = (membershipId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(membershipId)) next.delete(membershipId);
      else next.add(membershipId);
      return next;
    });
  };

  const registerSelected = async () => {
    setBusy(true);
    try {
      if (selected.size > 0) {
        await api.addInvitationRecipients(groupId, invitationId, {
          membershipIds: [...selected],
        });
      }
      if (externalName.trim()) {
        await api.addInvitationRecipients(groupId, invitationId, {
          externals: [{ name: externalName.trim() }],
        });
        setExternalName('');
      }
      const recip = await api.listInvitationRecipients(groupId, invitationId);
      setRecipients(recip.items);
      setSelected(new Set());
      showToast('발송 대상을 등록했습니다.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '대상 등록에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const registerAllMembers = async () => {
    setBusy(true);
    try {
      await api.addInvitationRecipients(groupId, invitationId, { all: true });
      const recip = await api.listInvitationRecipients(groupId, invitationId);
      setRecipients(recip.items);
      showToast('전체 회원을 대상에 추가했습니다.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '전체 추가에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const savePublicUrl = async () => {
    setBusy(true);
    try {
      const saved = await api.putInvitationPublicUrl(groupId, invitationId, urlDraft.trim());
      setPublicUrl(saved.publicUrl);
      setShareText(`모임 초대장을 확인해 주세요.\n${saved.publicUrl}`);
      showToast('공개 링크를 저장했습니다.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        showToast('GI 공개 링크(https)만 저장할 수 있습니다.');
      } else {
        showToast(error instanceof Error ? error.message : '링크 저장에 실패했습니다.');
      }
    } finally {
      setBusy(false);
    }
  };

  const copyPublicLink = async () => {
    if (!publicUrl) {
      showToast('공개 링크가 없습니다.');
      return;
    }
    await Clipboard.setStringAsync(publicUrl);
    await api.logInvitationShare(groupId, invitationId);
    showToast('공개 링크를 복사했습니다.');
  };

  const sharePublicLink = async () => {
    if (!shareText.trim()) {
      showToast('공유할 링크가 없습니다.');
      return;
    }
    await Share.share({ message: shareText });
    if (publicUrl) await api.logInvitationShare(groupId, invitationId);
  };

  const buildLinks = async () => {
    setBusy(true);
    try {
      const res = await api.createInvitationRecipientLinks(groupId, invitationId);
      const map: Record<string, string> = {};
      for (const item of res.items) {
        if (item.link) map[item.recipientId] = item.link;
      }
      setLinks(map);
      const recip = await api.listInvitationRecipients(groupId, invitationId);
      setRecipients(recip.items);
      showToast('수신자 링크를 준비했습니다.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        showToast('초대장을 게시한 뒤 공개 링크를 저장해 주세요.');
      } else {
        showToast(error instanceof Error ? error.message : '링크 생성에 실패했습니다.');
      }
    } finally {
      setBusy(false);
    }
  };

  const selectedRecipientIds = () => activeRecipients.map((r) => r.id);

  const runSmsQuote = async () => {
    const ids = selectedRecipientIds();
    if (ids.length === 0) {
      showToast('수신자를 먼저 등록해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const quote = await api.quoteInvitationSms(groupId, invitationId, ids);
      setSmsQuote(
        `발송 가능 ${quote.billableCount}건 · 제공자 ${quote.provider}\n${quote.costNote}\n제외 ${quote.excluded.length}건`,
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : '견적을 불러오지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const runSmsMockSend = async () => {
    const ids = selectedRecipientIds();
    if (ids.length === 0) return;
    setBusy(true);
    try {
      const res = await api.sendInvitationSms(groupId, invitationId, ids);
      showToast(`mock 발송 기록됨 (${res.billableCount}건). 실제 문자는 나가지 않습니다.`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 503) {
        showToast('문자 발송이 비활성화되어 있습니다.');
      } else {
        showToast(error instanceof Error ? error.message : 'mock 발송에 실패했습니다.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (status === 'loading') return <Screen scroll><LoadingState /></Screen>;
  if (status === 'error') {
    return (
      <Screen scroll>
        <ErrorState message={message} onRetry={() => void load()} />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <Text style={styles.title}>초대장 발송</Text>
      <Notice>앱 출석과 별도로 「초대장 응답」만 집계합니다.</Notice>

      <Text style={styles.section}>공개 링크</Text>
      {publicUrl ? <Body>{publicUrl}</Body> : <Body>공개 링크가 없습니다. GI에서 게시하거나 아래에 붙여넣으세요.</Body>}
      <TextField label="공개 링크 붙여넣기" value={urlDraft} onChangeText={setUrlDraft} autoCapitalize="none" />
      <Button label="공개 링크 저장" disabled={busy || !urlDraft.trim()} onPress={() => void savePublicUrl()} />
      <View style={styles.row}>
        <Button label="링크 복사" disabled={busy || !publicUrl} onPress={() => void copyPublicLink()} />
        <Button label="OS 공유" disabled={busy} onPress={() => void sharePublicLink()} />
      </View>

      <Text style={styles.section}>발송 대상</Text>
      <Button label="승인 회원 전체 추가" disabled={busy} onPress={() => void registerAllMembers()} />
      {candidates.map((c) => (
        <Pressable key={c.membershipId} style={styles.checkRow} onPress={() => toggleMember(c.membershipId)}>
          <Text style={styles.checkMark}>{selected.has(c.membershipId) ? '☑' : '☐'}</Text>
          <View style={styles.flex}>
            <Text style={styles.checkLabel}>{c.displayName}</Text>
            <Text style={styles.meta}>{c.phoneMasked ?? '연락처 없음'}</Text>
          </View>
        </Pressable>
      ))}
      <TextField label="외부인 이름" value={externalName} onChangeText={setExternalName} />
      <Button label="선택·외부인 등록" disabled={busy} onPress={() => void registerSelected()} />

      <Text style={styles.section}>수신자 ({activeRecipients.length})</Text>
      <Button label="수신자 링크 만들기" disabled={busy} onPress={() => void buildLinks()} />
      {activeRecipients.map((r) => (
        <View key={r.id} style={styles.card}>
          <Text style={styles.cardTitle}>{r.displayName}</Text>
          <Text style={styles.meta}>
            {r.hasResponded ? `응답 · ${r.attendance}` : '미응답'}
            {r.revokedAt ? ' · 철회됨' : ''}
          </Text>
          {links[r.id] ? (
            <Pressable
              onPress={() => {
                void Clipboard.setStringAsync(links[r.id]).then(() => showToast('수신자 링크를 복사했습니다.'));
              }}
            >
              <Text style={styles.link} numberOfLines={2}>
                {links[r.id]}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ))}

      <Text style={styles.section}>문자 (mock)</Text>
      <Notice>실제 문자는 발송되지 않습니다. 비용은 별도 과금 안내입니다.</Notice>
      <Button label="문자 견적" disabled={busy} onPress={() => void runSmsQuote()} />
      {smsQuote ? <Body>{smsQuote}</Body> : null}
      <Button label="mock 발송 확인" disabled={busy} onPress={() => void runSmsMockSend()} />

      <Text style={styles.section}>초대장 응답 요약</Text>
      {rsvp ? (
        <View style={styles.card}>
          <Text style={styles.meta}>참석 {rsvp.yes} · 불참 {rsvp.no} · 미정 {rsvp.maybe}</Text>
          <Text style={styles.meta}>초대 응답 {rsvp.invitedResponded} · 초대 미응답 {rsvp.invitedPending}</Text>
          <Text style={styles.meta}>공개 링크 응답 {rsvp.publicResponded}</Text>
        </View>
      ) : (
        <Body>집계를 불러오지 못했습니다.</Body>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '700', color: theme.colors.text.primary },
  section: { marginTop: 16, fontSize: 16, fontWeight: '700', color: theme.colors.text.primary },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 6 },
  checkMark: { fontSize: 18, lineHeight: 22 },
  checkLabel: { ...theme.typography.body, color: theme.colors.text.primary },
  flex: { flex: 1 },
  meta: { ...theme.typography.bodySmall, color: theme.colors.text.secondary },
  card: {
    marginTop: 8,
    padding: theme.space[12],
    borderRadius: theme.radius[12],
    borderWidth: 1,
    borderColor: theme.colors.border.default,
    backgroundColor: theme.colors.bg.subtle,
    gap: 4,
  },
  cardTitle: { fontWeight: '700', color: theme.colors.text.primary },
  link: { color: theme.colors.primary.default, fontSize: 13 },
});