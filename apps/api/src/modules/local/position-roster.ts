import type { FastifyPluginAsync } from 'fastify';
import type { PositionCategory, PositionOrganization } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { localMemberGuard } from './access.js';

type LocalParams = { Params: { localId: string } };
type MemberRoute = { Params: { localId: string; memberProfileId: string } };

const organizationSchema = z.enum(['ACTIVE', 'OB']);

const rosterQuerySchema = z
  .object({
    organization: organizationSchema,
    year: z.coerce.number().int().min(1900).max(2200).optional(),
  })
  .strict();

const catOrder = (c: PositionCategory) =>
  ({ PRESIDIUM: 0, SECRETARIAT: 1, OFFICER: 2 } satisfies Record<PositionCategory, number>)[c];

const orgOrder = (o: PositionOrganization) => (o === 'ACTIVE' ? 0 : 1);

function profileNotFound() {
  return new AppError(404, 'LOCAL_PROFILE_NOT_FOUND', '회원 프로필을 찾을 수 없습니다.');
}

export type PositionHistoryItem = {
  assignmentId: string;
  year: number;
  organization: PositionOrganization;
  category: PositionCategory;
  positionId: string;
  positionName: string;
  termNumber: number | null;
};

export async function getMemberPositionHistory(
  localId: string,
  memberProfileId: string,
): Promise<{ items: PositionHistoryItem[] }> {
  const profile = await prisma.memberProfile.findFirst({
    where: { id: memberProfileId, localId, deletedAt: null, status: 'ACTIVE' },
    select: { id: true },
  });
  if (!profile) throw profileNotFound();

  const rows = await prisma.memberPositionHistory.findMany({
    where: {
      localId,
      memberProfileId,
      year: { not: null },
      positionMasterId: { not: null },
    },
    select: {
      id: true,
      year: true,
      termNumber: true,
      positionMasterId: true,
      position: {
        select: {
          id: true,
          name: true,
          organization: true,
          category: true,
          sortOrder: true,
        },
      },
    },
  });

  const items: (PositionHistoryItem & { sortOrder: number })[] = [];
  for (const row of rows) {
    if (row.year == null || !row.position) continue;
    items.push({
      assignmentId: row.id,
      year: row.year,
      organization: row.position.organization,
      category: row.position.category,
      positionId: row.position.id,
      positionName: row.position.name,
      termNumber: row.termNumber,
      sortOrder: row.position.sortOrder,
    });
  }

  items.sort((a, b) => {
    if (a.year !== b.year) return b.year - a.year;
    if (a.organization !== b.organization) return orgOrder(a.organization) - orgOrder(b.organization);
    if (a.category !== b.category) return catOrder(a.category) - catOrder(b.category);
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.positionName.localeCompare(b.positionName, 'ko');
  });

  return {
    items: items.map(({ sortOrder: _sortOrder, ...dto }) => dto),
  };
}

export type PositionRosterMember = { memberProfileId: string; name: string };

export type PositionRosterPosition = {
  positionId: string;
  name: string;
  termNumber: number | null;
  members: PositionRosterMember[];
};

export type PositionRosterGroup = {
  category: PositionCategory;
  positions: PositionRosterPosition[];
};

export type PositionRosterResponse = {
  organization: PositionOrganization;
  year: number | null;
  availableYears: number[];
  groups: PositionRosterGroup[];
};

const activeMemberWhere = { deletedAt: null, status: 'ACTIVE' as const };

export async function getPositionRoster(
  localId: string,
  organization: PositionOrganization,
  yearParam?: number,
): Promise<PositionRosterResponse> {
  const allRows = await prisma.memberPositionHistory.findMany({
    where: {
      localId,
      year: { not: null },
      positionMasterId: { not: null },
      position: { organization },
      member: activeMemberWhere,
    },
    select: { year: true },
  });

  const yearSet = new Set<number>();
  for (const row of allRows) {
    if (row.year != null) yearSet.add(row.year);
  }
  const availableYears = [...yearSet].sort((a, b) => b - a);

  let year: number | null;
  if (yearParam != null) {
    year = yearParam;
  } else {
    year = availableYears[0] ?? null;
  }

  if (year == null) {
    return { organization, year: null, availableYears, groups: [] };
  }

  const assignments = await prisma.memberPositionHistory.findMany({
    where: {
      localId,
      year,
      positionMasterId: { not: null },
      position: { organization },
      member: activeMemberWhere,
    },
    select: {
      termNumber: true,
      positionMasterId: true,
      memberProfileId: true,
      member: { select: { name: true } },
      position: {
        select: {
          id: true,
          name: true,
          category: true,
          sortOrder: true,
        },
      },
    },
  });

  type Bucket = {
    category: PositionCategory;
    sortOrder: number;
    name: string;
    members: { memberProfileId: string; name: string; termNumber: number | null }[];
  };

  const byPosition = new Map<string, Bucket>();
  for (const row of assignments) {
    if (!row.position || !row.positionMasterId) continue;
    const pid = row.positionMasterId;
    let bucket = byPosition.get(pid);
    if (!bucket) {
      bucket = {
        category: row.position.category,
        sortOrder: row.position.sortOrder,
        name: row.position.name,
        members: [],
      };
      byPosition.set(pid, bucket);
    }
    bucket.members.push({
      memberProfileId: row.memberProfileId,
      name: row.member.name,
      termNumber: row.termNumber,
    });
  }

  const byCategory = new Map<PositionCategory, PositionRosterPosition[]>();
  for (const [positionId, bucket] of byPosition) {
    const termNumbers = bucket.members.map((m) => m.termNumber);
    const distinctTerms = new Set(termNumbers);
    const termNumber =
      distinctTerms.size === 1 && termNumbers[0] != null ? termNumbers[0]! : null;

    bucket.members.sort((a, b) => a.name.localeCompare(b.name, 'ko'));

    const positionDto: PositionRosterPosition = {
      positionId,
      name: bucket.name,
      termNumber,
      members: bucket.members.map((m) => ({ memberProfileId: m.memberProfileId, name: m.name })),
    };

    const list = byCategory.get(bucket.category) ?? [];
    list.push(positionDto);
    byCategory.set(bucket.category, list);
  }

  const categorySequence: PositionCategory[] = ['PRESIDIUM', 'SECRETARIAT', 'OFFICER'];
  const groups: PositionRosterGroup[] = [];
  for (const category of categorySequence) {
    const positions = byCategory.get(category);
    if (!positions?.length) continue;
    positions.sort((a, b) => {
      const ba = byPosition.get(a.positionId)!;
      const bb = byPosition.get(b.positionId)!;
      if (ba.sortOrder !== bb.sortOrder) return ba.sortOrder - bb.sortOrder;
      return a.name.localeCompare(b.name, 'ko');
    });
    groups.push({ category, positions });
  }

  return { organization, year, availableYears, groups };
}

export const localPositionRosterRoutes: FastifyPluginAsync = async (app) => {
  const memberAuth = { preHandler: [app.authenticateGathering, localMemberGuard] };

  app.get<MemberRoute>(
    '/api/local/:localId/members/:memberProfileId/position-history',
    memberAuth,
    async (request) => {
      const localId = request.localAccess!.localId;
      return getMemberPositionHistory(localId, request.params.memberProfileId);
    },
  );

  app.get<LocalParams>('/api/local/:localId/position-roster', memberAuth, async (request) => {
    const localId = request.localAccess!.localId;
    const query = rosterQuerySchema.parse(request.query);
    return getPositionRoster(localId, query.organization, query.year);
  });
};