import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import type { GatheringMemberView } from '@member/contracts';
import { api } from '../../../../src/api/client';
import {
  Body,
  FormError,
  Button,
  ErrorState,
  LoadingState,
  Notice,
  Screen,
  Title,
} from '../../../../src/design/ui';
import { useAppAlert } from '../../../../src/design/dialog';
import { useToast } from '../../../../src/design/toast';
import { theme } from '../../../../src/theme';

export default function ManageScreen() {
  const toast = useToast();
  const { alert, dialog } = useAppAlert();
  const [memberBusy, setMemberBusy] = useState(false);
  const [memberError, setMemberError] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const params = useLocalSearchParams<{ groupId: string }>();
  const groupId = typeof params.groupId === 'string' ? params.groupId : '';
  const [canInvite, setCanInvite] = useState(false);
  const [canSettings, setCanSettings] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [approval, setApproval] = useState(false);
  const [pending, setPending] = useState<GatheringMemberView[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const group = await api.group(groupId);
      const inviteAllowed = group.permissions.includes('INVITE_MANAGE');
      const settings = group.permissions.includes('GROUP_SETTINGS');
      const members = group.permissions.includes('MEMBER_MANAGE');
      setCanInvite(inviteAllowed);
      setCanSettings(settings);
      setCanManage(members);
      setApproval(group.inviteRequiresApproval);
      if (members) setPending((await api.members(groupId, 'PENDING')).items);
      setStatus('ready');
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : '관리 화면을 불러오지 못했습니다.');
      setStatus('error');
    }
  }, [groupId]);

  useEffect(() => {
    void load();
  }, [load]);

  const copyInviteLink = async () => {
    if (inviteBusy) return;
    setInviteBusy(true);
    setInviteError('');
    try {
      const { url } = await api.inviteLink(groupId);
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

  return (
    <Screen>
      <Title>관리</Title>
      {dialog}
      {status === 'loading' ? <LoadingState /> : null}
      {status === 'error' ? <ErrorState message={message} onRetry={() => void load()} /> : null}
      {status === 'ready' ? (
        <View style={{ gap: theme.space[16] }}>
          <Button
            label="집행부"
            variant="secondary"
            onPress={() => router.push(`/(app)/groups/${groupId}/officers`)}
          />
          {canSettings ? (
            <Button
              label={approval ? '초대 승인 끄기' : '초대 승인 켜기'}
              variant="secondary"
              onPress={() =>
                void api
                  .updateGroup(groupId, { inviteRequiresApproval: !approval })
                  .then(() => setApproval(!approval))
              }
            />
          ) : null}
          {canInvite ? (
            <>
              <Button
                label="초대 링크 복사"
                disabled={inviteBusy}
                onPress={() => void copyInviteLink()}
              />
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
      ) : null}
    </Screen>
  );
}