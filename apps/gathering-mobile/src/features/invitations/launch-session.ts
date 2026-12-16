import type { GatheringInvitationLaunch } from '../../api/client';

let pending: GatheringInvitationLaunch | null = null;

export function setInvitationLaunch(session: GatheringInvitationLaunch) {
  pending = session;
}

export function takeInvitationLaunch(): GatheringInvitationLaunch | null {
  return pending;
}

export function clearInvitationLaunch() {
  pending = null;
}