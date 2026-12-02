import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { SharedRefreshGate } from '../../../../packages/gathering-domain/src/session-gate';
import * as refreshSession from '../../../gathering-mobile/src/api/refresh-session';
import { refreshStoredSession } from '../../../gathering-mobile/src/api/refresh-session';
import { bumpSessionEpoch, readSessionEpoch } from '../../../gathering-mobile/src/auth/session-epoch';
import { restoreGatheringSession } from '../../../gathering-mobile/src/auth/restore-session';
import {
  SESSION_CHANGED_CODE,
  SESSION_INVALID_CODE,
  TRANSIENT_SESSION_CODE,
  sessionGate,
} from '../../../gathering-mobile/src/auth/session-recovery';
import { resolveSplashNavigation } from '../../../gathering-mobile/src/auth/post-boot-navigation';
import {
  clearLocalSessionTokens,
  revokeRefreshTokenOnServer,
  shouldApplyLogoutState,
} from '../../../gathering-mobile/src/auth/logout-session';
import * as sessionEpoch from '../../../gathering-mobile/src/auth/session-epoch';
import * as sessionRecovery from '../../../gathering-mobile/src/auth/session-recovery';
import * as invalidation from '../../../gathering-mobile/src/state/invalidation';

const clientSource = readFileSync(
  new URL('../../../gathering-mobile/src/api/client.ts', import.meta.url),
  'utf8',
);
const compiledClient = ts.transpile(clientSource, { module: ts.ModuleKind.CommonJS });

type TokenPair = { accessToken: string; refreshToken: string };

function memoryTokens(initial?: TokenPair) {
  const data = {
    access: initial?.accessToken ?? null,
    refresh: initial?.refreshToken ?? null,
  };
  let clears = 0;
  return {
    data,
    get clears() {
      return clears;
    },
    tokenStorage: {
      async save(tokens: TokenPair) {
        data.access = tokens.accessToken;
        data.refresh = tokens.refreshToken;
      },
      async getAccessToken() {
        return data.access;
      },
      async getRefreshToken() {
        return data.refresh;
      },
      async clear() {
        data.access = null;
        data.refresh = null;
        clears += 1;
      },
    },
  };
}

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function errorBody(code: string, message = code) {
  return { error: { code, message } };
}

function loadClient(storage: ReturnType<typeof memoryTokens>['tokenStorage'], fetchImpl: typeof fetch) {
  const exports: Record<string, any> = {};
  const require = (name: string) => {
    if (name === '../state/invalidation') return invalidation;
    if (name === 'expo-constants') return { default: {} };
    if (name === '@member/gathering-domain') return { SharedRefreshGate };
    if (name === '../storage/secure') return { tokenStorage: storage };
    if (name === '../auth/session-epoch') return sessionEpoch;
    if (name === '../auth/session-recovery') return sessionRecovery;
    if (name === './refresh-session') return refreshSession;
    throw new Error(`Unexpected import: ${name}`);
  };
  new Function('require', 'exports', 'fetch', compiledClient)(require, exports, fetchImpl);
  return exports as {
    api: { me: () => Promise<unknown>; login: (phone: string, password: string) => Promise<unknown>; group: (id: string) => Promise<unknown> };
    onSessionCleared: (listener: () => void) => () => void;
  };
}

function refreshDeps(
  storage: ReturnType<typeof memoryTokens>,
  fetchImpl: typeof fetch,
  timeoutMs = 1000,
) {
  return {
    apiBase: 'http://localhost:3001',
    epochAtStart: readSessionEpoch(),
    readEpoch: readSessionEpoch,
    getRefreshToken: () => storage.tokenStorage.getRefreshToken(),
    save: (tokens: TokenPair) => storage.tokenStorage.save(tokens),
    clear: () => storage.tokenStorage.clear(),
    fetchImpl,
    timeoutMs,
  };
}

describe('세션 화면 게이트', () => {
  it('권한이 확인되기 전에는 앱 화면을 열지 않는다', () => {
    expect(sessionGate('booting', false)).toBe('loading');
    expect(sessionGate('booting', true)).toBe('loading');
    expect(sessionGate('offline', false)).toBe('recovery');
    expect(sessionGate('offline', true)).toBe('recovery');
    expect(sessionGate('ready', false)).toBe('login');
    expect(sessionGate('ready', true)).toBe('app');
  });

  it('시작 화면과 앱 레이아웃은 복구 상태를 앱보다 먼저 막는다', () => {
    const source = (path: string) =>
      readFileSync(new URL(`../../../gathering-mobile/${path}`, import.meta.url), 'utf8');
    const layout = source('app/(app)/_layout.tsx');
    const index = source('app/index.tsx');
    const recovery = source('src/auth/SessionRecoveryScreen.tsx');
    expect(layout.indexOf("gate === 'recovery'")).toBeLessThan(layout.indexOf('<AppChrome'));
    expect(layout).toContain("gate === 'login'");
    expect(index).toContain('resolveSplashNavigation');
    expect(index.indexOf("navigation.kind === 'recovery'")).toBeLessThan(
      index.indexOf('<Redirect href={navigation.href}'),
    );
    expect(recovery).toContain('다시 시도');
    expect(recovery).toContain('로그아웃');
    expect(recovery).not.toContain('setInterval');
    const provider = source('src/auth/AuthProvider.tsx');
    const logout = provider.slice(provider.indexOf('const logout'), provider.indexOf('const retrySession'));
    expect(logout.indexOf('bumpSessionEpoch()')).toBeLessThan(logout.indexOf('clearLocalSessionTokens'));
    expect(logout.indexOf('clearLocalSessionTokens')).toBeLessThan(logout.indexOf('revokeRefreshTokenOnServer'));
    expect(logout).toContain('shouldApplyLogoutState');
    expect(provider).toContain('retryingRef.current');
  });

  it('부팅 중 로그인·가입이 실패하면 무시된 복구 때문에 스플래시(booting)에 갇히지 않는다', () => {
    const provider = readFileSync(
      new URL('../../../gathering-mobile/src/auth/AuthProvider.tsx', import.meta.url),
      'utf8',
    );
    expect(provider).toContain("current === 'booting' ? 'ready' : current");
    for (const name of ['const login', 'const register']) {
      const start = provider.indexOf(name);
      const body = provider.slice(start, provider.indexOf('}, [applySession', start));
      expect(body).toContain('catch (caught)');
      expect(body).toContain('leaveBootingAfterFailedAuth()');
      expect(body).toContain('throw caught');
    }
  });
});

describe('부팅 복구 판단', () => {
  const user = { id: 'user-1' };

  async function restore(loadMe: () => Promise<{ user: unknown; profile: unknown }>, token: string | null) {
    const epoch = readSessionEpoch();
    return restoreGatheringSession({
      epoch,
      readEpoch: readSessionEpoch,
      getAccessToken: async () => token,
      loadMe,
    });
  }

  it('저장된 토큰이 없으면 로그인 화면으로 보낸다', async () => {
    await expect(restore(async () => ({ user, profile: null }), null)).resolves.toEqual({
      status: 'anonymous',
    });
  });

  it('사용자 조회가 성공하면 앱으로 들어간다', async () => {
    await expect(restore(async () => ({ user, profile: null }), 'access')).resolves.toEqual({
      status: 'ready',
      user,
      profile: null,
    });
  });

  it.each([
    ['네트워크', new TypeError('Network request failed')],
    ['시간 초과', Object.assign(new Error('timeout'), { name: 'AbortError' })],
    ['5xx', Object.assign(new Error('서버 오류'), { status: 500, code: 'INTERNAL' })],
    ['429', Object.assign(new Error('잠시 후'), { status: 429, code: 'RATE_LIMITED' })],
    ['일시적 갱신', Object.assign(new Error('연결'), { status: 503, code: TRANSIENT_SESSION_CODE })],
    ['일반 403', Object.assign(new Error('권한 없음'), { status: 403, code: 'PRESIDENT_LOCKED' })],
  ])('%s에서는 토큰을 유지하고 다시 시도한다', async (_label, error) => {
    await expect(restore(async () => { throw error; }, 'access')).resolves.toEqual({ status: 'offline' });
  });

  it('확정된 인증 실패는 로그인으로 보낸다', async () => {
    const invalid = Object.assign(new Error('만료'), { status: 401, code: SESSION_INVALID_CODE });
    const unauthorized = Object.assign(new Error('인증'), { status: 401, code: 'UNAUTHORIZED' });
    await expect(restore(async () => { throw invalid; }, 'access')).resolves.toEqual({ status: 'anonymous' });
    await expect(restore(async () => { throw unauthorized; }, 'access')).resolves.toEqual({ status: 'anonymous' });
  });

  it('조회가 끝난 뒤 다른 로그인이 시작되면 이전 사용자를 덮어쓰지 않는다', async () => {
    const epoch = readSessionEpoch();
    const pending = restoreGatheringSession({
      epoch,
      readEpoch: readSessionEpoch,
      getAccessToken: async () => 'access',
      loadMe: async () => {
        bumpSessionEpoch();
        return { user, profile: null };
      },
    });
    await expect(pending).resolves.toEqual({ status: 'ignored' });
  });

  it('연결 오류 뒤 다시 조회하면 재로그인 없이 복구한다', async () => {
    let attempt = 0;
    const loadMe = async () => {
      attempt += 1;
      if (attempt === 1) throw new TypeError('Network request failed');
      return { user, profile: null };
    };
    await expect(restore(loadMe, 'access')).resolves.toEqual({ status: 'offline' });
    await expect(restore(loadMe, 'access')).resolves.toEqual({ status: 'ready', user, profile: null });
  });
});

describe('리프레시 토큰 회전', () => {
  it('네트워크 단절, 시간 초과, 5xx, 429, 일반 403, 깨진 본문은 토큰을 유지한다', async () => {
    const cases: Array<{ label: string; fetchImpl: typeof fetch }> = [
      { label: 'network', fetchImpl: async () => { throw new TypeError('failed'); } },
      {
        label: 'timeout',
        fetchImpl: (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
            });
          }),
      },
      { label: '5xx', fetchImpl: async () => jsonResponse(503, errorBody('INTERNAL', '서버 오류')) },
      { label: '429', fetchImpl: async () => jsonResponse(429, errorBody('RATE_LIMITED', '잠시 후')) },
      { label: '403', fetchImpl: async () => jsonResponse(403, errorBody('PRESIDENT_LOCKED', '권한 없음')) },
      { label: '401-empty', fetchImpl: async () => jsonResponse(401, {}) },
      {
        label: 'bad-json',
        fetchImpl: async () => ({ ok: false, status: 502, json: async () => { throw new Error('html'); } }),
      },
    ];
    for (const item of cases) {
      const storage = memoryTokens({ accessToken: 'access', refreshToken: 'refresh-secret' });
      const outcome = await refreshStoredSession({
        ...refreshDeps(storage, item.fetchImpl, item.label === 'timeout' ? 20 : 1000),
      });
      expect(outcome, item.label).toBe('transient');
      expect(storage.data.refresh, item.label).toBe('refresh-secret');
      expect(storage.clears, item.label).toBe(0);
    }
  });

  it('만료·폐기·계정 차단·토큰 누락만 저장소를 지운다', async () => {
    const invalid = await runRefresh(401, errorBody('INVALID_REFRESH', '리프레시 토큰이 유효하지 않습니다.'));
    expect(invalid.outcome).toBe('invalid');
    expect(invalid.storage.clears).toBe(1);
    const blocked = await runRefresh(403, errorBody('USER_BLOCKED', '사용할 수 없는 계정입니다.'));
    expect(blocked.outcome).toBe('invalid');
    expect(blocked.storage.data.refresh).toBeNull();
    const missing = memoryTokens();
    const outcome = await refreshStoredSession(refreshDeps(missing, vi.fn()));
    expect(outcome).toBe('invalid');
    expect(missing.clears).toBe(1);
  });

  it('회전이 성공하면 새 토큰만 저장한다', async () => {
    const storage = memoryTokens({ accessToken: 'old-access', refreshToken: 'old-refresh' });
    const outcome = await refreshStoredSession(
      refreshDeps(storage, async () =>
        jsonResponse(200, { tokens: { accessToken: 'new-access', refreshToken: 'new-refresh' } }),
      ),
    );
    expect(outcome).toBe('refreshed');
    expect(storage.data).toEqual({ access: 'new-access', refresh: 'new-refresh' });
  });

  it('다른 계정 토큰이 먼저 저장되면 늦은 갱신 응답은 덮어쓰지 않는다', async () => {
    const storage = memoryTokens({ accessToken: 'a-access', refreshToken: 'a-refresh' });
    const held = holdFetch();
    const pending = refreshStoredSession(refreshDeps(storage, held.fetchImpl));
    await held.started;
    bumpSessionEpoch();
    await storage.tokenStorage.save({ accessToken: 'b-access', refreshToken: 'b-refresh' });
    held.release(jsonResponse(200, { tokens: { accessToken: 'late-access', refreshToken: 'late-refresh' } }));
    await expect(pending).resolves.toBe('transient');
    expect(storage.data.refresh).toBe('b-refresh');
  });

  it('로그아웃으로 지운 뒤에는 늦은 성공 응답이 토큰을 되살리지 않는다', async () => {
    const storage = memoryTokens({ accessToken: 'a-access', refreshToken: 'a-refresh' });
    const held = holdFetch();
    const pending = refreshStoredSession(refreshDeps(storage, held.fetchImpl));
    await held.started;
    bumpSessionEpoch();
    await storage.tokenStorage.clear();
    held.release(jsonResponse(200, { tokens: { accessToken: 'late-access', refreshToken: 'late-refresh' } }));
    await expect(pending).resolves.toBe('transient');
    expect(storage.data.access).toBeNull();
    expect(storage.data.refresh).toBeNull();
  });
});

describe('액세스 토큰 갱신 경로', () => {
  it('401 다음 갱신이 성공하면 원래 요청을 다시 보낸다', async () => {
    const storage = memoryTokens({ accessToken: 'old-access', refreshToken: 'old-refresh' });
    const urls: string[] = [];
    const client = loadClient(storage.tokenStorage, async (url, init) => {
      urls.push(String(url));
      if (String(url).endsWith('/auth/refresh')) {
        return jsonResponse(200, { tokens: { accessToken: 'new-access', refreshToken: 'new-refresh' } });
      }
      const headers = init?.headers as Record<string, string>;
      if (headers.Authorization === 'Bearer new-access') {
        return jsonResponse(200, { user: { id: 'user-1' }, profile: null });
      }
      return jsonResponse(401, errorBody('UNAUTHORIZED', '인증이 필요합니다.'));
    });
    await expect(client.api.me()).resolves.toEqual({ user: { id: 'user-1' }, profile: null });
    expect(urls.filter((url) => url.endsWith('/auth/refresh'))).toHaveLength(1);
    expect(storage.data.refresh).toBe('new-refresh');
    expect(storage.clears).toBe(0);
  });

  it('동시에 두 요청이 401이어도 갱신은 한 번이다', async () => {
    const storage = memoryTokens({ accessToken: 'old-access', refreshToken: 'old-refresh' });
    let refreshes = 0;
    const client = loadClient(storage.tokenStorage, async (url, init) => {
      if (String(url).endsWith('/auth/refresh')) {
        refreshes += 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        return jsonResponse(200, { tokens: { accessToken: 'new-access', refreshToken: 'new-refresh' } });
      }
      const headers = init?.headers as Record<string, string>;
      if (headers.Authorization === 'Bearer new-access') {
        return jsonResponse(200, { user: { id: 'user-1' }, profile: null });
      }
      return jsonResponse(401, errorBody('UNAUTHORIZED', '인증이 필요합니다.'));
    });
    const [first, second] = await Promise.all([client.api.me(), client.api.me()]);
    expect(first).toEqual({ user: { id: 'user-1' }, profile: null });
    expect(second).toEqual(first);
    expect(refreshes).toBe(1);
  });

  it('갱신이 일시적으로 실패하면 토큰을 유지하고, 다음 성공에서 복구한다', async () => {
    const storage = memoryTokens({ accessToken: 'old-access', refreshToken: 'refresh-secret' });
    let refreshAttempt = 0;
    const client = loadClient(storage.tokenStorage, async (url, init) => {
      if (String(url).endsWith('/auth/refresh')) {
        refreshAttempt += 1;
        if (refreshAttempt === 1) return jsonResponse(503, errorBody('INTERNAL', '서버 오류'));
        return jsonResponse(200, { tokens: { accessToken: 'new-access', refreshToken: 'new-refresh' } });
      }
      const headers = init?.headers as Record<string, string>;
      if (headers.Authorization === 'Bearer new-access') {
        return jsonResponse(200, { user: { id: 'user-1' }, profile: null });
      }
      return jsonResponse(401, errorBody('UNAUTHORIZED', '인증이 필요합니다.'));
    });
    await expect(client.api.me()).rejects.toMatchObject({ code: TRANSIENT_SESSION_CODE });
    expect(storage.data.refresh).toBe('refresh-secret');
    await expect(client.api.me()).resolves.toEqual({ user: { id: 'user-1' }, profile: null });
    expect(storage.data.refresh).toBe('new-refresh');
    expect(storage.clears).toBe(0);
  });

  it('갱신 만료와 갱신 뒤 다시 401은 세션을 끝낸다', async () => {
    const expired = memoryTokens({ accessToken: 'old-access', refreshToken: 'refresh-secret' });
    const expiredClient = loadClient(expired.tokenStorage, async (url) => {
      if (String(url).endsWith('/auth/refresh')) {
        return jsonResponse(401, errorBody('INVALID_REFRESH', '리프레시 토큰이 유효하지 않습니다.'));
      }
      return jsonResponse(401, errorBody('UNAUTHORIZED', '인증이 필요합니다.'));
    });
    const cleared: string[] = [];
    expiredClient.onSessionCleared(() => cleared.push('cleared'));
    await expect(expiredClient.api.me()).rejects.toMatchObject({ code: SESSION_INVALID_CODE });
    expect(expired.data.refresh).toBeNull();
    expect(cleared).toEqual(['cleared']);
    expect(expired.clears).toBe(1);

    const rejected = memoryTokens({ accessToken: 'old-access', refreshToken: 'refresh-secret' });
    const rejectedClient = loadClient(rejected.tokenStorage, async (url) => {
      if (String(url).endsWith('/auth/refresh')) {
        return jsonResponse(200, { tokens: { accessToken: 'new-access', refreshToken: 'new-refresh' } });
      }
      return jsonResponse(401, errorBody('UNAUTHORIZED', '인증이 필요합니다.'));
    });
    await expect(rejectedClient.api.me()).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(rejected.data.refresh).toBeNull();
  });

  it('권한 부족 403과 로그인 실패는 저장된 세션을 지우지 않는다', async () => {
    const storage = memoryTokens({ accessToken: 'access', refreshToken: 'refresh-secret' });
    const urls: string[] = [];
    const client = loadClient(storage.tokenStorage, async (url) => {
      urls.push(String(url));
      if (String(url).includes('/auth/login')) {
        return jsonResponse(401, errorBody('INVALID_CREDENTIALS', '휴대폰 번호 또는 비밀번호가 올바르지 않습니다.'));
      }
      return jsonResponse(403, errorBody('PRESIDENT_LOCKED', '권한이 없습니다.'));
    });
    await expect(client.api.group('group-1')).rejects.toMatchObject({ status: 403, code: 'PRESIDENT_LOCKED' });
    await expect(client.api.login('01000000000', 'wrong-password')).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(urls.some((url) => url.endsWith('/auth/refresh'))).toBe(false);
    expect(storage.data.refresh).toBe('refresh-secret');
    expect(storage.clears).toBe(0);
  });

  it('늦은 401이 다른 계정 로그인 뒤 도착하면 갱신·재시도하지 않는다', async () => {
    const storage = memoryTokens({ accessToken: 'a-access', refreshToken: 'a-refresh' });
    let refreshes = 0;
    let release401: (value: unknown) => void = () => undefined;
  const firstResponse = new Promise((resolve) => {
      release401 = resolve;
    });
    let apiCalls = 0;
    const client = loadClient(storage.tokenStorage, async (url) => {
      if (String(url).endsWith('/auth/refresh')) {
        refreshes += 1;
        return jsonResponse(200, { tokens: { accessToken: 'new-access', refreshToken: 'new-refresh' } });
      }
      apiCalls += 1;
      if (apiCalls === 1) return firstResponse as Promise<Response>;
      return jsonResponse(200, { id: 'group-1' });
    });
    const pending = client.api.group('group-1');
    bumpSessionEpoch();
    await storage.tokenStorage.save({ accessToken: 'b-access', refreshToken: 'b-refresh' });
    release401(jsonResponse(401, errorBody('UNAUTHORIZED', '인증이 필요합니다.')));
    await expect(pending).rejects.toMatchObject({ code: SESSION_CHANGED_CODE });
    expect(refreshes).toBe(0);
    expect(storage.data.refresh).toBe('b-refresh');
  });

  it('오류 메시지에 리프레시 토큰을 넣지 않는다', async () => {
    const secret = 'refresh-secret-value';
    const storage = memoryTokens({ accessToken: 'access', refreshToken: secret });
    const client = loadClient(storage.tokenStorage, async (url) => {
      if (String(url).endsWith('/auth/refresh')) return jsonResponse(503, errorBody('INTERNAL', '서버 오류'));
      return jsonResponse(401, errorBody('UNAUTHORIZED', '인증이 필요합니다.'));
    });
    try {
      await client.api.me();
      throw new Error('오류가 발생해야 합니다.');
    } catch (error) {
      expect(error).toMatchObject({ code: TRANSIENT_SESSION_CODE });
      expect(String(error instanceof Error ? error.message : error)).not.toContain(secret);
    }
  });
});

describe('명시 로그아웃', () => {
  it('로컬 토큰을 먼저 지우고 epoch가 바뀌면 B 세션 상태를 건드리지 않는다', async () => {
    const storage = memoryTokens({ accessToken: 'a-access', refreshToken: 'a-refresh' });
    const logoutEpoch = readSessionEpoch();
    const cleared = await clearLocalSessionTokens({
      epoch: logoutEpoch,
      readEpoch: readSessionEpoch,
      clearTokens: () => storage.tokenStorage.clear(),
    });
    expect(cleared).toBe(true);
    expect(storage.data.access).toBeNull();
    bumpSessionEpoch();
    await storage.tokenStorage.save({ accessToken: 'b-access', refreshToken: 'b-refresh' });
    expect(shouldApplyLogoutState(logoutEpoch, readSessionEpoch)).toBe(false);
  });

  it('서버 revoke는 제한 시간이 있고 늦은 응답이 새 토큰을 바꾸지 않는다', async () => {
    const storage = memoryTokens({ accessToken: 'b-access', refreshToken: 'b-refresh' });
    let answered = false;
    const fetchImpl: typeof fetch = (_url, init) =>
      new Promise((resolve) => {
        init?.signal?.addEventListener('abort', () => {
          answered = true;
          resolve(jsonResponse(200, { ok: true }) as Response);
        });
      });
    const revoke = revokeRefreshTokenOnServer({
      apiBase: 'http://localhost:3001',
      refreshToken: 'stale-refresh',
      fetchImpl,
      timeoutMs: 25,
    });
    await revoke;
    expect(answered).toBe(true);
    expect(storage.data.refresh).toBe('b-refresh');
  });
});

describe('딥링크·부팅 후 이동', () => {
  it('로그인 전 초대 링크는 복원 후 초대 화면으로 간다', () => {
    expect(resolveSplashNavigation('app', 'invite-token', false)).toEqual({
      kind: 'href',
      href: '/invite/invite-token',
    });
    expect(resolveSplashNavigation('login', 'invite-token', false)).toEqual({
      kind: 'href',
      href: '/(auth)/login',
    });
    expect(resolveSplashNavigation('recovery', 'invite-token', false)).toEqual({ kind: 'recovery' });
  });

  it('복구 코드가 있으면 초대보다 복구 코드 화면을 우선한다', () => {
    expect(resolveSplashNavigation('app', 'invite-token', true)).toEqual({
      kind: 'href',
      href: '/(auth)/recovery-codes',
    });
  });
});

function holdFetch() {
  let release: (value: unknown) => void = () => undefined;
  let started: () => void = () => undefined;
  const seen = new Promise<void>((resolve) => {
    started = resolve;
  });
  const fetchImpl: typeof fetch = () => {
    started();
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  return { fetchImpl, started: seen, release: (value: unknown) => release(value) };
}

async function runRefresh(status: number, body: unknown) {
  const storage = memoryTokens({ accessToken: 'access', refreshToken: 'refresh-secret' });
  const outcome = await refreshStoredSession(
    refreshDeps(storage, async () => jsonResponse(status, body)),
  );
  return { outcome, storage };
}
