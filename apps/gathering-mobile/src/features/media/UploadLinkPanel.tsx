import { useState } from 'react';
import { View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { API_BASE, api } from '../../api/client';
import { Button, FormError } from '../../design/ui';
import { useToast } from '../../design/toast';
import { theme } from '../../theme';

type Target =
  | { groupId: string; eventId: string; folderId?: undefined }
  | { groupId: string; folderId: string; eventId?: undefined };

export function UploadLinkPanel(props: Target & { compact?: boolean }) {
  const toast = useToast();
  const { groupId } = props;
  const eventId = props.eventId;
  const folderId = props.folderId;
  const scope = eventId ? { eventId } : { folderId: folderId ?? '' };
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const copy = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const { url } = await api.copyUploadLink(groupId, scope);
      const absolute = url.startsWith('http') ? url : `${API_BASE}${url}`;
      await Clipboard.setStringAsync(absolute);
      toast('복사되었습니다');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : '링크를 복사하지 못했습니다. 다시 시도하세요.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: theme.space[8] }}>
      <Button
        label="링크 복사"
        variant={props.compact ? 'text' : 'secondary'}
        disabled={busy}
        onPress={() => void copy()}
      />
      {message ? <FormError>{message}</FormError> : null}
    </View>
  );
}