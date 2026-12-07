import type { PositionCategory, PositionOrganization, Prisma } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { localMemberGuard, localPermissionGuard } from './access.js';
import { DEFAULT_POSITIONS_BY_ORGANIZATION } from './position-defaults.js';

type LocalParams = { Params: { localId: string } };
type PositionParams = { Params: { localId: string; positionId: string } };
type YearParams = { Params: { localId: string; year: string } };

const organizationSchema = z.enum(['ACTIVE', 'OB']);
const categorySchema = z.enum(['PRESIDIUM', 'SECRETARIAT', 'OFFICER']);
const positionNameSchema = z.string().trim().min(1).max(40);
const capacitySchema = z.number().int().min(1).max(20);

const listQuerySchema = z.object({
  organization: organizationSchema.optional(),
  includeInactive: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((v) => v === true || v === 'true'),
}).strict();

const createBodySchema = z.object({
  name: positionNameSchema,
  organization: organizationSchema,
  category: categorySchema,
  englishName: z.string().trim().max(80).optional(),
  defaultCapacity: capacitySchema.optional(),
  sortOrder: z.number().int().optional(),
}).strict();

const patchBodySchema = z.object({
  name: positionNameSchema.optional(),
  category: categorySchema.optional(),
  englishName: z.string().trim().max(80).nullable().optional(),
  defaultCapacity: capacitySchema.optional(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
}).strict();

const slotItemSchema = z.object({
  positionId: z.string().min(1),
  capacity: capacitySchema.optional(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
}).strict();

const upsertSlotsBodySchema = z.object({
  slots: z.array(slotItemSchema).min(1),
}).strict();

const ensureDefaultsBodySchema = z
  .object({
    organization: organizationSchema.optional(),
    year: z.number().int().min(1900).max(2200).optional(),
  })
  .strict();

type EnsureDefaultsItem = { positionId: string; name: string; organization: PositionOrganization };

const positionSelect = {
  id: true,
  localId: true,
  name: true,
  groupName: true,
  englishName: true,
  organization: true,
  category: true,
  defaultCapacity: true,
  sortOrder: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PositionMasterSelect;

const masterOrderBy: Prisma.PositionMasterOrderByWithRelationInput[] = [
  { organization: 'asc' },
  { category: 'asc' },
  { sortOrder: 'asc' },
  { name: 'asc' },
];

function positionNotFound() {
  return new AppError(404, 'POSITION_NOT_FOUND', '직책을 찾을 수 없습니다.');
}

function parseYearParam(raw: string): number {
  const year = Number(raw);
  if (!Number.isInteger(year) || year < 1900 || year > 2200) {
    throw new AppError(400, 'POSITION_YEAR_INVALID', '연도는 1900~2200 사이 정수여야 합니다.');
  }
  return year;
}

type PositionMasterDb = Pick<typeof prisma, 'positionMaster' | '$executeRaw'>;

async function lockPositionNameScope(
  tx: PositionMasterDb,
  localId: string,
  organization: PositionOrganization,
) {
  const scopeKey = `${localId}:${organization}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
}

// Serialize all slot writers for a local/year, including defaults and manual updates.
export async function lockPositionYearScope(
  tx: Pick<typeof prisma, '$executeRaw'>,
  localId: string,
  year: number,
) {
  const scopeKey = `local-position-year:${localId}:${year}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
}

async function assertUniqueName(
  db: PositionMasterDb,
  localId: string,
  organization: PositionOrganization,
  name: string,
  excludeId?: string,
) {
  const existing = await db.positionMaster.findFirst({
    where: {
      localId,
      organization,
      name,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'POSITION_DUPLICATE', '같은 조직에 동일한 직책명이 이미 있습니다.');
  }
}

async function listPositionMasters(localId: string, query: z.infer<typeof listQuerySchema>) {
  const items = await prisma.positionMaster.findMany({
    where: {
      localId,
      ...(query.organization ? { organization: query.organization } : {}),
      ...(query.includeInactive ? {} : { isActive: true }),
    },
    orderBy: masterOrderBy,
    select: positionSelect,
  });
  return { items };
}

async function createPositionMaster(localId: string, actorUserId: string, body: z.infer<typeof createBodySchema>) {
  return prisma.$transaction(async (tx) => {
    await lockPositionNameScope(tx, localId, body.organization);
    await assertUniqueName(tx, localId, body.organization, body.name);
    const position = await tx.positionMaster.create({
      data: {
        localId,
        name: body.name,
        organization: body.organization,
        category: body.category,
        englishName: body.englishName ?? null,
        defaultCapacity: body.defaultCapacity ?? 1,
        sortOrder: body.sortOrder ?? 0,
      },
      select: positionSelect,
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_POSITION_CREATED',
        localId,
        actorUserId,
        targetType: 'PositionMaster',
        targetId: position.id,
        metaJson: JSON.stringify({
          positionId: position.id,
          fields: ['name', 'organization', 'category'],
        }),
      },
    });
    return { position };
  });
}

async function patchPositionMaster(
  localId: string,
  positionId: string,
  actorUserId: string,
  body: z.infer<typeof patchBodySchema>,
) {
  const current = await prisma.positionMaster.findFirst({
    where: { id: positionId, localId },
    select: { id: true, name: true, organization: true, category: true },
  });
  if (!current) throw positionNotFound();

  const nextName = body.name ?? current.name;
  const nextOrg = current.organization;

  const changedKeys = (Object.keys(body) as (keyof typeof body)[]).filter((k) => body[k] !== undefined);
  if (!changedKeys.length) {
    const position = await prisma.positionMaster.findUniqueOrThrow({
      where: { id: positionId },
      select: positionSelect,
    });
    return { position };
  }

  return prisma.$transaction(async (tx) => {
    if (body.name !== undefined) {
      await lockPositionNameScope(tx, localId, nextOrg);
      await assertUniqueName(tx, localId, nextOrg, nextName, positionId);
    }
    const position = await tx.positionMaster.update({
      where: { id: positionId },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.englishName !== undefined ? { englishName: body.englishName } : {}),
        ...(body.defaultCapacity !== undefined ? { defaultCapacity: body.defaultCapacity } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
      select: positionSelect,
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_POSITION_UPDATED',
        localId,
        actorUserId,
        targetType: 'PositionMaster',
        targetId: positionId,
        metaJson: JSON.stringify({ positionId, fields: changedKeys }),
      },
    });
    return { position };
  });
}

type Db = Pick<typeof prisma, 'positionYearSlot'>;

async function listYearSlots(localId: string, year: number, db: Db = prisma) {
  const rows = await db.positionYearSlot.findMany({
    where: { localId, year },
    include: {
      position: {
        select: {
          id: true,
          name: true,
          organization: true,
          category: true,
          englishName: true,
          sortOrder: true,
          isActive: true,
        },
      },
    },
  });
  rows.sort((a, b) => {
    const p = a.position;
    const q = b.position;
    if (p.organization !== q.organization) return p.organization < q.organization ? -1 : 1;
    const catOrder = (c: PositionCategory) =>
      ({ PRESIDIUM: 0, SECRETARIAT: 1, OFFICER: 2 } satisfies Record<PositionCategory, number>)[c];
    if (catOrder(p.category) !== catOrder(q.category)) return catOrder(p.category) - catOrder(q.category);
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return p.name.localeCompare(q.name, 'ko');
  });
  return {
    year,
    items: rows.map((slot) => ({
      id: slot.id,
      positionId: slot.positionMasterId,
      capacity: slot.capacity,
      sortOrder: slot.sortOrder,
      isActive: slot.isActive,
      position: slot.position,
    })),
  };
}

async function upsertYearSlots(
  localId: string,
  year: number,
  actorUserId: string,
  body: z.infer<typeof upsertSlotsBodySchema>,
) {
  const ids = body.slots.map((s) => s.positionId);
  const dup = new Set<string>();
  for (const id of ids) {
    if (dup.has(id)) {
      throw new AppError(400, 'POSITION_SLOT_DUPLICATE', '같은 연도에 직책이 중복되었습니다.');
    }
    dup.add(id);
  }

  const masters = await prisma.positionMaster.findMany({
    where: { id: { in: ids } },
    select: { id: true, localId: true, defaultCapacity: true },
  });
  const masterById = new Map(masters.map((m) => [m.id, m]));
  for (const id of ids) {
    const m = masterById.get(id);
    if (!m || m.localId !== localId) throw positionNotFound();
  }

  return prisma.$transaction(async (tx) => {
    await lockPositionYearScope(tx, localId, year);
    const results: Array<{ id: string; positionId: string }> = [];
    for (const slot of body.slots) {
      const master = masterById.get(slot.positionId)!;
      const row = await tx.positionYearSlot.upsert({
        where: {
          localId_year_positionMasterId: {
            localId,
            year,
            positionMasterId: slot.positionId,
          },
        },
        create: {
          localId,
          year,
          positionMasterId: slot.positionId,
          capacity: slot.capacity ?? master.defaultCapacity,
          sortOrder: slot.sortOrder ?? 0,
          isActive: slot.isActive ?? true,
        },
        update: {
          ...(slot.capacity !== undefined ? { capacity: slot.capacity } : {}),
          ...(slot.sortOrder !== undefined ? { sortOrder: slot.sortOrder } : {}),
          ...(slot.isActive !== undefined ? { isActive: slot.isActive } : {}),
        },
      });
      results.push({ id: row.id, positionId: row.positionMasterId });
    }
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_POSITION_YEAR_SLOTS_UPDATED',
        localId,
        actorUserId,
        targetType: 'PositionYearSlot',
        targetId: `${localId}:${year}`,
        metaJson: JSON.stringify({
          year,
          positionIds: results.map((r) => r.positionId),
        }),
      },
    });
    return listYearSlots(localId, year, tx);
  });
}

type DefaultsTx = Pick<typeof prisma, 'positionMaster' | 'positionYearSlot' | 'auditLog' | '$executeRaw'>;

async function ensurePositionDefaults(
  localId: string,
  actorUserId: string,
  body: z.infer<typeof ensureDefaultsBodySchema>,
) {
  const organizations: PositionOrganization[] = body.organization ? [body.organization] : ['ACTIVE', 'OB'];
  const year = body.year ?? null;

  return prisma.$transaction(async (tx: DefaultsTx) => {
    // Take the year lock before organization name locks; manual slot writes use the same lock.
    if (year !== null) await lockPositionYearScope(tx, localId, year);
    const created: EnsureDefaultsItem[] = [];
    const skipped: EnsureDefaultsItem[] = [];
    let slotsCreated = 0;

    for (const organization of organizations) {
      await lockPositionNameScope(tx, localId, organization);
      const definitions = DEFAULT_POSITIONS_BY_ORGANIZATION[organization];
      for (const def of definitions) {
        const existing =
          (await tx.positionMaster.findFirst({
            where: { localId, organization, name: def.name },
            select: {
              id: true,
              name: true,
              organization: true,
              isActive: true,
              defaultCapacity: true,
            },
          })) ??
          (await tx.positionMaster.findFirst({
            where: {
              localId,
              organization,
              category: def.category,
              sortOrder: def.sortOrder,
            },
            select: {
              id: true,
              name: true,
              organization: true,
              isActive: true,
              defaultCapacity: true,
            },
          }));

        let masterId: string;
        let masterActive: boolean;
        let slotCapacity: number;

        if (existing) {
          skipped.push({
            positionId: existing.id,
            name: existing.name,
            organization: existing.organization,
          });
          masterId = existing.id;
          masterActive = existing.isActive;
          slotCapacity = existing.defaultCapacity;
        } else {
          const position = await tx.positionMaster.create({
            data: {
              localId,
              name: def.name,
              organization: def.organization,
              category: def.category,
              defaultCapacity: def.defaultCapacity,
              sortOrder: def.sortOrder,
            },
            select: {
              id: true,
              name: true,
              organization: true,
              isActive: true,
              defaultCapacity: true,
            },
          });
          created.push({
            positionId: position.id,
            name: position.name,
            organization: position.organization,
          });
          masterId = position.id;
          masterActive = position.isActive;
          slotCapacity = position.defaultCapacity;
        }

        if (year !== null && masterActive) {
          const slotExists = await tx.positionYearSlot.findFirst({
            where: { localId, year, positionMasterId: masterId },
            select: { id: true },
          });
          if (!slotExists) {
            await tx.positionYearSlot.create({
              data: {
                localId,
                year,
                positionMasterId: masterId,
                capacity: slotCapacity,
                sortOrder: def.sortOrder,
                isActive: true,
              },
            });
            slotsCreated += 1;
          }
        }
      }
    }

    await tx.auditLog.create({
      data: {
        action: 'LOCAL_POSITION_DEFAULTS_ENSURED',
        localId,
        actorUserId,
        targetType: 'PositionMaster',
        targetId: localId,
        metaJson: JSON.stringify({
          organizations,
          year,
          createdCount: created.length,
          slotsCreatedCount: slotsCreated,
        }),
      },
    });

    return { created, skipped, slotsCreated, year };
  });
}

export const localPositionRoutes: FastifyPluginAsync = async (app) => {
  const member = { preHandler: [app.authenticateGathering, localMemberGuard] };
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('positions.manage')] };
  const base = '/api/local/:localId/positions';

  app.get<YearParams>(`${base}/years/:year`, member, async (request) => {
    const localId = request.localAccess!.localId;
    const year = parseYearParam(request.params.year);
    return listYearSlots(localId, year);
  });

  app.put<YearParams>(`${base}/years/:year/slots`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const year = parseYearParam(request.params.year);
    return upsertYearSlots(localId, year, userId, upsertSlotsBodySchema.parse(request.body));
  });

  app.get<LocalParams>(base, member, async (request) => {
    const localId = request.localAccess!.localId;
    return listPositionMasters(localId, listQuerySchema.parse(request.query));
  });

  app.post<LocalParams>(base, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return createPositionMaster(localId, userId, createBodySchema.parse(request.body));
  });

  app.post<LocalParams>(`${base}/defaults`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return ensurePositionDefaults(localId, userId, ensureDefaultsBodySchema.parse(request.body));
  });

  app.patch<PositionParams>(`${base}/:positionId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return patchPositionMaster(localId, request.params.positionId, userId, patchBodySchema.parse(request.body));
  });
};