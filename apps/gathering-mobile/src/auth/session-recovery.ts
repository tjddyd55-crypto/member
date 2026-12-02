/**
 * 모임 앱이 저장된 세션을 지우는 기준.
 *
 * refresh 서버 계약(recovery-service):
 * - 401 INVALID_REFRESH: 없음, 만료, 폐기, 이미 회전됨
 * - 403 USER_BLOCKED: 활성 계정이 아님
 * 그 외(네트워크 단절, 시간 초과, 429, 5xx, 본문 깨짐, 일반 403)는 토큰을 유지한다.
 *
 * 액세스 토큰을 새로 받은 뒤의 401은 authenticateGathering 계약대로
 * code가 UNAUTHORIZED일 때만 세션을 끝낸다.
 */
export const AUTH_REQUEST_TIMEOUT_MS = 15_000;

export const TRANSIENT_SESSION_CODE = 'TRANSIENT_SESSION';
export const SESSION_INVALID_CODE = 'SESSION_INVALID';

export const TRANSIENT_SESSION_MESSAGE =
  '서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.';

export const SESSION_INVALID_MESSAGE = '로그인이 만료되었습니다. 다시 로그인해 주세요.';

export const SESSION_CHANGED_CODE = 'SESSION_CHANGED';
export const SESSION_CHANGED_MESSAGE = '로그인 계정이 바뀌어 요청을 완료하지 못했습니다.';

export type RefreshOutcome = 'refreshed' | 'invalid' | 'transient';

export type SessionStatus = 'booting' | 'ready' | 'offline';

export type SessionGate = 'loading' | 'recovery' | 'login' | 'app';

export type TokenPair = { accessToken: string; refreshToken: string };

export function refreshFailureKind(
  status: number,
  code: string | undefined,
): Exclude<RefreshOutcome, 'refreshed'> {
  if (status === 401 && code === 'INVALID_REFRESH') return 'invalid';
  if (status === 403 && code === 'USER_BLOCKED') return 'invalid';
  return 'transient';
}

export function isTransportFailure(error: unknown) {
  if (error instanceof TypeError) return true;
  if (!error || typeof error !== 'object' || !('name' in error)) return false;
  const name = String((error as { name: unknown }).name);
  return name === 'AbortError' || name === 'TimeoutError';
}

export function repeatedUnauthorizedEndsSession(status: number, code: string | undefined) {
  return status === 401 && code === 'UNAUTHORIZED';
}

export function readErrorCode(body: unknown) {
  if (!body || typeof body !== 'object' || !('error' in body)) return undefined;
  const error = (body as { error?: { code?: unknown } }).error;
  return typeof error?.code === 'string' && error.code ? error.code : undefined;
}

export function readRefreshTokens(body: unknown): TokenPair | null {
  if (!body || typeof body !== 'object' || !('tokens' in body)) return null;
  const tokens = (body as { tokens?: { accessToken?: unknown; refreshToken?: unknown } }).tokens;
  if (!tokens) return null;
  const { accessToken, refreshToken } = tokens;
  if (typeof accessToken !== 'string' || typeof refreshToken !== 'string') return null;
  if (!accessToken || !refreshToken) return null;
  return { accessToken, refreshToken };
}

/** 권한이 확인되기 전에는 앱 화면으로 보내지 않는다. */
export function sessionGate(status: SessionStatus, hasUser: boolean): SessionGate {
  if (status === 'booting') return 'loading';
  if (status === 'offline') return 'recovery';
  if (!hasUser) return 'login';
  return 'app';
}

/** 부팅 중 사용자 조회 실패. login은 세션을 끝낸 뒤의 화면이고, retry는 토큰을 유지한다. */
export function sessionEpochMatches(requestEpoch: number, readEpoch: () => number) {
  return readEpoch() === requestEpoch;
}

export function sessionBootDecision(error: unknown): 'login' | 'retry' {
  if (isTransportFailure(error)) return 'retry';
  const code = readCode(error);
  if (code === TRANSIENT_SESSION_CODE) return 'retry';
  if (code === SESSION_INVALID_CODE || code === 'INVALID_REFRESH') return 'login';
  if (readStatus(error) === 401 && code === 'UNAUTHORIZED') return 'login';
  return 'retry';
}

function readStatus(error: unknown) {
  if (!error || typeof error !== 'object' || !('status' in error)) return undefined;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : undefined;
}

function readCode(error: unknown) {
  if (!error || typeof error !== 'object' || !('code' in error)) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}
