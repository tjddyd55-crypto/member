import type { FastifyPluginAsync } from 'fastify';
import type { PositionCategory, PositionOrganization } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { localMemberGuard } from './access.js';
import { findPresidentMasterId } from './president-master.js';

type LocalParams = { Params: { localId: string } };

const kindSchema = z.object({ kind: z.enum(['active', 'ob']) }).strict();

export type PresidentListItem = {
  termStart: number | null;
  termEnd?: number;
  name: string;
  yearStart: number;
  yearEnd?: number;
  memberProfileId: string;
  officers?: { roleLabel: string; names: string[] }[];
};

function kindToOrganization(kind: 'active' | 'ob'): PositionOrganization {
  return kind === 'active' ? 'ACTIVE' : 'OB';
}

const catOrder = (c: PositionCategory) =>
  ({ PRESIDIUM: 0, SECRETARIAT: 1, OFFICER: 2 } satisfies Record<PositionCategory, number>)[c];

type YearRow = {
  year: number;
  memberProfileId: string;
  name: string;
  termNumber: number | null;
};

function mergeConsecutiveTerms(rows: YearRow[]): Omit<PresidentListItem, 'officers'>[] {
  if (!rows.length) return [];

  const byMember = new Map<string, YearRow[]>();
  for (const row of rows) {
    const list = byMember.get(row.memberProfileId) ?? [];
    list.push(row);
    byMember.set(row.memberProfileId, list);
  }

  const items: Omit<PresidentListItem, 'officers'>[] = [];

  for (const memberRows of byMember.values()) {
    memberRows.sort((a, b) => a.year - b.year);
    let groupStart = 0;
    for (let i = 1; i <= memberRows.length; i++) {
      const prev = memberRows[i - 1]!;
      const curr = memberRows[i];
      if (curr && curr.year === prev.year + 1) continue;

      const slice = memberRows.slice(groupStart, i);
      const yearStart = slice[0]!.year;
      const yearEnd = slice[slice.length - 1]!.year;
      const termNumbers = slice.map((s) => s.termNumber).filter((t): t is number => t != null);
      const termStart = termNumbers.length ? Math.min(...termNumbers) : null;
      let termEnd: number | undefined;
      if (termNumbers.length) {
        const maxTerm = Math.max(...termNumbers);
        if (termStart != null && maxTerm > termStart) termEnd = maxTerm;
      }

      items.push({
        termStart,
        ...(termEnd != null ? { termEnd } : {}),
        name: slice[0]!.name,
        yearStart,
        ...(yearEnd > yearStart ? { yearEnd } : {}),
        memberProfileId: slice[0]!.memberProfileId,
      });
      groupStart = i;
    }
  }

  items.sort((a, b) => {
    if (a.yearStart !== b.yearStart) return a.yearStart - b.yearStart;
    const aTerm = a.termStart ?? Number.MAX_SAFE_INTEGER;
    const bTerm = b.termStart ?? Number.MAX_SAFE_INTEGER;
    return aTerm - bTerm;
  });

  return items;
}

async function loadOfficersForYear(
  localId: string,
  organization: PositionOrganization,
  presidentMasterId: string,
  year: number,
): Promise<{ roleLabel: string; names: string[] }[]> {
  const positions = await prisma.positionMaster.findMany({
    where: {
      localId,
      organization,
      category: { in: ['PRESIDIUM', 'SECRETARIAT'] },
      NOT: { id: presidentMasterId },
    },
    select: { id: true, name: true, category: true, sortOrder: true },
  });
  positions.sort((a, b) => {
    if (a.category !== b.category) return catOrder(a.category) - catOrder(b.category);
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.name.localeCompare(b.name, 'ko');
  });

  if (!positions.length) return [];

  const positionIds = positions.map((p) => p.id);
  const histories = await prisma.memberPositionHistory.findMany({
    where: {
      localId,
      year,
      positionMasterId: { in: positionIds },
    },
    select: {
      positionMasterId: true,
      member: { select: { name: true, status: true, deletedAt: true } },
    },
  });

  const byPosition = new Map<string, string[]>();
  for (const h of histories) {
    if (h.member.deletedAt != null || h.member.status !== 'ACTIVE') continue;
    const pid = h.positionMasterId!;
    const names = byPosition.get(pid) ?? [];
    names.push(h.member.name);
    byPosition.set(pid, names);
  }

  const officers: { roleLabel: string; names: string[] }[] = [];
  for (const pos of positions) {
    const names = byPosition.get(pos.id) ?? [];
    if (names.length) officers.push({ roleLabel: pos.name, names });
  }
  return officers;
}

export async function listPresidents(
  localId: string,
  kind: 'active' | 'ob',
): Promise<{ kind: 'active' | 'ob'; items: PresidentListItem[] }> {
  const organization = kindToOrganization(kind);
  const presidentMasterId = await findPresidentMasterId(localId, organization, { includeInactive: true });
  if (!presidentMasterId) return { kind, items: [] };

  const histories = await prisma.memberPositionHistory.findMany({
    where: {
      localId,
      positionMasterId: presidentMasterId,
      year: { not: null },
      member: { deletedAt: null },
    },
    select: {
      year: true,
      termNumber: true,
      memberProfileId: true,
      member: { select: { name: true } },
    },
    orderBy: { year: 'asc' },
  });

  const yearRows: YearRow[] = histories
    .filter((h): h is typeof h & { year: number } => h.year != null)
    .map((h) => ({
      year: h.year,
      memberProfileId: h.memberProfileId,
      name: h.member.name,
      termNumber: h.termNumber,
    }));

  const merged = mergeConsecutiveTerms(yearRows);
  const items: PresidentListItem[] = await Promise.all(
    merged.map(async (entry) => {
      const officers = await loadOfficersForYear(localId, organization, presidentMasterId, entry.yearStart);
      return {
        ...entry,
        ...(officers.length ? { officers } : {}),
      };
    }),
  );

  return { kind, items };
}

export const localPresidentsRoutes: FastifyPluginAsync = async (app) => {
  app.get<LocalParams>('/api/local/:localId/presidents', {
    preHandler: [app.authenticateGathering, localMemberGuard],
  }, async (request) => {
    const localId = request.localAccess!.localId;
    const { kind } = kindSchema.parse(request.query);
    return listPresidents(localId, kind);
  });
};