import { timingSafeEqual } from 'node:crypto';
import { AppError } from '../../lib/errors.js';
import { partnerConfig } from './invitation-partner.js';

export type GiPartnerApiConfig = { secret: string; apiBaseUrl: string; publicBaseUrl: string | null };

export function giPartnerApiConfig(): GiPartnerApiConfig | null {
  const base = partnerConfig();
  if (!base) return null;
  const apiBase =
    process.env.GI_PARTNER_API_BASE_URL?.trim().replace(/\/+$/, '') ||
    process.env.GI_PARTNER_BASE_URL?.trim().replace(/\/+$/, '') ||
    null;
  if (!apiBase) return null;
  return { secret: base.secret, apiBaseUrl: apiBase, publicBaseUrl: base.baseUrl };
}

export function requireGiPartnerApi(): GiPartnerApiConfig {
  const cfg = giPartnerApiConfig();
  if (!cfg) {
    throw new AppError(503, 'GI_PARTNER_NOT_CONFIGURED', 'GLOBAL INVITATION 연동이 아직 설정되지 않았습니다.');
  }
  return cfg;
}

export function safeEqualSecret(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

async function giFetch<T>(cfg: GiPartnerApiConfig, path: string, init?: RequestInit): Promise<T> {
  const url = cfg.apiBaseUrl + path;
  const res = await fetch(url, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-gi-partner-secret': cfg.secret,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new AppError(502, 'GI_PARTNER_UPSTREAM', 'GLOBAL INVITATION 서버 요청에 실패했습니다.');
  }
  return (await res.json()) as T;
}

export type GiRecipientRegisterItem = {
  recipientRef: string;
  kind: 'MEMBER' | 'EXTERNAL';
  expiresAt?: string;
};

export async function giRegisterRecipients(
  cfg: GiPartnerApiConfig,
  jciInvitationId: string,
  recipients: GiRecipientRegisterItem[],
  reissue?: boolean,
) {
  return giFetch<{ items: Array<{ recipientRef: string; recipientId: string; token: string | null; existing?: boolean }> }>(
    cfg,
    `/api/partner/jci/invitations/${encodeURIComponent(jciInvitationId)}/recipients`,
    { method: 'POST', body: JSON.stringify({ recipients, reissue: reissue ?? false }) },
  );
}

export async function giRevokeRecipient(cfg: GiPartnerApiConfig, giRecipientId: string) {
  return giFetch<{ ok?: boolean }>(cfg, `/api/partner/jci/recipients/${encodeURIComponent(giRecipientId)}/revoke`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function giListRsvps(cfg: GiPartnerApiConfig, jciInvitationId: string) {
  return giFetch<{ items: unknown[]; summary: Record<string, unknown> }>(
    cfg,
    `/api/partner/jci/invitations/${encodeURIComponent(jciInvitationId)}/rsvps`,
  );
}

export async function giGroupStorage(cfg: GiPartnerApiConfig, groupId: string) {
  return giFetch<{ groupId: string; bytes: number; fileCount: number; reportedAt: string }>(
    cfg,
    `/api/partner/jci/groups/${encodeURIComponent(groupId)}/storage`,
  );
}
export type GiPublicLink = {
  jciInvitationId: string;
  giInvitationId: string;
  published: boolean;
  shareSlug: string | null;
  sharePath: string | null;
};

export async function giGetPublicLink(cfg: GiPartnerApiConfig, jciInvitationId: string) {
  return giFetch<GiPublicLink>(
    cfg,
    '/api/partner/jci/invitations/' + encodeURIComponent(jciInvitationId) + '/public-link',
  );
}
