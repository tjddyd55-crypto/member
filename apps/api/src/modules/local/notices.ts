import type { FastifyPluginAsync } from 'fastify';
import type { NoticeAudience, Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { localMemberGuard, localPermissionGuard, requireLocalPermission, type LocalAccess } from './access.js';

type LocalParams = { Params: { localId: string } };
type NoticeParams = { Params: { localId: string; noticeId: string } };

const audienceSchema = z.enum(['ALL', 'YB', 'OB']);
const statusSchema = z.enum(['DRAFT', 'PUBLISHED']);

const listQuerySchema = z
  .object({
    status: statusSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strip();

const createSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().max(20000).nullable().optional(),
    audience: audienceSchema.default('ALL'),
    pinned: z.boolean().default(false),
  })
  .strict();

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    body: z.string().trim().max(20000).nullable().optional(),
    audience: audienceSchema.optional(),
    pinned: z.boolean().optional(),
  })
  .strict();

const noticeSelect = {
  id: true,
  title: true,
  body: true,
  status: true,
  audience: true,
  pinned: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

function noticeNotFound() {
  return new AppError(404, 'NOTICE_NOT_FOUND', '공지를 찾을 수 없습니다.');
}

async function canManageNotices(access: LocalAccess): Promise<boolean> {
  try {
    await requireLocalPermission(access, 'notices.manage');
    return true;
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 403) return false;
    throw error;
  }
}

async function viewerMemberClass(access: LocalAccess): Promise<'YB' | 'OB' | null> {
  if (!access.memberProfileId) return null;
  const profile = await prisma.memberProfile.findFirst({
    where: { id: access.memberProfileId, localId: access.localId },
    select: { memberClass: true },
  });
  return profile?.memberClass ?? null;
}

function visibleAudiences(memberClass: 'YB' | 'OB' | null): NoticeAudience[] {
  return memberClass ? ['ALL', memberClass] : ['ALL'];
}

async function loadNotice(localId: string, noticeId: string) {
  const row = await prisma.notice.findFirst({
    where: { id: noticeId, localId, deletedAt: null },
    select: noticeSelect,
  });
  if (!row) throw noticeNotFound();
  return row;
}

async function audit(
  tx: Prisma.TransactionClient,
  action: string,
  localId: string,
  actorUserId: string,
  noticeId: string,
  meta: Record<string, unknown> = {},
) {
  await tx.auditLog.create({
    data: {
      action,
      localId,
      actorUserId,
      targetType: 'Notice',
      targetId: noticeId,
      metaJson: JSON.stringify({ id: noticeId, ...meta }),
    },
  });
}

export const localNoticeRoutes: FastifyPluginAsync = async (app) => {
  const member = { preHandler: [app.authenticateGathering, localMemberGuard] };
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('notices.manage')] };
  const base = '/api/local/:localId/notices';

  app.get<LocalParams>(base, member, async (request) => {
    const access = request.localAccess!;
    const query = listQuerySchema.parse(request.query);
    const canManage = await canManageNotices(access);
    const where: Prisma.NoticeWhereInput = { localId: access.localId, deletedAt: null };
    if (canManage) {
      if (query.status) where.status = query.status;
    } else {
      where.status = 'PUBLISHED';
      where.audience = { in: visibleAudiences(await viewerMemberClass(access)) };
    }
    const orderBy: Prisma.NoticeOrderByWithRelationInput[] = [
      { pinned: 'desc' },
      { publishedAt: { sort: 'desc', nulls: 'last' } },
      { createdAt: 'desc' },
    ];
    if (canManage && !query.status) {
      // 초안이 게시 공지 뒤로 밀려 limit 밖으로 사라지지 않도록 초안을 먼저 모두 준다.
      const [drafts, published] = await Promise.all([
        prisma.notice.findMany({
          where: { ...where, status: 'DRAFT' },
          orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
          select: noticeSelect,
        }),
        prisma.notice.findMany({ where: { ...where, status: 'PUBLISHED' }, orderBy, take: query.limit, select: noticeSelect }),
      ]);
      return { items: [...drafts, ...published], canManage };
    }
    const items = await prisma.notice.findMany({ where, orderBy, take: query.limit, select: noticeSelect });
    return { items, canManage };
  });

  app.get<NoticeParams>(base + '/:noticeId', member, async (request) => {
    const access = request.localAccess!;
    const row = await loadNotice(access.localId, request.params.noticeId);
    const canManage = await canManageNotices(access);
    if (!canManage) {
      const visible =
        row.status === 'PUBLISHED' && visibleAudiences(await viewerMemberClass(access)).includes(row.audience);
      if (!visible) throw noticeNotFound();
    }
    return { notice: row, canManage };
  });

  app.post<LocalParams>(base, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = createSchema.parse(request.body);
    const notice = await prisma.$transaction(async (tx) => {
      const created = await tx.notice.create({
        data: {
          localId,
          title: body.title,
          body: body.body ?? null,
          audience: body.audience,
          pinned: body.pinned,
          status: 'DRAFT',
          authorUserId: userId,
        },
        select: noticeSelect,
      });
      await audit(tx, 'LOCAL_NOTICE_CREATED', localId, userId, created.id, { audience: created.audience });
      return created;
    });
    return { notice };
  });

  app.patch<NoticeParams>(base + '/:noticeId', manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = patchSchema.parse(request.body);
    await loadNotice(localId, request.params.noticeId);
    const notice = await prisma.$transaction(async (tx) => {
      const updated = await tx.notice.update({
        where: { id: request.params.noticeId },
        data: {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.body !== undefined ? { body: body.body } : {}),
          ...(body.audience !== undefined ? { audience: body.audience } : {}),
          ...(body.pinned !== undefined ? { pinned: body.pinned } : {}),
        },
        select: noticeSelect,
      });
      await audit(tx, 'LOCAL_NOTICE_UPDATED', localId, userId, updated.id);
      return updated;
    });
    return { notice };
  });

  app.post<NoticeParams>(base + '/:noticeId/publish', manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const row = await loadNotice(localId, request.params.noticeId);
    if (row.status === 'PUBLISHED') return { notice: row };
    const notice = await prisma.$transaction(async (tx) => {
      const updated = await tx.notice.update({
        where: { id: row.id },
        data: { status: 'PUBLISHED', publishedAt: new Date() },
        select: noticeSelect,
      });
      await audit(tx, 'LOCAL_NOTICE_PUBLISHED', localId, userId, updated.id, { audience: updated.audience });
      return updated;
    });
    return { notice };
  });

  app.post<NoticeParams>(base + '/:noticeId/unpublish', manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const row = await loadNotice(localId, request.params.noticeId);
    if (row.status !== 'PUBLISHED') return { notice: row };
    const notice = await prisma.$transaction(async (tx) => {
      const updated = await tx.notice.update({
        where: { id: row.id },
        data: { status: 'DRAFT' },
        select: noticeSelect,
      });
      await audit(tx, 'LOCAL_NOTICE_UNPUBLISHED', localId, userId, updated.id);
      return updated;
    });
    return { notice };
  });

  app.delete<NoticeParams>(base + '/:noticeId', manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const row = await loadNotice(localId, request.params.noticeId);
    await prisma.$transaction(async (tx) => {
      await tx.notice.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
      await audit(tx, 'LOCAL_NOTICE_DELETED', localId, userId, row.id);
    });
    return { ok: true };
  });
};
