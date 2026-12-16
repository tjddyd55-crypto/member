import { runSessionWrite } from './session-epoch';
import { AUTH_REQUEST_TIMEOUT_MS } from './session-recovery';
import { fetchWithTimeout } from '../api/refresh-session';

export const LOGOUT_REQUEST_TIMEOUT_MS = AUTH_REQUEST_TIMEOUT_MS;

/** 명시 로그아웃 시 로컬 토큰을 먼저 지운다. epoch가 바뀌었으면 false. */
export async function clearLocalSessionTokens(deps: {
  epoch: number;
  readEpoch: () => number;
  clearTokens: () => Promise<void>;
}): Promise<boolean> {
  await runSessionWrite(async () => {
    if (deps.readEpoch() !== deps.epoch) return;
    await deps.clearTokens();
  });
  return deps.readEpoch() === deps.epoch;
}

/** 로그아웃 후 UI·캐시 상태를 비울지 여부. 다른 계정이 로그인된 뒤에는 적용하지 않는다. */
export function shouldApplyLogoutState(epoch: number, readEpoch: () => number) {
  return readEpoch() === epoch;
}

/** 서버 세션 폐기는 제한 시간 안에서만 시도한다. 결과가 늦어도 호출 측 상태에는 영향 없다. */
export async function revokeRefreshTokenOnServer(deps: {
  apiBase: string;
  refreshToken: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<void> {
  if (!deps.refreshToken) return;
  try {
    await fetchWithTimeout(
      `${deps.apiBase}/api/gathering/auth/logout`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: deps.refreshToken }),
      },
      deps.timeoutMs ?? LOGOUT_REQUEST_TIMEOUT_MS,
      deps.fetchImpl ?? fetch,
    );
  } catch {
    // best-effort
  }
}