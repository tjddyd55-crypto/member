import { ApiError, api, type LocalMeResponse } from '../../api/client';
import { isLocalOwnerRole } from './local-handover';

export async function canManageLocalSms(localId: string, me: LocalMeResponse): Promise<boolean> {
  if (isLocalOwnerRole(me.membership?.role)) return true;
  try {
    const handover = await api.localHandoverStatus(localId);
    if (me.membership?.role === 'LOCAL_ADMIN' && !handover.permissionGrantsEnforced) return true;
  } catch {
    return false;
  }
  try {
    await api.localSmsPreview(localId, { body: 'a', targetType: 'ALL' });
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return false;
    throw error;
  }
}