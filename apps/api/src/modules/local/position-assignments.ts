import type { PositionCategory, PositionOrganization, Prisma } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { localMemberGuard, localPermissionGuard } from './access.js';
import { findPresidentMasterId, isPresidentPosition } from './president-master.js';

type YearParams = { Params: { localId: string; year: string } };
type AssignmentParams = YearParams & { Params: { assignmentId: string } };

const termNumberSchema = z.number().int().min(1).max(999);

const createBodySchema = z
  .object({
    positionId: z.string().min(1),
    memberProfileId: z.string().min(1),
    note: z.string().trim().max(200).optional(),
    termNumber: termNumberSchema.optional(),
  })
  .strict();

const patchBodySchema = z
  .object({
    memberProfileId: z.string().min(1).optional(),
    note: z.string().trim().max(200).nullable().optional(),
    termNumber: termNumberSchema.nullable().optional(),
  })
  .strict();

function parseYearParam(raw: string): number {
  const year = Number(raw);
  if (!Number.isInteger(year) || year < 1900 || year > 2200) {
    throw new AppError(400, 'POSITION_YEAR_INVALID', '연도는 1900~2200 사이 정수여야 합니다.');
  }
  return year;
}

const assignmentSelect = {
  id: true,
  localId: true,
  memberProfileId: true,
  positionMasterId: true,
  year: true,
  note: true,
  termNumber: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.MemberPositionHistorySelect;

type AssignmentRow = Prisma.MemberPositionHistoryGetPayload<{ select: typeof assignmentSelect }>;

function toAssignmentDto(
  row: AssignmentRow,
  name: string | null,
): {
  assignmentId: string;
  memberProfileId: string;
  name: string | null;
  positionId: string;
  year: number;
  note: string | null;
  termNumber: number | null;
  sortOrder: number;
} {
  return {
    assignmentId: row.id,
    memberProfileId: row.memberProfileId,
    name,
    positionId: row.positionMasterId!,
    year: row.year!,
    note: row.note,
    termNumber: row.termNumber,
    sortOrder: row.sortOrder,
  };
}

type AssignTx = Pick<
  typeof prisma,
  | '$executeRaw'
  | 'positionYearSlot'
  | 'positionMaster'
  | 'memberPositionHistory'
  | 'memberProfile'
  | 'auditLog'
>;

async function lockYearAssignments(tx: AssignTx, localId: string, year: number) {
  // Same key as slot writers in positions.ts so capacity edits and assignments serialize.
  const scopeKey = `local-position-year:${localId}:${year}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
}

async function assertActiveSlot(tx: AssignTx, localId: string, year: number, positionId: string) {
  const slot = await tx.positionYearSlot.findFirst({
    where: {
      localId,
      year,
      positionMasterId: positionId,
      isActive: true,
      position: { localId, isActive: true },
    },
    select: { id: true, capacity: true },
  });
  if (!slot) {
    throw new AppError(409, 'POSITION_SLOT_MISSING', '해당 연도에 활성 직책 슬롯이 없습니다.');
  }
  return slot;
}

async function assertTermNumberAllowed(
  tx: AssignTx,
  localId: string,
  positionId: string,
  termNumber: number | null | undefined,
) {
  if (termNumber === undefined) return;
  const position = await tx.positionMaster.findFirst({
    where: { id: positionId, localId },
    select: { name: true, category: true, sortOrder: true },
  });
  if (!position || !isPresidentPosition(position)) {
    throw new AppError(400, 'POSITION_TERM_NUMBER_NOT_ALLOWED', '대수는 회장 직책 배정에만 설정할 수 있습니다.');
  }
}

async function assertMemberInLocal(tx: AssignTx, localId: string, memberProfileId: string) {
  const profile = await tx.memberProfile.findFirst({
    where: {
      id: memberProfileId,
      localId,
      deletedAt: null,
      status: 'ACTIVE',
    },
    select: { id: true, name: true },
  });
  if (!profile) {
    throw new AppError(404, 'MEMBER_PROFILE_NOT_FOUND', '회원 프로필을 찾을 수 없습니다.');
  }
  return profile;
}

async function assertNoDuplicate(
  tx: AssignTx,
  localId: string,
  year: number,
  positionId: string,
  memberProfileId: string,
  excludeId?: string,
) {
  const existing = await tx.memberPositionHistory.findFirst({
    where: {
      localId,
      year,
      positionMasterId: positionId,
      memberProfileId,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'POSITION_ASSIGNMENT_DUPLICATE', '이미 같은 직책에 배정된 회원입니다.');
  }
}

async function assertCapacity(
  tx: AssignTx,
  localId: string,
  year: number,
  positionId: string,
  capacity: number,
  excludeId?: string,
) {
  const count = await tx.memberPositionHistory.count({
    where: {
      localId,
      year,
      positionMasterId: positionId,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
  });
  if (count >= capacity) {
    throw new AppError(409, 'POSITION_CAPACITY_FULL', '직책 정원이 가득 찼습니다.');
  }
}

async function loadAssignmentOrThrow(
  localId: string,
  year: number,
  assignmentId: string,
  db: AssignTx = prisma,
) {
  const row = await db.memberPositionHistory.findFirst({
    where: {
      id: assignmentId,
      localId,
      year,
      positionMasterId: { not: null },
    },
    select: assignmentSelect,
  });
  if (!row || row.year !== year) {
    throw new AppError(404, 'POSITION_ASSIGNMENT_NOT_FOUND', '직책 배정을 찾을 수 없습니다.');
  }
  return row;
}

function slotSort(
  a: {
    sortOrder: number;
    position: {
      organization: PositionOrganization;
      category: PositionCategory;
      name: string;
    };
  },
  b: typeof a,
) {
  const p = a.position;
  const q = b.position;
  if (p.organization !== q.organization) return p.organization < q.organization ? -1 : 1;
  const catOrder = (c: PositionCategory) =>
    ({ PRESIDIUM: 0, SECRETARIAT: 1, OFFICER: 2 } satisfies Record<PositionCategory, number>)[c];
  if (catOrder(p.category) !== catOrder(q.category)) return catOrder(p.category) - catOrder(q.category);
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return p.name.localeCompare(q.name, 'ko');
}

async function listYearAssignments(localId: string, year: number) {
  const slots = await prisma.positionYearSlot.findMany({
    where: { localId, year, isActive: true, position: { isActive: true } },
    select: {
      capacity: true,
      sortOrder: true,
      isActive: true,
      position: {
        select: {
          id: true,
          name: true,
          organization: true,
          category: true,
        },
      },
    },
  });
  slots.sort(slotSort);

  if (!slots.length) return { year, items: [] as const };

  const positionIds = slots.map((s) => s.position.id);
  const histories = await prisma.memberPositionHistory.findMany({
    where: {
      localId,
      year,
      positionMasterId: { in: positionIds },
    },
    select: {
      id: true,
      memberProfileId: true,
      positionMasterId: true,
      termNumber: true,
      member: {
        select: { id: true, name: true, status: true, deletedAt: true },
      },
    },
  });

  const byPosition = new Map<string, typeof histories>();
  for (const h of histories) {
    const pid = h.positionMasterId!;
    const list = byPosition.get(pid) ?? [];
    list.push(h);
    byPosition.set(pid, list);
  }

  const items = slots.map((slot) => {
    const rows = byPosition.get(slot.position.id) ?? [];
    const assignees = rows
      .filter((r) => r.member.status === 'ACTIVE' && r.member.deletedAt === null)
      .map((r) => ({
        assignmentId: r.id,
        memberProfileId: r.memberProfileId,
        name: r.member.name,
        termNumber: r.termNumber ?? null,
      }));
    const vacant = Math.max(0, slot.capacity - rows.length);
    return {
      slot: {
        positionId: slot.position.id,
        name: slot.position.name,
        organization: slot.position.organization,
        category: slot.position.category,
        capacity: slot.capacity,
        sortOrder: slot.sortOrder,
        isActive: slot.isActive,
      },
      assignees,
      vacant,
    };
  });

  return { year, items };
}

async function createAssignment(
  localId: string,
  year: number,
  actorUserId: string,
  body: z.infer<typeof createBodySchema>,
) {
  return prisma.$transaction(async (tx) => {
    await lockYearAssignments(tx, localId, year);
    const slot = await assertActiveSlot(tx, localId, year, body.positionId);
    const member = await assertMemberInLocal(tx, localId, body.memberProfileId);
    await assertNoDuplicate(tx, localId, year, body.positionId, body.memberProfileId);
    await assertCapacity(tx, localId, year, body.positionId, slot.capacity);
    if (body.termNumber !== undefined) {
      await assertTermNumberAllowed(tx, localId, body.positionId, body.termNumber);
    }

    const row = await tx.memberPositionHistory.create({
      data: {
        localId,
        memberProfileId: body.memberProfileId,
        positionMasterId: body.positionId,
        year,
        note: body.note ?? null,
        ...(body.termNumber !== undefined ? { termNumber: body.termNumber } : {}),
      },
      select: assignmentSelect,
    });

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_POSITION_ASSIGNED',
        localId,
        actorUserId,
        targetType: 'MemberPositionHistory',
        targetId: row.id,
        metaJson: JSON.stringify({
          assignmentId: row.id,
          positionId: body.positionId,
          memberProfileId: body.memberProfileId,
          year,
          ...(body.termNumber !== undefined ? { termNumber: body.termNumber } : {}),
        }),
      },
    });

    return { assignment: toAssignmentDto(row, member.name) };
  });
}

async function patchAssignment(
  localId: string,
  year: number,
  assignmentId: string,
  actorUserId: string,
  body: z.infer<typeof patchBodySchema>,
) {
  return prisma.$transaction(async (tx) => {
    await lockYearAssignments(tx, localId, year);
    // Reload after taking the year lock so duplicate/capacity checks use fresh state.
    const current = await loadAssignmentOrThrow(localId, year, assignmentId, tx);
    const nextMemberId = body.memberProfileId ?? current.memberProfileId;
    const positionId = current.positionMasterId!;
    const memberChanging =
      body.memberProfileId !== undefined && body.memberProfileId !== current.memberProfileId;

    if (body.termNumber !== undefined) {
      await assertTermNumberAllowed(tx, localId, positionId, body.termNumber);
    }

    let termNumberUpdate: number | null | undefined;
    if (body.termNumber !== undefined) {
      termNumberUpdate = body.termNumber;
    } else if (memberChanging) {
      const position = await tx.positionMaster.findFirst({
        where: { id: positionId, localId },
        select: { name: true, category: true, sortOrder: true },
      });
      if (position && isPresidentPosition(position)) {
        termNumberUpdate = null;
      }
    }

    const changed =
      memberChanging ||
      (body.note !== undefined && body.note !== current.note) ||
      (termNumberUpdate !== undefined && termNumberUpdate !== current.termNumber);
    if (!changed) {
      const nameRow = await tx.memberProfile.findUnique({
        where: { id: current.memberProfileId },
        select: { name: true },
      });
      return { assignment: toAssignmentDto(current, nameRow?.name ?? null) };
    }

    await assertActiveSlot(tx, localId, year, positionId);

    let memberName: string | null = null;
    if (memberChanging) {
      const member = await assertMemberInLocal(tx, localId, body.memberProfileId!);
      memberName = member.name;
      await assertNoDuplicate(tx, localId, year, positionId, body.memberProfileId!, assignmentId);
    } else {
      const member = await assertMemberInLocal(tx, localId, nextMemberId);
      memberName = member.name;
    }

    const row = await tx.memberPositionHistory.update({
      where: { id: assignmentId },
      data: {
        ...(body.memberProfileId !== undefined ? { memberProfileId: body.memberProfileId } : {}),
        ...(body.note !== undefined ? { note: body.note } : {}),
        ...(termNumberUpdate !== undefined ? { termNumber: termNumberUpdate } : {}),
      },
      select: assignmentSelect,
    });

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_POSITION_ASSIGNMENT_UPDATED',
        localId,
        actorUserId,
        targetType: 'MemberPositionHistory',
        targetId: row.id,
        metaJson: JSON.stringify({
          assignmentId: row.id,
          positionId,
          memberProfileId: row.memberProfileId,
          year,
          ...(memberChanging ? { previousMemberProfileId: current.memberProfileId } : {}),
          ...(termNumberUpdate !== undefined && termNumberUpdate !== current.termNumber
            ? { termNumber: termNumberUpdate }
            : {}),
        }),
      },
    });

    return { assignment: toAssignmentDto(row, memberName) };
  });
}

async function removeAssignment(
  localId: string,
  year: number,
  assignmentId: string,
  actorUserId: string,
) {
  return prisma.$transaction(async (tx) => {
    await lockYearAssignments(tx, localId, year);
    const current = await loadAssignmentOrThrow(localId, year, assignmentId, tx);
    await tx.memberPositionHistory.delete({ where: { id: assignmentId } });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_POSITION_ASSIGNMENT_REMOVED',
        localId,
        actorUserId,
        targetType: 'MemberPositionHistory',
        targetId: assignmentId,
        metaJson: JSON.stringify({
          assignmentId,
          positionId: current.positionMasterId,
          memberProfileId: current.memberProfileId,
          year,
        }),
      },
    });
    return { removed: true as const };
  });
}

async function findPreviousPresidentMasterId(localId: string): Promise<string | null> {
  const byName = await prisma.positionMaster.findFirst({
    where: { localId, organization: 'ACTIVE', name: '직전회장', isActive: true },
    select: { id: true },
  });
  if (byName) return byName.id;

  // Renamed default: same organization/category/sortOrder as the default definition (see position-defaults.ts).
  const byDefaultShape = await prisma.positionMaster.findFirst({
    where: {
      localId,
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      sortOrder: 20,
      isActive: true,
    },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  return byDefaultShape?.id ?? null;
}

async function previousPresidentSuggestion(localId: string, year: number) {
  const previousYear = year - 1;
  const presidentId = await findPresidentMasterId(localId, 'ACTIVE');
  const previousPresidentId = await findPreviousPresidentMasterId(localId);

  let candidates: Array<{ memberProfileId: string; name: string }> = [];
  if (presidentId) {
    const rows = await prisma.memberPositionHistory.findMany({
      where: {
        localId,
        year: previousYear,
        positionMasterId: presidentId,
      },
      select: {
        memberProfileId: true,
        member: { select: { name: true, status: true, deletedAt: true } },
      },
    });
    candidates = rows
      .filter((r) => r.member.status === 'ACTIVE' && r.member.deletedAt === null)
      .map((r) => ({ memberProfileId: r.memberProfileId, name: r.member.name }));
  }

  let alreadyAssigned = false;
  if (previousPresidentId) {
    const count = await prisma.memberPositionHistory.count({
      where: { localId, year, positionMasterId: previousPresidentId },
    });
    alreadyAssigned = count > 0;
  }

  return {
    year,
    previousYear,
    candidates,
    alreadyAssigned,
  };
}

export const localPositionAssignmentRoutes: FastifyPluginAsync = async (app) => {
  const member = { preHandler: [app.authenticateGathering, localMemberGuard] };
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('positions.manage')] };
  const base = '/api/local/:localId/positions';

  app.get<YearParams>(`${base}/years/:year/assignments`, member, async (request) => {
    const localId = request.localAccess!.localId;
    const year = parseYearParam(request.params.year);
    return listYearAssignments(localId, year);
  });

  app.post<YearParams>(`${base}/years/:year/assignments`, manage, async (request, reply) => {
    const { localId, userId } = request.localAccess!;
    const year = parseYearParam(request.params.year);
    const result = await createAssignment(localId, year, userId, createBodySchema.parse(request.body));
    return reply.code(201).send(result);
  });

  app.patch<AssignmentParams>(`${base}/years/:year/assignments/:assignmentId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const year = parseYearParam(request.params.year);
    return patchAssignment(localId, year, request.params.assignmentId, userId, patchBodySchema.parse(request.body));
  });

  app.delete<AssignmentParams>(`${base}/years/:year/assignments/:assignmentId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const year = parseYearParam(request.params.year);
    return removeAssignment(localId, year, request.params.assignmentId, userId);
  });

  app.get<YearParams>(`${base}/years/:year/previous-president-suggestion`, manage, async (request) => {
    const localId = request.localAccess!.localId;
    const year = parseYearParam(request.params.year);
    return previousPresidentSuggestion(localId, year);
  });
};