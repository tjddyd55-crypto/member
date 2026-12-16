import type { LocalMemberClass, MembershipRole, MembershipStatus, PrivacyVisibility } from '@prisma/client';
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
  q: z.string().optional().default(''),
  field: z.enum(SEARCH_FIELDS).default('all'),
  class: z.enum(['YB', 'OB', 'all']).default('all'),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type LocalMemberSearchItem = {
  id: string;
  membershipId: string | null;
  name: string;
  position: string | null;
  memberClass: LocalMemberClass | null;
  primaryCompany: { name: string | null; industry: string | null } | null;
  hasCroppedPhoto: boolean;
  phone: string | null;
  birthDate: string | null;
  birthCalendarType: 'SOLAR' | 'LUNAR' | null;
  memberNumber: string | null;
  joinedAt: string | null;
};

type SearchRow = {
  id: string;
  name: string;
  hanjaName: string | null;
  englishName: string | null;
  phone: string | null;
  birthDate: Date | null;
  birthCalendarType: 'SOLAR' | 'LUNAR';
  memberNumber: string | null;
  joinedAt: Date | null;
  currentPositionText: string | null;
  helpOffer: string | null;
  helpWanted: string | null;
  profileImageFileId: string | null;
  memberClass: LocalMemberClass | null;
  membership: {
    id: string;
    status: MembershipStatus;
    memberClass: LocalMemberClass | null;
    userId: string | null;
  } | null;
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
  if (q.length > 50) {
    throw invalidQuery('검색어는 50자 이하로 입력하세요.');
  }
  return { ...parsed.data, q };
}

function formatSearchDate(value: Date | null | undefined): string | null {
  if (!value) return null;
  return value.toISOString().slice(0, 10);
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

/** DB collation과 무관하게 페이지 커서와 동일한 UTF-16 코드 유닛 순서 */
export function compareMemberSearchByNameThenId(
  a: { name: string; id: string },
  b: { name: string; id: string },
): number {
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

export function isMemberSearchRowAfterCursor(
  row: { name: string; id: string },
  cursor: MemberSearchCursor,
): boolean {
  if (row.name !== cursor.name) return row.name > cursor.name;
  return row.id > cursor.id;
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

  const nameMatch =
    containsInsensitive(row.name, qLower)
    || containsInsensitive(row.hanjaName, qLower)
    || containsInsensitive(row.englishName, qLower);

  if (field === 'name') return nameMatch;
  if (field === 'position') return containsInsensitive(row.currentPositionText, qLower);

  const visibleCompanies = canCompany ? row.companies : [];

  if (field === 'company') {
    return visibleCompanies.some((c) => containsInsensitive(c.companyName, qLower));
  }
  if (field === 'industry') {
    return visibleCompanies.some((c) => containsInsensitive(c.industry, qLower));
  }
  if (field === 'service') {
    return visibleCompanies.some((c) => containsInsensitive(c.services, qLower));
  }
  if (field === 'area') {
    const business = visibleCompanies.some((c) => containsInsensitive(c.businessField, qLower));
    const help =
      containsInsensitive(row.helpOffer, qLower) || containsInsensitive(row.helpWanted, qLower);
    return business || help;
  }

  let match = nameMatch || containsInsensitive(row.currentPositionText, qLower);
  for (const company of visibleCompanies) {
    match ||= containsInsensitive(company.companyName, qLower);
    match ||= containsInsensitive(company.industry, qLower);
    match ||= containsInsensitive(company.services, qLower);
    match ||= containsInsensitive(company.businessField, qLower);
  }
  if (canCompanyPosition) {
    for (const company of visibleCompanies) {
      match ||= containsInsensitive(company.position, qLower);
    }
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

  const canPhone = canViewPrivacyKey('phone', privacyMap, viewerRole, isSelf);
  const canBirth = canViewPrivacyKey('birthDate', privacyMap, viewerRole, isSelf);

  const membershipId =
    row.membership?.status === 'ACTIVE' ? row.membership.id : null;

  return {
    id: row.id,
    membershipId,
    name: row.name,
    position: row.currentPositionText,
    memberClass: row.membership?.memberClass ?? row.memberClass ?? null,
    primaryCompany: primaryCompanyView,
    hasCroppedPhoto: canPhoto && !!row.profileImageFileId,
    phone: canPhone ? row.phone : null,
    birthDate: canBirth ? formatSearchDate(row.birthDate) : null,
    birthCalendarType: canBirth ? row.birthCalendarType : null,
    memberNumber: row.memberNumber,
    joinedAt: formatSearchDate(row.joinedAt),
  };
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

  const listAll = query.q.length === 0;
  const qLower = query.q.toLowerCase();
  const classFilter = query.class === 'all' ? undefined : query.class;

  const rows = await prisma.memberProfile.findMany({
    where: {
      localId,
      deletedAt: null,
      status: 'ACTIVE',
      ...(classFilter
        ? {
            OR: [
              { membership: { is: { status: 'ACTIVE', memberClass: classFilter } } },
              {
                memberClass: classFilter,
                OR: [
                  { membership: { is: null } },
                  { membership: { is: { status: { not: 'ACTIVE' } } } },
                  { membership: { is: { status: 'ACTIVE', memberClass: null } } },
                ],
              },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      hanjaName: true,
      englishName: true,
      phone: true,
      birthDate: true,
      birthCalendarType: true,
      memberNumber: true,
      joinedAt: true,
      currentPositionText: true,
      helpOffer: true,
      helpWanted: true,
      profileImageFileId: true,
      memberClass: true,
      membership: { select: { id: true, status: true, memberClass: true, userId: true } },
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

  const matched = rows
    .filter((row) => {
      if (listAll) return true;
      const isSelf = row.membership?.userId === viewerUserId || viewerProfileId === row.id;
      return profileMatchesField(row, query.field, qLower, viewerRole, isSelf);
    })
    .sort(compareMemberSearchByNameThenId);

  const paged = decoded
    ? matched.filter((row) => isMemberSearchRowAfterCursor(row, decoded))
    : matched;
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