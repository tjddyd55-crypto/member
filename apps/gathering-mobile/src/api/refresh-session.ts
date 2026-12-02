import { runSessionWrite } from '../auth/session-epoch';
import {
  AUTH_REQUEST_TIMEOUT_MS,
  refreshFailureKind,
  readErrorCode,
  readRefreshTokens,
  type RefreshOutcome,
  type TokenPair,
} from '../auth/session-recovery';

export type RefreshDeps = {
  apiBase: string;
  epochAtStart: number;
  readEpoch: () => number;
  getRefreshToken: () => Promise<string | null>;
  save: (tokens: TokenPair) => Promise<void>;
  clear: () => Promise<void>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** 저장된 리프레시 토큰을 한 번 회전한다. 일시적 실패는 저장소를 그대로 둔다. */
export async function refreshStoredSession(deps: RefreshDeps): Promise<RefreshOutcome> {
  const refreshToken = await deps.getRefreshToken();
  if (!refreshToken) return clearMissingToken(deps);
  const response = await postRefresh(deps, refreshToken);
  if (!response) return 'transient';
  if (!response.ok) return rejectRefresh(deps, response, refreshToken);
  return storeRefresh(deps, response, refreshToken);
}

async function clearMissingToken(deps: RefreshDeps): Promise<RefreshOutcome> {
  const cleared = await clearIfOwned(deps, null);
  return cleared ? 'invalid' : 'transient';
}

async function postRefresh(deps: RefreshDeps, refreshToken: string) {
  try {
    return await fetchWithTimeout(
      `${deps.apiBase}/api/gathering/auth/refresh`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      },
      deps.timeoutMs ?? AUTH_REQUEST_TIMEOUT_MS,
      deps.fetchImpl ?? fetch,
    );
  } catch {
    return null;
  }
}

async function rejectRefresh(
  deps: RefreshDeps,
  response: Response,
  refreshToken: string,
): Promise<RefreshOutcome> {
  const code = readErrorCode(await response.json().catch(() => null));
  if (refreshFailureKind(response.status, code) !== 'invalid') return 'transient';
  const cleared = await clearIfOwned(deps, refreshToken);
  return cleared ? 'invalid' : 'transient';
}

async function storeRefresh(
  deps: RefreshDeps,
  response: Response,
  refreshToken: string,
): Promise<RefreshOutcome> {
  const tokens = readRefreshTokens(await response.json().catch(() => null));
  if (!tokens) return 'transient';
  const saved = await runSessionWrite(() => writeTokens(deps, refreshToken, tokens));
  return saved ? 'refreshed' : 'transient';
}

async function writeTokens(deps: RefreshDeps, refreshToken: string, tokens: TokenPair) {
  const current = await deps.getRefreshToken();
  if (!ownsRefresh(deps, current, refreshToken)) return false;
  await deps.save(tokens);
  return true;
}

async function clearIfOwned(deps: RefreshDeps, refreshToken: string | null) {
  return runSessionWrite(async () => {
    const current = await deps.getRefreshToken();
    if (!ownsRefresh(deps, current, refreshToken)) return false;
    await deps.clear();
    return true;
  });
}

function ownsRefresh(deps: RefreshDeps, current: string | null, started: string | null) {
  return deps.readEpoch() === deps.epochAtStart && current === started;
}
