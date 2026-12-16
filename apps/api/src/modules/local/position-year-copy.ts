import type { Prisma } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { localPermissionGuard } from './access.js';
import { lockPositionYearScope } from './positions.js';

type LocalParams = { Params: { localId: string } };
type CopyParams = LocalParams & { Params: { toYear: string; fromYear: string } };

const HISTORY_ACTIONS = [
  'LOCAL_POSITION_ASSIGNED',
  'LOCAL_POSITION_ASSIGNMENT_UPDATED',
  'LOCAL_POSITION_ASSIGNMENT_REMOVED',
  'LOCAL_POSITION_YEAR_COPIED',
] as const;

const copyBodySchema = z
  .object({
    includeAssignments: z.boolean().optional(),
  })
  .strict();

const historyQuerySchema = z
  .object({
    year: z.coerce.number().int().min(1900).max(2200).optional(),
    memberProfileId: z.string().min(1).optional(),
    positionId: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    cursor: z.string().min(1).optional(),
  })
  .strict();

// When metaJson filters are applied in memory, we only scan a bounded multiple of `limit` rows per request.
const HISTORY_SCAN_MULTIPLIER = 5;

function parseYearParam(raw: string, sameYearForbidden = false, otherYear?: number): number {
  const year = Number(raw);
  if (!Number.isInteger(year) || year < 1900 || year > 2200) {
    throw new AppError(400, 'POSITION_YEAR_INVALID', '연도는 1900~2200 사이 정수여야 합니다.');
  }
  if (sameYearForbidden && otherYear !== undefined && year === otherYear) {
    throw new AppError(400, 'POSITION_YEAR_INVALID', '복사 원본 연도와 대상 연도는 달라야 합니다.');
  }
  return year;
}

type CopyTx = Pick<
  typeof prisma,
  | '$executeRaw'
  | 'positionYearSlot'
  | 'positionMaster'
  | 'memberPositionHistory'
  | 'memberProfile'
  | 'auditLog'
>;

type ParsedMeta = {
  year?: number;
  fromYear?: number;
  toYear?: number;
  positionId?: string;
  memberProfileId?: string;
  assignmentId?: string;
  source?: string;
  previousMemberProfileId?: string;
};

function parseHistoryMeta(metaJson: string | null): ParsedMeta | null {
  if (!metaJson) return null;
  try {
    return JSON.parse(metaJson) as ParsedMeta;
  } catch {
    return null;
  }
}

function metaMatchesFilters(
  meta: ParsedMeta | null,
  filters: {
    year?: number;
    memberProfileId?: string;
    positionId?: string;
  },
): boolean {
  if (!meta) return false;
  if (filters.year !== undefined) {
    const years = [meta.year, meta.fromYear, meta.toYear].filter((y): y is number => y !== undefined);
    if (!years.includes(filters.year)) return false;
  }
  if (filters.memberProfileId !== undefined) {
    // A replacement event concerns both the new and the previous member.
    if (
      meta.memberProfileId !== filters.memberProfileId &&
      meta.previousMemberProfileId !== filters.memberProfileId
    ) {
      return false;
    }
  }
  if (filters.positionId !== undefined && meta.positionId !== filters.positionId) return false;
  return true;
}

function historyEntryFromRow(row: {
  id: string;
  action: string;
  createdAt: Date;
  actorUserId: string | null;
  metaJson: string | null;
}) {
  const meta = parseHistoryMeta(row.metaJson);
  return {
    id: row.id,
    action: row.action,
    createdAt: row.createdAt,
    actorUserId: row.actorUserId,
    year: meta?.year ?? null,
    positionId: meta?.positionId ?? null,
    memberProfileId: meta?.memberProfileId ?? null,
    previousMemberProfileId: meta?.previousMemberProfileId ?? null,
    assignmentId: meta?.assignmentId ?? null,
    source: meta?.source ?? null,
    fromYear: meta?.fromYear ?? null,
    toYear: meta?.toYear ?? null,
  };
}

function cursorWhere(
  cursorRow: { createdAt: Date; id: string },
): Prisma.AuditLogWhereInput {
  return {
    OR: [
      { createdAt: { lt: cursorRow.createdAt } },
      { createdAt: cursorRow.createdAt, id: { lt: cursorRow.id } },
    ],
  };
}

async function listPositionHistory(
  localId: string,
  query: z.infer<typeof historyQuerySchema>,
) {
  const limit = query.limit ?? 50;
  const filters = {
    year: query.year,
    memberProfileId: query.memberProfileId,
    positionId: query.positionId,
  };
  const hasMetaFilter =
    filters.year !== undefined ||
    filters.memberProfileId !== undefined ||
    filters.positionId !== undefined;

  let cursorRow: { createdAt: Date; id: string } | null = null;
  if (query.cursor) {
    const found = await prisma.auditLog.findFirst({
      where: { id: query.cursor, localId, action: { in: [...HISTORY_ACTIONS] } },
      select: { id: true, createdAt: true },
    });
    if (!found) {
      throw new AppError(400, 'VALIDATION_ERROR', '유효하지 않은 cursor 입니다.');
    }
    cursorRow = found;
  }

  const items: ReturnType<typeof historyEntryFromRow>[] = [];
  let lastScanned: { createdAt: Date; id: string } | null = cursorRow;
  const maxScans = hasMetaFilter ? 20 : 1;
  let scans = 0;
  let exhausted = false;

  while (items.length < limit + 1 && scans < maxScans) {
    scans += 1;
    const batchSize = hasMetaFilter ? limit * HISTORY_SCAN_MULTIPLIER : limit + 1;
    const rows = await prisma.auditLog.findMany({
      where: {
        localId,
        action: { in: [...HISTORY_ACTIONS] },
        ...(lastScanned ? cursorWhere(lastScanned) : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: batchSize,
      select: {
        id: true,
        action: true,
        createdAt: true,
        actorUserId: true,
        metaJson: true,
        localId: true,
      },
    });

    if (!rows.length) {
      exhausted = true;
      break;
    }

    for (const row of rows) {
      if (row.localId !== localId) continue;
      const meta = parseHistoryMeta(row.metaJson);
      if (hasMetaFilter && !metaMatchesFilters(meta, filters)) continue;
      items.push(historyEntryFromRow(row));
      if (items.length >= limit + 1) break;
    }

    const tail = rows[rows.length - 1]!;
    lastScanned = { createdAt: tail.createdAt, id: tail.id };
    if (rows.length < batchSize) {
      exhausted = true;
      break;
    }
    if (!hasMetaFilter) break;
  }

  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, limit) : items;
  // The scan cap stopped us before enough matches were found and older rows may remain:
  // continue from the last scanned row instead of reporting a (wrongly) complete result.
  const capped = !hasMore && !exhausted && hasMetaFilter && scans >= maxScans;
  const nextCursor = hasMore && page.length > 0
    ? page[page.length - 1]!.id
    : capped && lastScanned && lastScanned !== cursorRow
      ? lastScanned.id
      : null;

  return {
    items: page,
    nextCursor,
    // Meta filters are applied after the DB filter on (localId, action); a capped scan returns a cursor to continue.
    scanLimited: capped,
  };
}

async function copyPositionYear(
  localId: string,
  fromYear: number,
  toYear: number,
  actorUserId: string,
  body: z.infer<typeof copyBodySchema>,
) {
  const includeAssignments = body.includeAssignments ?? false;

  return prisma.$transaction(async (tx: CopyTx) => {
    const [firstYear, secondYear] = fromYear < toYear ? [fromYear, toYear] : [toYear, fromYear];
    await lockPositionYearScope(tx, localId, firstYear);
    await lockPositionYearScope(tx, localId, secondYear);

    const sourceSlots = await tx.positionYearSlot.findMany({
      where: {
        localId,
        year: fromYear,
        isActive: true,
        position: { localId, isActive: true },
      },
      select: {
        positionMasterId: true,
        capacity: true,
        sortOrder: true,
      },
    });

    if (!sourceSlots.length) {
      throw new AppError(409, 'POSITION_COPY_SOURCE_EMPTY', '복사할 활성 직책 슬롯이 없습니다.');
    }

    const existingToSlots = await tx.positionYearSlot.findMany({
      where: { localId, year: toYear },
      select: { positionMasterId: true, capacity: true, isActive: true },
    });
    // Slots that already exist for toYear are never overwritten; inactive ones also cannot take assignments.
    const existingToPositionIds = new Set(existingToSlots.map((s) => s.positionMasterId));
    const toSlotByPosition = new Map(
      existingToSlots.filter((s) => s.isActive).map((s) => [s.positionMasterId, s]),
    );

    let slotsCreated = 0;
    let slotsSkipped = 0;

    for (const source of sourceSlots) {
      if (existingToPositionIds.has(source.positionMasterId)) {
        slotsSkipped += 1;
        continue;
      }
      const created = await tx.positionYearSlot.create({
        data: {
          localId,
          year: toYear,
          positionMasterId: source.positionMasterId,
          capacity: source.capacity,
          sortOrder: source.sortOrder,
          isActive: true,
        },
        select: { positionMasterId: true, capacity: true, isActive: true },
      });
      toSlotByPosition.set(created.positionMasterId, created);
      slotsCreated += 1;
    }

    let assignmentsCreated = 0;
    let skippedMemberInactive = 0;
    let skippedDuplicate = 0;
    let skippedCapacityFull = 0;

    if (includeAssignments) {
      const sourceAssignments = await tx.memberPositionHistory.findMany({
        where: {
          localId,
          year: fromYear,
          positionMasterId: { in: sourceSlots.map((s) => s.positionMasterId) },
        },
        select: {
          memberProfileId: true,
          positionMasterId: true,
          note: true,
          sortOrder: true,
          member: { select: { status: true, deletedAt: true } },
        },
        orderBy: [{ positionMasterId: 'asc' }, { sortOrder: 'asc' }, { memberProfileId: 'asc' }],
      });

      const assignmentCountByPosition = new Map<string, number>();
      const existingToAssignments = await tx.memberPositionHistory.findMany({
        where: { localId, year: toYear },
        select: { memberProfileId: true, positionMasterId: true },
      });
      const duplicateKey = new Set(
        existingToAssignments.map((a) => `${a.positionMasterId}:${a.memberProfileId}`),
      );
      for (const row of existingToAssignments) {
        const pid = row.positionMasterId!;
        assignmentCountByPosition.set(pid, (assignmentCountByPosition.get(pid) ?? 0) + 1);
      }

      for (const src of sourceAssignments) {
        const positionId = src.positionMasterId!;
        if (!toSlotByPosition.has(positionId)) {
          continue;
        }
        if (src.member.deletedAt !== null || src.member.status !== 'ACTIVE') {
          skippedMemberInactive += 1;
          continue;
        }
        const dupKey = `${positionId}:${src.memberProfileId}`;
        if (duplicateKey.has(dupKey)) {
          skippedDuplicate += 1;
          continue;
        }
        const slot = toSlotByPosition.get(positionId)!;
        const currentCount = assignmentCountByPosition.get(positionId) ?? 0;
        if (currentCount >= slot.capacity) {
          skippedCapacityFull += 1;
          continue;
        }

        const row = await tx.memberPositionHistory.create({
          data: {
            localId,
            memberProfileId: src.memberProfileId,
            positionMasterId: positionId,
            year: toYear,
            note: src.note,
            sortOrder: src.sortOrder,
          },
          select: { id: true },
        });

        duplicateKey.add(dupKey);
        assignmentCountByPosition.set(positionId, currentCount + 1);
        assignmentsCreated += 1;

        await tx.auditLog.create({
          data: {
            action: 'LOCAL_POSITION_ASSIGNED',
            localId,
            actorUserId,
            targetType: 'MemberPositionHistory',
            targetId: row.id,
            metaJson: JSON.stringify({
              assignmentId: row.id,
              positionId,
              memberProfileId: src.memberProfileId,
              year: toYear,
              source: 'copy',
              fromYear,
            }),
          },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_POSITION_YEAR_COPIED',
        localId,
        actorUserId,
        targetType: 'PositionYearSlot',
        targetId: `${localId}:${fromYear}:${toYear}`,
        metaJson: JSON.stringify({
          fromYear,
          toYear,
          includeAssignments,
          slotsCreated,
          slotsSkipped,
          assignmentsCreated,
          skippedMemberInactive,
          skippedDuplicate,
          skippedCapacityFull,
        }),
      },
    });

    return {
      fromYear,
      toYear,
      slotsCreated,
      slotsSkipped,
      assignmentsCreated,
      skippedMemberInactive,
      skippedDuplicate,
      skippedCapacityFull,
    };
  });
}

export const localPositionYearCopyRoutes: FastifyPluginAsync = async (app) => {
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('positions.manage')] };
  const base = '/api/local/:localId/positions';

  app.post<CopyParams>(`${base}/years/:toYear/copy-from/:fromYear`, manage, async (request, reply) => {
    const { localId, userId } = request.localAccess!;
    const fromYear = parseYearParam(request.params.fromYear);
    const toYear = parseYearParam(request.params.toYear, true, fromYear);
    const result = await copyPositionYear(
      localId,
      fromYear,
      toYear,
      userId,
      copyBodySchema.parse(request.body ?? {}),
    );
    return reply.code(201).send(result);
  });

  app.get<LocalParams>(`${base}/history`, manage, async (request) => {
    const localId = request.localAccess!.localId;
    return listPositionHistory(localId, historyQuerySchema.parse(request.query));
  });
};