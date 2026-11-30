import type {
  GatheringSponsorship,
  GatheringSponsorshipKind,
  Prisma,
} from '@prisma/client';
import { parseWon } from '@member/gathering-domain';
import { AppError } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { assertPermission, requireGroupMember } from '../access.js';
import { writeGatheringAudit } from '../audit.js';
import { GatheringAuditAction } from '../constants.js';
import { assertGatheringWritable } from '../entitlement.js';
import { lockGroup } from '../locks.js';
import { currentObjectStorage } from '../storage/r2.js';
import { lockGroupOpenYear, lockOpenYearById, lockOpenYearForInstant } from './years.js';

export type SponsorshipInput = {
  kind: GatheringSponsorshipKind;
  title: string;
  description?: string | null;
  valueWon?: number | null;
  quantity?: string | null;
  note?: string | null;
  occurredAt: string;
  eventId?: string | null;
  providerMembershipId?: string | null;
  providerName?: string | null;
};

export type SponsorshipListQuery = {
  eventId?: string;
  membershipId?: string;
  kind?: GatheringSponsorshipKind;
};

export async function listYearSponsorships(
  userId: string,
  groupId: string,
  year: number,
  query: SponsorshipListQuery,
) {
  await requireGroupMember(userId, groupId, 'read');
  const financeYear = await requireFinanceYear(groupId, year);
  if (query.eventId) await requireEvent(groupId, query.eventId);
  if (query.membershipId) await requireMembership(groupId, query.membershipId);
  const rows = await prisma.gatheringSponsorship.findMany({
    where: {
      groupId,
      financeYearId: financeYear.id,
      deletedAt: null,
      ...(query.eventId ? { eventId: query.eventId } : {}),
      ...(query.membershipId ? { providerMembershipId: query.membershipId } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
    },
    orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }],
  });
  return {
    items: rows.map(presentSponsorship),
    summary: summarizeSponsorshipRows(rows),
  };
}

export async function listMemberSponsorships(
  userId: string,
  groupId: string,
  membershipId: string,
  year?: number,
) {
  await requireGroupMember(userId, groupId, 'read');
  await requireMembership(groupId, membershipId);
  const financeYear = year != null
    ? await requireFinanceYear(groupId, year)
    : await requireOpenFinanceYear(groupId);
  const rows = await prisma.gatheringSponsorship.findMany({
    where: {
      groupId,
      financeYearId: financeYear.id,
      providerMembershipId: membershipId,
      deletedAt: null,
    },
    orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }],
  });
  return { items: rows.map(presentSponsorship), year: financeYear.year };
}

export async function createSponsorship(
  userId: string,
  groupId: string,
  year: number,
  input: SponsorshipInput,
) {
  const access = await requireGroupMember(userId, groupId);
  assertPermission(access, 'FINANCE_WRITE');
  const parsed = await parseSponsorshipInput(groupId, input);
  const created = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await assertGatheringWritable(tx, groupId);
    const financeYear = await lockGroupOpenYear(tx, groupId, year);
    assertYearContains(financeYear, parsed.occurredAt);
    if (parsed.eventId) await requireEventInTx(tx, groupId, parsed.eventId);
    const provider = await resolveProvider(tx, groupId, parsed);
    const row = await tx.gatheringSponsorship.create({
      data: {
        groupId,
        financeYearId: financeYear.id,
        eventId: parsed.eventId,
        kind: parsed.kind,
        title: parsed.title,
        description: parsed.description,
        valueWon: parsed.valueWon,
        quantity: parsed.quantity,
        note: parsed.note,
        occurredAt: parsed.occurredAt,
        providerMembershipId: provider.membershipId,
        providerUserId: provider.userId,
        providerName: provider.name,
        createdByUserId: userId,
      },
    });
    await writeGatheringAudit(tx, {
      groupId,
      actorUserId: access.userId,
      action: GatheringAuditAction.SPONSORSHIP_CREATED,
      targetType: 'GatheringSponsorship',
      targetId: row.id,
    });
    return row;
  });
  return presentSponsorship(created);
}

export async function updateSponsorship(
  userId: string,
  groupId: string,
  sponsorshipId: string,
  input: SponsorshipInput,
) {
  const access = await requireGroupMember(userId, groupId);
  assertPermission(access, 'FINANCE_WRITE');
  const parsed = await parseSponsorshipInput(groupId, input);
  const updated = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await assertGatheringWritable(tx, groupId);
    const current = await requireMutableSponsorship(tx, groupId, sponsorshipId);
    await lockOpenYearById(tx, groupId, current.financeYearId);
    const financeYear = await tx.gatheringFinanceYear.findUniqueOrThrow({ where: { id: current.financeYearId } });
    assertYearContains(financeYear, parsed.occurredAt);
    if (parsed.occurredAt.getTime() !== current.occurredAt.getTime()) {
      const targetYear = await lockOpenYearForInstant(tx, groupId, parsed.occurredAt);
      if (targetYear.id !== current.financeYearId) {
        throw new AppError(400, 'FINANCE_YEAR_MISMATCH', '기록 날짜가 해당 회계연도에 속하지 않습니다.');
      }
    }
    if (parsed.eventId) await requireEventInTx(tx, groupId, parsed.eventId);
    const provider = await resolveProvider(tx, groupId, parsed);
    const row = await tx.gatheringSponsorship.update({
      where: { id: current.id },
      data: {
        eventId: parsed.eventId,
        kind: parsed.kind,
        title: parsed.title,
        description: parsed.description,
        valueWon: parsed.valueWon,
        quantity: parsed.quantity,
        note: parsed.note,
        occurredAt: parsed.occurredAt,
        providerMembershipId: provider.membershipId,
        providerUserId: provider.userId,
        providerName: provider.name,
        updatedByUserId: userId,
      },
    });
    await writeGatheringAudit(tx, {
      groupId,
      actorUserId: access.userId,
      action: GatheringAuditAction.SPONSORSHIP_UPDATED,
      targetType: 'GatheringSponsorship',
      targetId: row.id,
    });
    return row;
  });
  return presentSponsorship(updated);
}

export async function deleteSponsorship(userId: string, groupId: string, sponsorshipId: string) {
  const access = await requireGroupMember(userId, groupId);
  assertPermission(access, 'FINANCE_WRITE');
  const storageKeys = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await assertGatheringWritable(tx, groupId);
    const current = await requireMutableSponsorship(tx, groupId, sponsorshipId);
    await lockOpenYearById(tx, groupId, current.financeYearId);
    const attachments = await tx.gatheringSponsorshipAttachment.findMany({
      where: {
        sponsorshipId: current.id,
        groupId,
        deletedAt: null,
        status: { in: ['PENDING', 'READY'] },
      },
    });
    const removedAt = new Date();
    for (const attachment of attachments) {
      await tx.gatheringSponsorshipAttachment.update({
        where: { id: attachment.id },
        data: { status: 'DELETED', deletedAt: removedAt },
      });
      await writeGatheringAudit(tx, {
        groupId,
        actorUserId: access.userId,
        action: GatheringAuditAction.SPONSORSHIP_ATTACHMENT_REMOVED,
        targetType: 'GatheringSponsorshipAttachment',
        targetId: attachment.id,
      });
    }
    await tx.gatheringSponsorship.update({
      where: { id: current.id },
      data: { deletedAt: removedAt, deletedByUserId: userId },
    });
    await writeGatheringAudit(tx, {
      groupId,
      actorUserId: access.userId,
      action: GatheringAuditAction.SPONSORSHIP_DELETED,
      targetType: 'GatheringSponsorship',
      targetId: current.id,
    });
    return attachments.map((row) => row.storageKey);
  });
  const storage = currentObjectStorage();
  for (const key of storageKeys) {
    await storage.remove(key);
  }
  return { ok: true as const };
}

export function summarizeSponsorshipRows(
  rows: Array<Pick<GatheringSponsorship, 'valueWon'>>,
) {
  const count = rows.length;
  const valued = rows.filter((row) => row.valueWon != null);
  return {
    count,
    valuedCount: valued.length,
    valueWon: valued.reduce((sum, row) => sum + (row.valueWon ?? 0), 0),
  };
}

export function presentSponsorship(row: GatheringSponsorship) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    description: row.description,
    valueWon: row.valueWon,
    quantity: row.quantity,
    note: row.note,
    occurredAt: row.occurredAt.toISOString(),
    eventId: row.eventId,
    providerMembershipId: row.providerMembershipId,
    providerUserId: row.providerUserId,
    providerName: row.providerName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function parseSponsorshipInput(groupId: string, input: SponsorshipInput) {
  const title = input.title.trim();
  if (!title) throw new AppError(400, 'INVALID_INPUT', '항목명을 입력하세요.');
  const occurredAt = new Date(input.occurredAt);
  if (Number.isNaN(occurredAt.getTime())) {
    throw new AppError(400, 'INVALID_DATE', '날짜가 올바르지 않습니다.');
  }
  let valueWon: number | null = null;
  if (input.valueWon != null) {
    const parsed = parseWon(input.valueWon);
    if (!parsed.ok) throw new AppError(400, 'INVALID_AMOUNT', parsed.message);
    valueWon = parsed.value;
  }
  const quantity = input.quantity?.trim() ? input.quantity.trim() : null;
  if (quantity && quantity.length > 40) {
    throw new AppError(400, 'INVALID_INPUT', '수량은 40자 이하여야 합니다.');
  }
  const description = input.description?.trim() ? input.description.trim() : null;
  const note = input.note?.trim() ? input.note.trim() : null;
  const eventId = input.eventId ?? null;
  if (eventId) await requireEvent(groupId, eventId);
  return {
    kind: input.kind,
    title,
    description,
    valueWon,
    quantity,
    note,
    occurredAt,
    eventId,
    providerMembershipId: input.providerMembershipId ?? null,
    providerName: input.providerName?.trim() ?? null,
  };
}

async function resolveProvider(
  tx: Prisma.TransactionClient,
  groupId: string,
  parsed: Awaited<ReturnType<typeof parseSponsorshipInput>>,
) {
  if (parsed.providerMembershipId) {
    const membership = await requireMembershipInTx(tx, groupId, parsed.providerMembershipId);
    const displayName =
      membership.manualDisplayName ??
      membership.user?.gatheringProfile?.displayName ??
      '회원';
    return {
      membershipId: membership.id,
      userId: membership.userId,
      name: displayName,
    };
  }
  const name = parsed.providerName?.trim();
  if (!name) throw new AppError(400, 'PROVIDER_REQUIRED', '제공자 정보가 필요합니다.');
  return { membershipId: null, userId: null, name };
}

function assertYearContains(
  year: { startsAt: Date; endsAt: Date },
  instant: Date,
) {
  if (instant < year.startsAt || instant > year.endsAt) {
    throw new AppError(400, 'FINANCE_YEAR_MISMATCH', '기록 날짜가 회계연도 범위를 벗어났습니다.');
  }
}

async function requireFinanceYear(groupId: string, year: number) {
  const row = await prisma.gatheringFinanceYear.findUnique({
    where: { groupId_year: { groupId, year } },
  });
  if (!row) throw new AppError(404, 'FINANCE_YEAR_NOT_FOUND', '회계연도를 찾을 수 없습니다.');
  return row;
}

async function requireOpenFinanceYear(groupId: string) {
  const row = await prisma.gatheringFinanceYear.findFirst({
    where: { groupId, status: 'OPEN' },
    orderBy: { year: 'desc' },
  });
  if (!row) throw new AppError(404, 'FINANCE_YEAR_NOT_FOUND', '열린 회계연도가 없습니다.');
  return row;
}

async function requireEvent(groupId: string, eventId: string) {
  const event = await prisma.gatheringEvent.findFirst({
    where: { id: eventId, groupId, deletedAt: null },
    select: { id: true },
  });
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', '행사를 찾을 수 없습니다.');
  return event;
}

async function requireEventInTx(tx: Prisma.TransactionClient, groupId: string, eventId: string) {
  const event = await tx.gatheringEvent.findFirst({
    where: { id: eventId, groupId, deletedAt: null },
    select: { id: true },
  });
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', '행사를 찾을 수 없습니다.');
  return event;
}

async function requireMembership(groupId: string, membershipId: string) {
  const membership = await prisma.gatheringMembership.findFirst({
    where: { id: membershipId, groupId, status: 'ACTIVE' },
    select: { id: true },
  });
  if (!membership) throw new AppError(404, 'MEMBER_NOT_FOUND', '회원을 찾을 수 없습니다.');
  return membership;
}

async function requireMembershipInTx(tx: Prisma.TransactionClient, groupId: string, membershipId: string) {
  const membership = await tx.gatheringMembership.findFirst({
    where: { id: membershipId, groupId, status: 'ACTIVE' },
    include: {
      user: { select: { gatheringProfile: { select: { displayName: true } } } },
    },
  });
  if (!membership) throw new AppError(404, 'MEMBER_NOT_FOUND', '회원을 찾을 수 없습니다.');
  return membership;
}

async function requireMutableSponsorship(
  tx: Prisma.TransactionClient,
  groupId: string,
  sponsorshipId: string,
) {
  const current = await tx.gatheringSponsorship.findFirst({
    where: { id: sponsorshipId, groupId, deletedAt: null },
    include: { financeYear: true },
  });
  if (!current) throw new AppError(404, 'SPONSORSHIP_NOT_FOUND', '찬조·협찬 기록을 찾을 수 없습니다.');
  return current;
}