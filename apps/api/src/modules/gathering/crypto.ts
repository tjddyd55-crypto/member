import { createHash, createHmac, randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import {
  STABLE_INVITE_PREFIX,
  STABLE_UPLOAD_LINK_PREFIX,
} from './constants.js';

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

export function createRecoveryCode() {
  const bytes = randomBytes(8);
  let raw = '';
  for (const byte of bytes) {
    raw += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function normalizeRecoveryCode(input: string) {
  return input.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function inviteLink(token: string) {
  return `jcikorea://invite/${token}`;
}

export function gatheringStableLinkSecret() {
  if (env.GATHERING_INVITE_LINK_SECRET) return env.GATHERING_INVITE_LINK_SECRET;
  return createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update('gathering-invite-link-secret:v1')
    .digest('hex');
}

export function stableGatheringInviteToken(inviteId: string) {
  return createHmac('sha256', gatheringStableLinkSecret())
    .update(`${STABLE_INVITE_PREFIX}${inviteId}`)
    .digest('base64url');
}

export function isStableGatheringInvite(invite: { id: string; tokenHash: string }) {
  return invite.tokenHash === sha256(stableGatheringInviteToken(invite.id));
}

export function stableGatheringUploadToken(linkId: string) {
  return createHmac('sha256', gatheringStableLinkSecret())
    .update(`${STABLE_UPLOAD_LINK_PREFIX}${linkId}`)
    .digest('hex');
}

export function isStableGatheringUploadLink(link: { id: string; tokenHash: string }) {
  const token = stableGatheringUploadToken(link.id);
  return link.tokenHash === createHash('sha256').update(token).digest('hex');
}

export function uploadLinkPublicPath(token: string) {
  return `/api/gathering/public/uploads/${token}`;
}

export function gatheringJoinCode(token: string) {
  const locator = sha256(token).slice(0, 4);
  const proof = sha256('join-code-v1:' + token).slice(0, 12);
  return (locator + proof).toUpperCase().match(/.{4}/g)!.join('-');
}
