import type { SessionGate } from './session-recovery';

export type SplashNavigation =
  | { kind: 'loading' }
  | { kind: 'recovery' }
  | { kind: 'href'; href: string };

/** 부팅·복구 후 스플래시에서 이동할 화면(딥링크 초대는 복원 후 목적지). */
export function resolveSplashNavigation(
  gate: SessionGate,
  pendingInvite: string | null | undefined,
  hasRecoveryCodes: boolean,
): SplashNavigation {
  if (gate === 'loading' || pendingInvite === undefined) return { kind: 'loading' };
  if (gate === 'recovery') return { kind: 'recovery' };
  if (gate === 'login') return { kind: 'href', href: '/(auth)/login' };
  if (hasRecoveryCodes) return { kind: 'href', href: '/(auth)/recovery-codes' };
  if (pendingInvite) return { kind: 'href', href: `/invite/${pendingInvite}` };
  return { kind: 'href', href: '/(app)/groups' };
}