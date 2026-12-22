import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import type { GatheringMemberView } from '@member/contracts';
import { api, API_BASE } from '../../../api/client';
import { Body, FormError, Button, ErrorState, LoadingState, Notice } from '../../../design/ui';
import { useAppAlert } from '../../../design/dialog';
import { useToast } from '../../../design/toast';
import { theme } from '../../../theme';

export function MembersSection({ groupId }: { groupId: string }) {
  const toast = useToast();
  const { alert, dialog } = useAppAlert();
  const [memberBusy, setMemberBusy] = useState(false);
  const [memberError, setMemberError] = useState('');
  const [shownCode, setShownCode] = useState<{ group: string; code: string } | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [canInvite, setCanInvite] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [pending, setPending] = useState<GatheringMemberView[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const group = await api.group(groupId);
      const inviteAllowed = group.permissions.includes('INVITE_MANAGE');
      const members = group.permissions.includes('MEMBER_MANAGE');
      setCanInvite(inviteAllowed);
      setCanManage(members);
      if (members) setPending((await api.members(groupId, 'PENDING')).items);
      else setPending([]);
      setStatus('ready');
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : '회원·초대를 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  const copyInviteLink = async (codeOnly = false) => {
    if (inviteBusy) return;
    setInviteBusy(true);
    setInviteError('');
    try {
      const { url: nativeUrl, code } = await api.inviteLink(groupId);
      if (!code) throw new Error('모임 코드 서비스를 준비 중입니다.');
      const token = nativeUrl.slice(nativeUrl.lastIndexOf('/') + 1);
      const url = codeOnly ? code : `${API_BASE}/api/gathering/join#${code}/${token}`;
      setShownCode({ group: groupId, code });
      await Clipboard.setStringAsync(url);
      toast('복사되었습니다');
    } catch (caught) {
      const text =
        caught instanceof Error ? caught.message : '초대 링크를 복사하지 못했습니다. 다시 시도하세요.';
      setInviteError(text);
    } finally {
      setInviteBusy(false);
    }
  };

  async function resolveMember(action: () => Promise<unknown>) {
    if (memberBusy) return;
    setMemberBusy(true);
    setMemberError('');
    try {
      await action();
      await load();
    } catch (caught) {
      setMemberError(caught instanceof Error ? caught.message : '참여 요청을 처리하지 못했습니다.');
    } finally {
      setMemberBusy(false);
    }
  }

  if (status === 'loading') return <LoadingState />;
  if (status === 'error') return <ErrorState message={message} onRetry={() => void load()} />;

  return (
    <View style={{ gap: theme.space[16] }}>
      {dialog}
      {canInvite ? (
        <>
          <Button
            label="초대 링크 복사"
            disabled={inviteBusy}
            onPress={() => void copyInviteLink()}
          />
          <Button label="모임 코드 복사" variant="secondary" disabled={inviteBusy}
            onPress={() => void copyInviteLink(true)} />
          {shownCode?.group === groupId ? <Body>모임 코드 {shownCode.code}</Body> : null}
          <Body>받는 분은 내 모임 → 모임 찾기에서 코드를 입력할 수 있습니다.</Body>
          {inviteError ? <FormError>{inviteError}</FormError> : null}
        </>
      ) : null}
      {memberError ? <FormError>{memberError}</FormError> : null}
      {canManage
        ? pending.map((member) => (
            <View key={member.membershipId} style={{ gap: theme.space[8] }}>
              <Text style={{ color: theme.colors.text.primary }}>
                {member.displayName} 승인 대기
              </Text>
              {member.linkCandidate ? (
                <>
                  <Notice>
                    같은 휴대폰 번호의 앱 미가입 회원: {member.linkCandidate.displayName} ·{' '}
                    {member.linkCandidate.localJcName}
                  </Notice>
                  <Button
                    label="기존 기록에 연결 승인"
                    disabled={memberBusy}
                    onPress={() => {
                      const candidate = member.linkCandidate;
                      if (!candidate) return;
                      alert(
                        '기존 기록에 연결 승인',
                        `${candidate.displayName}님의 기록을 ${member.displayName}님의 앱 계정에 연결할까요?`,
                        [
                          { text: '취소', style: 'cancel' },
                          {
                            text: '연결 승인',
                            onPress: () =>
                              void resolveMember(() =>
                                api.linkManualMember(
                                  groupId,
                                  candidate.membershipId,
                                  member.membershipId,
                                ),
                              ),
                          },
                        ],
                      );
                    }}
                  />
                </>
              ) : null}
              <Button
                label="새 회원으로 승인"
                disabled={memberBusy}
                onPress={() =>
                  void resolveMember(() =>
                    api.decideMember(groupId, member.membershipId, 'APPROVE'),
                  )
                }
              />
              <Button
                label="거절"
                disabled={memberBusy}
                variant="secondary"
                onPress={() =>
                  void resolveMember(() =>
                    api.decideMember(groupId, member.membershipId, 'REJECT'),
                  )
                }
              />
            </View>
          ))
        : null}
      {canManage && pending.length === 0 ? <Body>승인 대기 중인 회원이 없습니다.</Body> : null}
    </View>
  );
}