import type { GatheringPermission } from '@member/gathering-domain';
import { summarizeFinance } from '@member/gathering-domain';
import type { GatheringHomeSummary } from '@member/contracts';
import { prisma } from '../../lib/prisma.js';
import { requireGroupMember } from './access.js';
import { loadPresentInput } from './finance/ledger.js';

type FinanceYearRow = {
  id: string;
  year: number;
  status: string;
  startsAt: Date;
  endsAt: Date;
  openingBalanceWon: number;
};

type EventPick = {
  id: string;
  title: string;
  startsAt: Date;
  place: string | null;
};

export async function gatheringHomeSummary(userId: string, groupId: string): Promise<GatheringHomeSummary> {
  const access = await requireGroupMember(userId, groupId, 'read');
  const [group, financeYear, hasArchive, activeMembers, officerRows, president] = await Promise.all([
    prisma.gatheringGroup.findUniqueOrThrow({
      where: { id: groupId },
      select: { id: true, name: true },
    }),
    prisma.gatheringFinanceYear.findFirst({
      where: { groupId, status: 'OPEN' },
      orderBy: { year: 'desc' },
    }),
    hasClosedArchive(groupId),
    prisma.gatheringMembership.count({ where: { groupId, status: 'ACTIVE' } }),
    prisma.gatheringRoleAssignment.findMany({
      where: { groupId, revokedAt: null, role: { not: 'MEMBER' } },
      select: { id: true },
    }),
    findPresidentSummary(groupId),
  ]);

  const yearView = financeYear ? toYearView(financeYear) : null;
  const counts = financeYear
    ? await loadYearCounts(groupId, financeYear)
    : { activeMembers, eventsThisYear: 0, photosThisYear: 0 };
  counts.activeMembers = activeMembers;

  const balanceWon =
    financeYear && access.permissions.includes('FINANCE_READ')
      ? await balanceForFinanceYear(financeYear)
      : null;

  const { nextEvent, recentEvent } = financeYear
    ? await loadHighlightEvents(groupId, financeYear.startsAt, financeYear.endsAt)
    : { nextEvent: null, recentEvent: null };

  return {
    group: { id: group.id, name: group.name },
    year: yearView,
    hasArchive,
    officers: {
      presidentName: president?.displayName ?? null,
      title: president?.title ?? null,
      count: officerRows.length,
    },
    counts,
    balanceWon,
    nextEvent,
    recentEvent,
    quickActions: quickActionsFor(access.permissions),
  };
}

async function hasClosedArchive(groupId: string) {
  const count = await prisma.gatheringFinanceYear.count({
    where: {
      groupId,
      status: 'CLOSED',
      snapshot: { isNot: null },
      handovers: { some: { status: 'FINALIZED' } },
    },
  });
  return count > 0;
}

async function balanceForFinanceYear(financeYear: FinanceYearRow) {
  const input = await loadPresentInput(financeYear);
  return summarizeFinance({
    openingBalanceWon: input.openingBalanceWon,
    entries: input.entries,
    duesPaidWon: input.duesPaidWon,
  }).balanceWon;
}

async function loadYearCounts(groupId: string, financeYear: FinanceYearRow) {
  const range = { gte: financeYear.startsAt, lte: financeYear.endsAt };
  const [activeMembers, eventsThisYear, photosThisYear] = await Promise.all([
    prisma.gatheringMembership.count({ where: { groupId, status: 'ACTIVE' } }),
    prisma.gatheringEvent.count({
      where: {
        groupId,
        deletedAt: null,
        status: { not: 'CANCELLED' },
        startsAt: range,
      },
    }),
    countPhotosInFinanceYear(groupId, financeYear.startsAt, financeYear.endsAt),
  ]);
  return { activeMembers, eventsThisYear, photosThisYear };
}

async function countPhotosInFinanceYear(groupId: string, startsAt: Date, endsAt: Date) {
  const events = await prisma.gatheringEvent.findMany({
    where: { groupId, deletedAt: null, startsAt: { gte: startsAt, lte: endsAt } },
    select: { id: true },
  });
  const eventIds = events.map((row) => row.id);
  const [eventPhotos, standalonePhotos] = await Promise.all([
    eventIds.length === 0
      ? 0
      : prisma.gatheringMediaAsset.count({
          where: {
            groupId,
            kind: 'PHOTO',
            status: 'READY',
            deletedAt: null,
            eventId: { in: eventIds },
          },
        }),
    prisma.gatheringMediaAsset.count({
      where: {
        groupId,
        kind: 'PHOTO',
        status: 'READY',
        deletedAt: null,
        eventId: null,
        createdAt: { gte: startsAt, lte: endsAt },
      },
    }),
  ]);
  return eventPhotos + standalonePhotos;
}

async function loadHighlightEvents(groupId: string, startsAt: Date, endsAt: Date) {
  const now = new Date();
  const nextFrom = now > startsAt ? now : startsAt;
  const baseWhere = {
    groupId,
    deletedAt: null,
    status: { not: 'CANCELLED' as const },
  };
  const [nextRow, recentRow] = await Promise.all([
    nextFrom <= endsAt
      ? prisma.gatheringEvent.findFirst({
          where: {
            ...baseWhere,
            startsAt: { gte: nextFrom, lte: endsAt },
          },
          orderBy: { startsAt: 'asc' },
          select: { id: true, title: true, startsAt: true, place: true },
        })
      : Promise.resolve(null),
    now > startsAt
      ? prisma.gatheringEvent.findFirst({
          where: {
            ...baseWhere,
            startsAt: { gte: startsAt, lte: endsAt, lt: now },
          },
          orderBy: { startsAt: 'desc' },
          select: { id: true, title: true, startsAt: true, place: true },
        })
      : Promise.resolve(null),
  ]);
  return {
    nextEvent: nextRow ? presentHomeEvent(nextRow) : null,
    recentEvent: recentRow ? presentHomeEvent(recentRow) : null,
  };
}

function presentHomeEvent(row: EventPick) {
  return {
    id: row.id,
    title: row.title,
    startsAt: row.startsAt.toISOString(),
    place: row.place,
  };
}

function toYearView(financeYear: FinanceYearRow) {
  return {
    id: financeYear.year,
    label: `${financeYear.year}년도`,
    status: financeYear.status,
    startsOn: financeYear.startsAt.toISOString(),
    endsOn: financeYear.endsAt.toISOString(),
  };
}

async function findPresidentSummary(groupId: string) {
  const row = await prisma.gatheringRoleAssignment.findFirst({
    where: { groupId, role: 'PRESIDENT', revokedAt: null },
    include: {
      user: { include: { gatheringProfile: true } },
      membership: { select: { manualDisplayName: true } },
    },
  });
  if (!row) return null;
  const displayName =
    row.userId === null
      ? (row.membership?.manualDisplayName ?? null)
      : (row.user?.gatheringProfile?.displayName ?? null);
  return { displayName, title: row.title };
}

function quickActionsFor(permissions: GatheringPermission[]) {
  const actions: string[] = [];
  if (permissions.includes('EVENT_MANAGE')) actions.push('EVENT_CREATE');
  if (permissions.includes('MEDIA_UPLOAD')) actions.push('PHOTO_UPLOAD');
  if (permissions.includes('FINANCE_WRITE')) {
    actions.push('TRANSACTION_ADD', 'SPONSORSHIP_ADD');
  }
  if (permissions.includes('MEMBER_MANAGE')) actions.push('MEMBER_MANAGE');
  return actions;
}