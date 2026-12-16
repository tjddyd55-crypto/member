import { ApiError, api, type LocalMeResponse } from '../../api/client';
import { isLocalOwnerRole } from './local-handover';

export async function canManageLocalSms(localId: string, me: LocalMeResponse): Promise<boolean> {
  if (isLocalOwnerRole(me.membership?.role)) return true;
  // 인계 상태 조회 권한과 무관하게 문자 API 권한(sms.manage)으로만 판정한다.
  try {
    await api.localSmsPreview(localId, { body: 'a', targetType: 'ALL' });
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return false;
    return false;
  }
}
