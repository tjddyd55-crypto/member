import type { LocalMemberClass, MembershipRole, PrivacyVisibility } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { SlidingWindowLimiter } from '../gathering/rate-limit.js';
import {
  canViewPrivacyKey,
  resolvePrivacyMap,
} from '../../services/privacy.js';
import { localMemberGuard } from './access.js';

type LocalParams = { Params: { localId: string } };

const SEARCH_FIELDS = ['all', 'name', 'company', 'industry', 'service', 'area', 'position'] as const;
type SearchField = (typeof SEARCH_FIELDS)[number];

const querySchema = z.object({
  q: z.string(),
  field: z.enum(SEARCH_FIELDS).default('all'),
  class: z.enum(['YB', 'OB', 'all']).default('all'),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type LocalMemberSearchItem = {
  id: string;
  name: string;
  position: string | null;
  memberClass: LocalMemberClass | null;
  primaryCompany: { name: string | null; industry: string | null } | null;
  hasCroppedPhoto: boolean;
};

type SearchRow = {
  id: string;
  name: string;
  hanjaName: string | null;
  englishName: string | null;
  currentPositionText: string | null;
  helpOffer: string | null;
  helpWanted: string | null;
  profileImageFileId: string | null;
  membership: { memberClass: LocalMemberClass | null; userId: string | null } | null;
  companies: Array<{
    companyName: string;
    position: string | null;
    industry: string | null;
    businessField: string | null;
    services: string | null;
    isPrimary: boolean;
    sortOrder: number;
    createdAt: Date;
  }>;
  privacySettings: Array<{ fieldKey: string; visibility: PrivacyVisibility }>;
};

function invalidQuery(message: string) {
  return new AppError(400, 'LOCAL_MEMBER_SEARCH_INVALID', message);
}

export function parseMemberSearchQuery(input: Record<string, unknown>) {
  const parsed = querySchema.safeParse({
    q: input.q ?? '',
    field: input.field ?? 'all',
    class: input.class ?? 'all',
    cursor: input.cursor,
    limit: input.limit,
  });
  if (!parsed.success) {
    throw invalidQuery('회원 검색 조건이 올바르지 않습니다.');
  }
  const q = parsed.data.q.trim();
  if (q.length < 1 || q.length > 50) {
    throw invalidQuery('검색어는 1자 이상 50자 이하로 입력하세요.');
  }
  return { ...parsed.data, q };
}

type MemberSearchCursor = { name: string; id: string };

export function encodeMemberSearchCursor(cursor: MemberSearchCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeMemberSearchCursor(raw: string): MemberSearchCursor | null {
  try {
    const decoded = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as MemberSearchCursor;
    if (typeof decoded.name !== 'string' || typeof decoded.id !== 'string') return null;
    return decoded;
  } catch {
    return null;
  }
}

function containsInsensitive(haystack: string | null | undefined, needle: string): boolean {
  if (!haystack) return false;
  return haystack.toLowerCase().includes(needle);
}

function primaryCompany(companies: SearchRow['companies']) {
  const sorted = [...companies].sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
  return sorted[0];
}

function profileMatchesField(
  row: SearchRow,
  field: SearchField,
  qLower: string,
  viewerRole: MembershipRole,
  isSelf: boolean,
): boolean {
  const privacyMap = resolvePrivacyMap(row.privacySettings);
  const canCompany = canViewPrivacyKey('companyName', privacyMap, viewerRole, isSelf);
  const canCompanyPosition = canViewPrivacyKey('companyPosition', privacyMap, viewerRole, isSelf);
  const primary = primaryCompany(row.companies);

  const nameMatch =
    containsInsensitive(row.name, qLower)
    || containsInsensitive(row.hanjaName, qLower)
    || containsInsensitive(row.englishName, qLower);

  if (field === 'name') return nameMatch;
  if (field === 'position') return containsInsensitive(row.currentPositionText, qLower);

  if (field === 'company') {
    return canCompany && !!primary && containsInsensitive(primary.companyName, qLower);
  }
  if (field === 'industry') {
    return canCompany && !!primary && containsInsensitive(primary.industry, qLower);
  }
  if (field === 'service') {
    return canCompany && !!primary && containsInsensitive(primary.services, qLower);
  }
  if (field === 'area') {
    const business = canCompany && !!primary && containsInsensitive(primary.businessField, qLower);
    const help =
      containsInsensitive(row.helpOffer, qLower) || containsInsensitive(row.helpWanted, qLower);
    return business || help;
  }

  let match = nameMatch || containsInsensitive(row.currentPositionText, qLower);
  if (canCompany && primary) {
    match ||= containsInsensitive(primary.companyName, qLower);
    match ||= containsInsensitive(primary.industry, qLower);
    match ||= containsInsensitive(primary.services, qLower);
    match ||= containsInsensitive(primary.businessField, qLower);
  }
  if (canCompanyPosition && primary) {
    match ||= containsInsensitive(primary.position, qLower);
  }
  match ||= containsInsensitive(row.helpOffer, qLower);
  match ||= containsInsensitive(row.helpWanted, qLower);
  return match;
}

function toSearchItem(
  row: SearchRow,
  viewerRole: MembershipRole,
  isSelf: boolean,
): LocalMemberSearchItem {
  const privacyMap = resolvePrivacyMap(row.privacySettings);
  const canCompany = canViewPrivacyKey('companyName', privacyMap, viewerRole, isSelf);
  const canPhoto = canViewPrivacyKey('photo', privacyMap, viewerRole, isSelf);
  const primary = primaryCompany(row.companies);

  let primaryCompanyView: LocalMemberSearchItem['primaryCompany'] = null;
  if (primary && canCompany) {
    primaryCompanyView = {
      name: primary.companyName,
      industry: primary.industry,
    };
  }

  return {
    id: row.id,
    name: row.name,
    position: row.currentPositionText,
    memberClass: row.membership?.memberClass ?? null,
    primaryCompany: primaryCompanyView,
    hasCroppedPhoto: canPhoto && !!row.profileImageFileId,
  };
}

function afterCursor(row: SearchRow, cursor: MemberSearchCursor): boolean {
  if (row.name > cursor.name) return true;
  if (row.name < cursor.name) return false;
  return row.id > cursor.id;
}

export async function searchLocalMembers(
  localId: string,
  query: ReturnType<typeof parseMemberSearchQuery>,
  viewerUserId: string,
  viewerRole: MembershipRole,
  viewerProfileId: string | null,
) {
  const decoded = query.cursor ? decodeMemberSearchCursor(query.cursor) : null;
  if (query.cursor && !decoded) {
    throw invalidQuery('페이지 커서가 올바르지 않습니다.');
  }

  const qLower = query.q.toLowerCase();
  const classFilter = query.class === 'all' ? undefined : query.class;

  const rows = await prisma.memberProfile.findMany({
    where: {
      localId,
      deletedAt: null,
      status: 'ACTIVE',
      ...(classFilter
        ? { membership: { is: { status: 'ACTIVE', memberClass: classFilter } } }
        : {}),
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      hanjaName: true,
      englishName: true,
      currentPositionText: true,
      helpOffer: true,
      helpWanted: true,
      profileImageFileId: true,
      membership: { select: { memberClass: true, userId: true } },
      companies: {
        orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: {
          companyName: true,
          position: true,
          industry: true,
          businessField: true,
          services: true,
          isPrimary: true,
          sortOrder: true,
          createdAt: true,
        },
      },
      privacySettings: { select: { fieldKey: true, visibility: true } },
    },
  });

  const matched = rows.filter((row) => {
    const isSelf = row.membership?.userId === viewerUserId || viewerProfileId === row.id;
    return profileMatchesField(row, query.field, qLower, viewerRole, isSelf);
  });

  const paged = decoded ? matched.filter((row) => afterCursor(row, decoded)) : matched;
  const slice = paged.slice(0, query.limit);
  const items = slice.map((row) => {
    const isSelf = row.membership?.userId === viewerUserId || viewerProfileId === row.id;
    return toSearchItem(row, viewerRole, isSelf);
  });

  const last = slice[slice.length - 1];
  const hasMore = paged.length > query.limit;
  const nextCursor = hasMore && last ? encodeMemberSearchCursor({ name: last.name, id: last.id }) : null;

  return { items, nextCursor };
}

const searchLimiter = new SlidingWindowLimiter(60, 60_000);

export const localMemberSearchRoutes: FastifyPluginAsync = async (app) => {
  const memberAuth = { preHandler: [app.authenticateGathering, localMemberGuard] };

  app.get<LocalParams>('/api/local/:localId/members', memberAuth, async (request) => {
    const access = request.localAccess!;
    searchLimiter.assert(access.userId);
    const query = parseMemberSearchQuery(request.query as Record<string, unknown>);
    return searchLocalMembers(
      request.params.localId,
      query,
      access.userId,
      access.role,
      access.memberProfileId,
    );
  });
};