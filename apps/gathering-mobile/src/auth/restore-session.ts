import { sessionBootDecision } from './session-recovery';

export type RestoredUser = {
  user: unknown;
  profile: unknown;
};

export type RestoreResult =
  | { status: 'anonymous' }
  | { status: 'ready'; user: unknown; profile: unknown }
  | { status: 'offline' }
  | { status: 'ignored' };

export async function restoreGatheringSession(deps: {
  epoch: number;
  readEpoch: () => number;
  getAccessToken: () => Promise<string | null>;
  loadMe: () => Promise<RestoredUser>;
}): Promise<RestoreResult> {
  try {
    const token = await deps.getAccessToken();
    if (deps.readEpoch() !== deps.epoch) return { status: 'ignored' };
    if (!token) return { status: 'anonymous' };
    const me = await deps.loadMe();
    if (deps.readEpoch() !== deps.epoch) return { status: 'ignored' };
    return { status: 'ready', user: me.user, profile: me.profile };
  } catch (error) {
    if (deps.readEpoch() !== deps.epoch) return { status: 'ignored' };
    if (sessionBootDecision(error) === 'login') return { status: 'anonymous' };
    return { status: 'offline' };
  }
}
