import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { GatheringAuthProfile, GatheringAuthUser, GatheringProfileBody, GatheringRegisterBody } from '@member/contracts';
import { API_BASE, api, onSessionCleared } from '../api/client';
import {
  clearLocalSessionTokens,
  revokeRefreshTokenOnServer,
  shouldApplyLogoutState,
} from './logout-session';
import { syncPushRegistration } from '../push/sync';
import { recoveryReveal } from '../session/recovery-reveal';
import { tokenStorage } from '../storage/secure';
import { bumpSessionEpoch, readSessionEpoch, runSessionWrite } from './session-epoch';
import { restoreGatheringSession, type RestoreResult } from './restore-session';
import type { SessionStatus } from './session-recovery';

type SessionBody = {
  tokens: { accessToken: string; refreshToken: string };
  user: GatheringAuthUser;
  profile: GatheringAuthProfile | null;
  recoveryCodes?: string[];
};

type AuthState = {
  booting: boolean;
  sessionStatus: SessionStatus;
  retrying: boolean;
  user: GatheringAuthUser | null;
  profile: GatheringAuthProfile | null;
  login: (phone: string, password: string) => Promise<void>;
  register: (body: GatheringRegisterBody) => Promise<void>;
  completeProfile: (body: GatheringProfileBody) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  retrySession: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const session = useGatheringSession();
  return <AuthContext.Provider value={session}>{children}</AuthContext.Provider>;
}

function useGatheringSession(): AuthState {
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>('booting');
  const [retrying, setRetrying] = useState(false);
  const [user, setUser] = useState<GatheringAuthUser | null>(null);
  const [profile, setProfile] = useState<GatheringAuthProfile | null>(null);
  const retryingRef = useRef(false);

  const applyRestore = useCallback((result: RestoreResult) => {
    if (result.status === 'ignored') return;
    if (result.status === 'ready') {
      setUser(result.user as GatheringAuthUser);
      setProfile(result.profile as GatheringAuthProfile | null);
      setSessionStatus('ready');
      void syncPushRegistration();
      return;
    }
    setUser(null);
    setProfile(null);
    setSessionStatus(result.status === 'offline' ? 'offline' : 'ready');
  }, []);

  const restoreSession = useCallback(async () => {
    const result = await restoreGatheringSession({
      epoch: readSessionEpoch(),
      readEpoch: readSessionEpoch,
      getAccessToken: () => tokenStorage.getAccessToken(),
      loadMe: () => api.me(),
    });
    applyRestore(result);
  }, [applyRestore]);

  useEffect(() => onSessionCleared(() => {
    setUser(null);
    setProfile(null);
    setSessionStatus('ready');
  }), []);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  const applySession = useCallback(async (epoch: number, result: SessionBody) => {
    if (readSessionEpoch() !== epoch) return;
    await runSessionWrite(async () => {
      if (readSessionEpoch() !== epoch) return;
      await tokenStorage.save(result.tokens);
    });
    if (readSessionEpoch() !== epoch) return;
    if (result.recoveryCodes?.length) recoveryReveal.set(result.recoveryCodes);
    setUser(result.user);
    setProfile(result.profile);
    setSessionStatus('ready');
    void syncPushRegistration();
  }, []);

  const refreshMe = useCallback(async () => {
    const epoch = readSessionEpoch();
    const me = await api.me();
    if (readSessionEpoch() !== epoch) return;
    setUser(me.user);
    setProfile(me.profile);
    setSessionStatus('ready');
  }, []);

  // A login/register during boot makes the initial restore report `ignored`.
  // If that attempt then fails, leave the splash so login/retry stays reachable.
  const leaveBootingAfterFailedAuth = useCallback(() => {
    setSessionStatus((current) => (current === 'booting' ? 'ready' : current));
  }, []);

  const login = useCallback(async (phone: string, password: string) => {
    const epoch = bumpSessionEpoch();
    try {
      await applySession(epoch, await api.login(phone, password));
    } catch (caught) {
      if (readSessionEpoch() === epoch) leaveBootingAfterFailedAuth();
      throw caught;
    }
  }, [applySession, leaveBootingAfterFailedAuth]);

  const register = useCallback(async (body: GatheringRegisterBody) => {
    const epoch = bumpSessionEpoch();
    try {
      await applySession(epoch, await api.register(body));
    } catch (caught) {
      if (readSessionEpoch() === epoch) leaveBootingAfterFailedAuth();
      throw caught;
    }
  }, [applySession, leaveBootingAfterFailedAuth]);

  const completeProfile = useCallback(async (body: GatheringProfileBody) => {
    const epoch = readSessionEpoch();
    const result = await api.completeProfile(body);
    if (readSessionEpoch() !== epoch) return;
    if (result.recoveryCodes?.length) recoveryReveal.set(result.recoveryCodes);
    setUser(result.user);
    setProfile(result.profile);
  }, []);

  const logout = useCallback(async () => {
    const epoch = bumpSessionEpoch();
    const refreshToken = await tokenStorage.getRefreshToken();
    const cleared = await clearLocalSessionTokens({
      epoch,
      readEpoch: readSessionEpoch,
      clearTokens: () => tokenStorage.clear(),
    });
    if (!shouldApplyLogoutState(epoch, readSessionEpoch)) return;
    if (cleared) {
      recoveryReveal.clear();
      setUser(null);
      setProfile(null);
      setSessionStatus('ready');
    }
    void revokeRefreshTokenOnServer({ apiBase: API_BASE, refreshToken });
  }, []);

  const retrySession = useCallback(async () => {
    if (retryingRef.current) return;
    retryingRef.current = true;
    setRetrying(true);
    try {
      await restoreSession();
    } finally {
      retryingRef.current = false;
      setRetrying(false);
    }
  }, [restoreSession]);

  return useMemo(
    () => ({
      booting: sessionStatus === 'booting',
      sessionStatus,
      retrying,
      user,
      profile,
      login,
      register,
      completeProfile,
      logout,
      refreshMe,
      retrySession,
    }),
    [
      sessionStatus,
      retrying,
      user,
      profile,
      login,
      register,
      completeProfile,
      logout,
      refreshMe,
      retrySession,
    ],
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('AuthProvider가 필요합니다.');
  return ctx;
}
