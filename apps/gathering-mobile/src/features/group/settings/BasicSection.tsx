import { useInvalidatedRefresh, useRefreshLoad } from '../../../state/useInvalidatedRefresh';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import type { GatheringFinanceSummary, GatheringGroupDetail } from '@member/contracts';
import { api } from '../../../api/client';
import { Body, Button, ErrorState, FormError, LoadingState, Notice, TextField } from '../../../design/ui';
import { useToast } from '../../../design/toast';
import { theme } from '../../../theme';
import { validateGroupDisplayName } from './sections';

function formatRange(startsAt: string, endsAt: string) {
  const options: Intl.DateTimeFormatOptions = { timeZone: 'Asia/Seoul', dateStyle: 'long' };
  return `${new Date(startsAt).toLocaleDateString('ko-KR', options)} ~ ${new Date(endsAt).toLocaleDateString('ko-KR', options)}`;
}

export function BasicSection({ groupId }: { groupId: string }) {
  const toast = useToast();
  const [group, setGroup] = useState<GatheringGroupDetail | null>(null);
  const [summary, setSummary] = useState<GatheringFinanceSummary | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');
  const [approval, setApproval] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [nameError, setNameError] = useState('');
  const [toggleError, setToggleError] = useState('');

  const selectedYear = useRef<number | undefined>(undefined);
  const hasData = useRef(false);
  const serverName = useRef('');
  const read = useCallback(async (year?: number) => {
    if (year !== undefined) selectedYear.current = year;
    setMessage('');
    if (!hasData.current) setStatus('loading');
    try {
      const [nextGroup, nextSummary] = await Promise.all([
        api.group(groupId),
        api.finance(groupId, selectedYear.current),
      ]);
      setGroup(nextGroup);
      setSummary(nextSummary);
      // 저장하지 않은 이름 입력은 연도 선택·초대 승인 토글 등 다른 갱신으로 덮어쓰지 않는다.
      const previous = serverName.current;
      setName((draft) => (draft === previous ? nextGroup.name : draft));
      serverName.current = nextGroup.name;
      setApproval(nextGroup.inviteRequiresApproval);
      hasData.current = true;
      setStatus('ready');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '설정을 불러오지 못했습니다.');
      if (!hasData.current) setStatus('error');
    }
  }, [groupId]);

  const load = useRefreshLoad(read);
  useInvalidatedRefresh(groupId, 'finance', load);
  useInvalidatedRefresh(groupId, 'group', load);

  const trimmedName = name.trim();
  const nameValidation = validateGroupDisplayName(name);
  const nameChanged = group !== null && trimmedName !== group.name;
  const canSaveName = nameChanged && !nameValidation && !saveBusy;

  const saveName = async () => {
    if (!canSaveName) return;
    setSaveBusy(true);
    setNameError('');
    try {
      const next = await api.updateGroup(groupId, { name: trimmedName });
      setGroup(next);
      setName(next.name);
      serverName.current = next.name;
      toast('저장되었습니다');
    } catch (caught) {
      setNameError(caught instanceof Error ? caught.message : '모임 이름을 저장하지 못했습니다.');
    } finally {
      setSaveBusy(false);
    }
  };

  const toggleApproval = async () => {
    if (saveBusy) return;
    setToggleError('');
    try {
      const next = await api.updateGroup(groupId, { inviteRequiresApproval: !approval });
      setApproval(next.inviteRequiresApproval);
      setGroup(next);
    } catch (caught) {
      setToggleError(caught instanceof Error ? caught.message : '초대 승인 설정을 바꾸지 못했습니다.');
    }
  };

  const selected = summary?.years.find((item) => item.year === summary.year) ?? null;

  if (status === 'loading') return <LoadingState />;
  if (status === 'error') return <ErrorState message={message} onRetry={() => void load()} />;

  return (
    <View style={{ gap: theme.space[16] }}>
      <TextField label="모임 이름" value={name} onChangeText={setName} maxLength={40} />
      {nameValidation && nameChanged ? <FormError>{nameValidation}</FormError> : null}
      {nameError ? <FormError>{nameError}</FormError> : null}
      <Button label="저장" disabled={!canSaveName} onPress={() => void saveName()} />
      <Button
        label={approval ? '초대 승인 끄기' : '초대 승인 켜기'}
        variant="secondary"
        onPress={() => void toggleApproval()}
      />
      {toggleError ? <FormError>{toggleError}</FormError> : null}
      {group && summary && selected ? (
        <>
          <Body>회계연도는 매년 1월 1일부터 12월 31일까지입니다 (자동).</Body>
          <Notice>{`${selected.year} 회계연도 ${selected.status === 'CLOSED' ? '마감' : '열림'}`}</Notice>
          <Notice>{formatRange(selected.startsAt, selected.endsAt)}</Notice>
          <Body>볼 회계연도</Body>
          {summary.years.map((item) => (
            <Button
              key={item.year}
              label={item.year === summary.year ? `${item.year} 보는 중` : `${item.year}`}
              variant={item.year === summary.year ? 'primary' : 'secondary'}
              onPress={() => void load(item.year)}
            />
          ))}
          {message ? <Notice>{message}</Notice> : null}
        </>
      ) : null}
    </View>
  );
}