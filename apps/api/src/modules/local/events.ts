import type { FastifyPluginAsync } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { listMyEvents } from '../gathering/events/service.js';
import { localMemberGuard, localPermissionGuard, requireLocalPermission, type LocalAccess } from './access.js';

type LocalParams = { Params: { localId: string } };
type EventParams = { Params: { localId: string; eventId: string } };

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_MS = 400 * DAY_MS;

const rangeSchema = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }).strip();

const eventFields = {
  title: z.string().trim().min(1).max(200),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable().optional(),
  place: z.string().trim().max(200).nullable().optional(),
  description: z.string().trim().max(5000).nullable().optional(),
};

function checkOrder(startsAt: Date | undefined, endsAt: Date | null | undefined) {
  if (startsAt && endsAt && endsAt.getTime() < startsAt.getTime()) {
    throw new AppError(400, 'EVENT_TIME_ORDER', '종료 시각은 시작 시각보다 빠를 수 없습니다.');
  }
}

const createSchema = z
  .object(eventFields)
  .strict()
  .superRefine((v, ctx) => {
    if (v.endsAt && v.endsAt.getTime() < v.startsAt.getTime()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: '종료 시각은 시작 시각보다 빠를 수 없습니다.' });
    }
  });
const patchSchema = z.object(eventFields).partial().strict();

const eventSelect = {
  id: true,
  title: true,
  startsAt: true,
  endsAt: true,
  place: true,
  description: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

function eventNotFound() {
  return new AppError(404, 'EVENT_NOT_FOUND', '일정을 찾을 수 없습니다.');
}

async function canManageEvents(access: LocalAccess): Promise<boolean> {
  try {
    await requireLocalPermission(access, 'notices.manage');
    return true;
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 403) return false;
    throw error;
  }
}

function resolveRange(query: { from?: Date; to?: Date }) {
  const from = query.from ?? new Date(Date.now() - 30 * DAY_MS);
  const to = query.to ?? new Date(from.getTime() + 120 * DAY_MS);
  if (from.getTime() >= to.getTime() || to.getTime() - from.getTime() > MAX_RANGE_MS) {
    throw new AppError(400, 'INVALID_RANGE', '일정 범위가 올바르지 않습니다.');
  }
  return { from, to };
}

async function loadEvent(localId: string, eventId: string) {
  const row = await prisma.event.findFirst({ where: { id: eventId, localId, deletedAt: null }, select: eventSelect });
  if (!row) throw eventNotFound();
  return row;
}

async function audit(
  tx: Prisma.TransactionClient,
  action: string,
  localId: string,
  actorUserId: string,
  eventId: string,
) {
  await tx.auditLog.create({
    data: {
      action,
      localId,
      actorUserId,
      targetType: 'Event',
      targetId: eventId,
      metaJson: JSON.stringify({ id: eventId }),
    },
  });
}

export const localEventRoutes: FastifyPluginAsync = async (app) => {
  const member = { preHandler: [app.authenticateGathering, localMemberGuard] };
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('notices.manage')] };
  const base = '/api/local/:localId/events';

  app.get<LocalParams>(base, member, async (request) => {
    const access = request.localAccess!;
    const { from, to } = resolveRange(rangeSchema.parse(request.query));
    const canManage = await canManageEvents(access);
    const items = await prisma.event.findMany({
      where: {
        localId: access.localId,
        deletedAt: null,
        startsAt: { gte: from, lt: to },
        ...(canManage ? {} : { status: { not: 'CANCELLED' } }),
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: 500,
      select: eventSelect,
    });
    return { items, canManage, from, to };
  });

  app.get<LocalParams>('/api/local/:localId/schedule', member, async (request) => {
    const access = request.localAccess!;
    const { from, to } = resolveRange(rangeSchema.parse(request.query));
    const [localEvents, gatheringEvents] = await Promise.all([
      prisma.event.findMany({
        where: { localId: access.localId, deletedAt: null, status: { not: 'CANCELLED' }, startsAt: { gte: from, lt: to } },
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        take: 500,
        select: eventSelect,
      }),
      listMyEvents(access.userId, from, to),
    ]);
    const items = [
      ...localEvents.map((e) => ({
        source: 'LOCAL' as const,
        id: e.id,
        title: e.title,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        place: e.place,
        description: e.description,
        status: e.status,
        groupId: null as string | null,
        groupName: null as string | null,
      })),
      ...gatheringEvents.map((e) => ({
        source: 'GATHERING' as const,
        id: e.id,
        title: e.title,
        startsAt: e.startsAt,
        endsAt: e.endsAt ?? null,
        place: e.place ?? null,
        description: null as string | null,
        status: e.status,
        groupId: e.groupId,
        groupName: e.groupName ?? null,
      })),
    ].sort((a, b) => new Date(a.startsAt ?? 0).getTime() - new Date(b.startsAt ?? 0).getTime() || a.id.localeCompare(b.id));
    return { items, from, to };
  });

  app.get<EventParams>(base + '/:eventId', member, async (request) => {
    const access = request.localAccess!;
    const row = await loadEvent(access.localId, request.params.eventId);
    const canManage = await canManageEvents(access);
    if (!canManage && row.status === 'CANCELLED') throw eventNotFound();
    return { event: row, canManage };
  });

  app.post<LocalParams>(base, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = createSchema.parse(request.body);
    const event = await prisma.$transaction(async (tx) => {
      const created = await tx.event.create({
        data: {
          localId,
          title: body.title,
          startsAt: body.startsAt,
          endsAt: body.endsAt ?? null,
          place: body.place ?? null,
          description: body.description ?? null,
        },
        select: eventSelect,
      });
      await audit(tx, 'LOCAL_EVENT_CREATED', localId, userId, created.id);
      return created;
    });
    return { event };
  });

  app.patch<EventParams>(base + '/:eventId', manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = patchSchema.parse(request.body);
    const row = await loadEvent(localId, request.params.eventId);
    checkOrder(body.startsAt ?? row.startsAt ?? undefined, body.endsAt === undefined ? row.endsAt : body.endsAt);
    const event = await prisma.$transaction(async (tx) => {
      const updated = await tx.event.update({
        where: { id: row.id },
        data: {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.startsAt !== undefined ? { startsAt: body.startsAt } : {}),
          ...(body.endsAt !== undefined ? { endsAt: body.endsAt } : {}),
          ...(body.place !== undefined ? { place: body.place } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
        },
        select: eventSelect,
      });
      await audit(tx, 'LOCAL_EVENT_UPDATED', localId, userId, updated.id);
      return updated;
    });
    return { event };
  });

  app.delete<EventParams>(base + '/:eventId', manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const row = await loadEvent(localId, request.params.eventId);
    await prisma.$transaction(async (tx) => {
      await tx.event.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
      await audit(tx, 'LOCAL_EVENT_DELETED', localId, userId, row.id);
    });
    return { ok: true };
  });
};
