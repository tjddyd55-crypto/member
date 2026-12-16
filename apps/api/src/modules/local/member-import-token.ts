import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../lib/errors.js';
import { gatheringStableLinkSecret } from '../gathering/crypto.js';
import { sha256 } from '../gathering/crypto.js';

export const MEMBER_IMPORT_PREVIEW_TTL_MS = 15 * 60 * 1000;
const TOKEN_PURPOSE = 'local-member-import-preview:v1';

export type ImportPreviewRow = {
  index: number;
  values: Record<string, string | null>;
  errors: string[];
  duplicateInFile: string[];
  duplicateExisting: string[];
};

export type ImportPreviewPayload = {
  v: 1;
  localId: string;
  actorUserId: string;
  exp: number;
  nonce: string;
  rows: ImportPreviewRow[];
};

const consumedTokens = new Map<string, number>();

function pruneConsumed(now = Date.now()) {
  for (const [hash, exp] of consumedTokens) {
    if (exp <= now) consumedTokens.delete(hash);
  }
}

export function resetImportPreviewConsumptionForTests() {
  consumedTokens.clear();
}

function signBody(bodyB64: string): string {
  return createHmac('sha256', gatheringStableLinkSecret()).update(`${TOKEN_PURPOSE}:${bodyB64}`).digest('base64url');
}

export function issueImportPreviewToken(
  payload: Omit<ImportPreviewPayload, 'exp' | 'nonce' | 'v'>,
  options?: { exp?: number },
) {
  const full: ImportPreviewPayload = {
    v: 1,
    ...payload,
    nonce: randomBytes(12).toString('base64url'),
    exp: options?.exp ?? Date.now() + MEMBER_IMPORT_PREVIEW_TTL_MS,
  };
  const bodyB64 = Buffer.from(JSON.stringify(full)).toString('base64url');
  return `${bodyB64}.${signBody(bodyB64)}`;
}

function tokenSegments(token: string): [bodyB64: string, sig: string] {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new AppError(400, 'IMPORT_PREVIEW_TOKEN_INVALID', '미리보기 토큰이 올바르지 않습니다.');
  }
  return [parts[0], parts[1]];
}

export function importPreviewConsumptionKey(bodyB64: string, sig: string): string {
  return sha256(`${bodyB64}.${sig}`);
}

export function parseImportPreviewToken(token: string): ImportPreviewPayload {
  const [bodyB64, sig] = tokenSegments(token);
  const expected = signBody(bodyB64);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new AppError(400, 'IMPORT_PREVIEW_TOKEN_INVALID', '미리보기 토큰이 올바르지 않습니다.');
  }
  let parsed: ImportPreviewPayload;
  try {
    parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8')) as ImportPreviewPayload;
  } catch {
    throw new AppError(400, 'IMPORT_PREVIEW_TOKEN_INVALID', '미리보기 토큰이 올바르지 않습니다.');
  }
  if (parsed.v !== 1 || !parsed.localId || !parsed.actorUserId || !parsed.nonce || !Array.isArray(parsed.rows)) {
    throw new AppError(400, 'IMPORT_PREVIEW_TOKEN_INVALID', '미리보기 토큰이 올바르지 않습니다.');
  }
  if (parsed.exp < Date.now()) {
    throw new AppError(400, 'IMPORT_PREVIEW_TOKEN_EXPIRED', '미리보기가 만료되었습니다. 다시 업로드해 주세요.');
  }
  return parsed;
}

export function assertImportPreviewTokenFresh(token: string) {
  const [bodyB64, sig] = tokenSegments(token);
  parseImportPreviewToken(token);
  pruneConsumed();
  const hash = importPreviewConsumptionKey(bodyB64, sig);
  if (consumedTokens.has(hash)) {
    throw new AppError(400, 'IMPORT_PREVIEW_TOKEN_USED', '이미 처리된 미리보기입니다. 다시 업로드해 주세요.');
  }
  consumedTokens.set(hash, Date.now() + MEMBER_IMPORT_PREVIEW_TTL_MS);
}