import type { DocumentArticleNodeKind, DocumentVersionStatus, Prisma } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { hasLocalPermission, localMemberGuard, localPermissionGuard, type LocalAccess } from './access.js';

type LocalParams = { Params: { localId: string } };
type DocumentParams = { Params: { localId: string; documentId: string } };
type VersionParams = { Params: { localId: string; documentId: string; versionId: string } };
type ArticleParams = VersionParams & { Params: { localId: string; documentId: string; versionId: string; articleId: string } };
type EffectiveDateParams = VersionParams & { Params: { localId: string; documentId: string; versionId: string; dateId: string } };

const organizationSchema = z.enum(['ACTIVE', 'OB']);
const kindSchema = z.enum([
  'BYLAW',
  'ELECTION',
  'ACCOUNTING',
  'COMMENDATION',
  'TRAVEL',
  'CONDOLENCE',
  'SCHOLARSHIP',
  'BUILDING_FUND',
  'OTHER',
]);
const versionStatusSchema = z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED']);
const nodeKindSchema = z.enum(['CHAPTER', 'ARTICLE', 'PARAGRAPH', 'ITEM', 'SUPPLEMENT']);

const listQuerySchema = z
  .object({
    organization: organizationSchema.optional(),
    kind: kindSchema.optional(),
  })
  .strict();

const createDocumentSchema = z
  .object({
    organization: organizationSchema,
    kind: kindSchema,
    title: z.string().trim().min(1).max(200),
  })
  .strict();

const patchDocumentSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

const createVersionSchema = z
  .object({
    version: z.string().trim().min(1).max(40),
  })
  .strict();

const patchVersionSchema = z
  .object({
    version: z.string().trim().min(1).max(40).optional(),
    status: versionStatusSchema.optional(),
  })
  .strict();

const createArticleSchema = z
  .object({
    parentId: z.string().min(1).nullable().optional(),
    nodeKind: nodeKindSchema,
    sortOrder: z.number().int().optional(),
    chapter: z.string().trim().max(40).nullable().optional(),
    articleNo: z.string().trim().max(20).nullable().optional(),
    title: z.string().trim().max(200).nullable().optional(),
    body: z.string().trim().max(10000).nullable().optional(),
    pageNo: z.number().int().min(0).nullable().optional(),
  })
  .strict();

const patchArticleSchema = createArticleSchema.partial();

const createEffectiveDateSchema = z
  .object({
    effectiveOn: z.coerce.date(),
    isTransitional: z.boolean().optional(),
    note: z.string().trim().max(200).optional(),
    sortOrder: z.number().int().optional(),
  })
  .strict();

function documentNotFound() {
  return new AppError(404, 'DOCUMENT_NOT_FOUND', '문서를 찾을 수 없습니다.');
}

function versionNotFound() {
  return new AppError(404, 'DOCUMENT_VERSION_NOT_FOUND', '문서 버전을 찾을 수 없습니다.');
}

function articleNotFound() {
  return new AppError(404, 'DOCUMENT_ARTICLE_NOT_FOUND', '조항을 찾을 수 없습니다.');
}

function effectiveDateNotFound() {
  return new AppError(404, 'DOCUMENT_EFFECTIVE_DATE_NOT_FOUND', '시행일을 찾을 수 없습니다.');
}

function hierarchyError() {
  return new AppError(400, 'DOCUMENT_ARTICLE_HIERARCHY', '조항 계층이 올바르지 않습니다.');
}

async function canManageDocuments(access: LocalAccess, now = new Date()) {
  return hasLocalPermission(access, 'documents.manage', now);
}

async function loadActiveDocument(localId: string, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, localId, deletedAt: null },
    select: {
      id: true,
      localId: true,
      title: true,
      organization: true,
      kind: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!document) {
    throw documentNotFound();
  }
  return document;
}

async function loadVersionInDocument(localId: string, documentId: string, versionId: string) {
  const row = await prisma.documentVersion.findFirst({
    where: { id: versionId, localId, documentId, document: { deletedAt: null } },
    select: {
      id: true,
      localId: true,
      documentId: true,
      version: true,
      fileId: true,
      isCurrent: true,
      status: true,
      createdAt: true,
    },
  });
  if (!row) {
    throw versionNotFound();
  }
  return row;
}

async function assertVersionReadable(access: LocalAccess, documentId: string, versionId: string) {
  const version = await loadVersionInDocument(access.localId, documentId, versionId);
  if (await canManageDocuments(access)) {
    return version;
  }
  if (version.status !== 'PUBLISHED' || !version.isCurrent) {
    throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬에 접근할 수 없습니다.');
  }
  return version;
}

function allowedChildKinds(parentKind: DocumentArticleNodeKind | null): DocumentArticleNodeKind[] {
  if (parentKind === null) {
    return ['CHAPTER', 'SUPPLEMENT'];
  }
  switch (parentKind) {
    case 'CHAPTER':
      return ['ARTICLE'];
    case 'ARTICLE':
      return ['PARAGRAPH'];
    case 'PARAGRAPH':
      return ['ITEM'];
    default:
      return [];
  }
}

function assertHierarchy(parentKind: DocumentArticleNodeKind | null, childKind: DocumentArticleNodeKind) {
  if (!allowedChildKinds(parentKind).includes(childKind)) {
    throw hierarchyError();
  }
}

async function resolveParentKind(
  localId: string,
  documentId: string,
  versionId: string,
  parentId: string | null | undefined,
): Promise<DocumentArticleNodeKind | null> {
  if (parentId === undefined || parentId === null) {
    return null;
  }
  const parent = await prisma.documentArticle.findFirst({
    where: { id: parentId, localId, documentId, versionId },
    select: { nodeKind: true },
  });
  if (!parent) {
    throw articleNotFound();
  }
  return parent.nodeKind;
}

type ArticleRow = {
  id: string;
  parentId: string | null;
  nodeKind: DocumentArticleNodeKind;
  sortOrder: number;
  chapter: string | null;
  articleNo: string | null;
  title: string | null;
  body: string | null;
  pageNo: number | null;
  createdAt: Date;
  updatedAt: Date;
  children?: ArticleTreeNode[];
};

type ArticleTreeNode = ArticleRow;

function buildArticleTree(rows: ArticleRow[]): ArticleTreeNode[] {
  const byId = new Map<string, ArticleTreeNode>();
  const roots: ArticleTreeNode[] = [];
  for (const row of rows) {
    byId.set(row.id, { ...row, children: [] });
  }
  for (const node of byId.values()) {
    if (node.parentId && byId.has(node.parentId)) {
      byId.get(node.parentId)!.children!.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortNodes = (nodes: ArticleTreeNode[]) => {
    nodes.sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    for (const n of nodes) {
      if (n.children?.length) {
        sortNodes(n.children);
      }
    }
  };
  sortNodes(roots);
  return roots;
}

const documentSummarySelect = {
  id: true,
  title: true,
  organization: true,
  kind: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DocumentSelect;

const versionSummarySelect = {
  id: true,
  version: true,
  status: true,
  isCurrent: true,
  createdAt: true,
} satisfies Prisma.DocumentVersionSelect;

async function listDocuments(access: LocalAccess, query: z.infer<typeof listQuerySchema>) {
  const manage = await canManageDocuments(access);
  const where: Prisma.DocumentWhereInput = {
    localId: access.localId,
    deletedAt: null,
    ...(query.organization ? { organization: query.organization } : {}),
    ...(query.kind ? { kind: query.kind } : {}),
  };
  if (!manage) {
    where.versions = {
      some: { isCurrent: true, status: 'PUBLISHED' },
    };
  }
  const items = await prisma.document.findMany({
    where,
    orderBy: [{ organization: 'asc' }, { kind: 'asc' }, { title: 'asc' }],
    select: {
      ...documentSummarySelect,
      versions: {
        where: manage ? { isCurrent: true } : { isCurrent: true, status: 'PUBLISHED' },
        take: 1,
        select: versionSummarySelect,
      },
    },
  });
  return {
    items: items.map((doc) => ({
      ...doc,
      currentVersion: doc.versions[0] ?? null,
      versions: undefined,
    })),
  };
}

async function getDocument(access: LocalAccess, documentId: string) {
  const document = await loadActiveDocument(access.localId, documentId);
  const manage = await canManageDocuments(access);
  const versions = await prisma.documentVersion.findMany({
    where: {
      localId: access.localId,
      documentId,
      ...(manage ? {} : { status: 'PUBLISHED', isCurrent: true }),
    },
    orderBy: { createdAt: 'desc' },
    select: versionSummarySelect,
  });
  if (!manage && versions.length === 0) {
    throw documentNotFound();
  }
  return { document, versions };
}

async function createDocument(
  localId: string,
  actorUserId: string,
  body: z.infer<typeof createDocumentSchema>,
) {
  const existing = await prisma.document.findFirst({
    where: {
      localId,
      organization: body.organization,
      kind: body.kind,
      deletedAt: null,
    },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(409, 'DOCUMENT_EXISTS', '같은 조직·종류의 문서가 이미 있습니다.');
  }
  return prisma.$transaction(async (tx) => {
    const document = await tx.document.create({
      data: {
        localId,
        title: body.title,
        organization: body.organization,
        kind: body.kind,
      },
      select: documentSummarySelect,
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_CREATED',
        localId,
        actorUserId,
        targetType: 'Document',
        targetId: document.id,
        metaJson: JSON.stringify({
          id: document.id,
          kind: document.kind,
          organization: document.organization,
        }),
      },
    });
    return { document };
  });
}

async function patchDocument(
  localId: string,
  documentId: string,
  actorUserId: string,
  body: z.infer<typeof patchDocumentSchema>,
) {
  if (!body.title) {
    return { document: await loadActiveDocument(localId, documentId) };
  }
  return prisma.$transaction(async (tx) => {
    await loadActiveDocument(localId, documentId);
    const document = await tx.document.update({
      where: { id: documentId },
      data: { title: body.title },
      select: documentSummarySelect,
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_UPDATED',
        localId,
        actorUserId,
        targetType: 'Document',
        targetId: document.id,
        metaJson: JSON.stringify({
          id: document.id,
          kind: document.kind,
          organization: document.organization,
        }),
      },
    });
    return { document };
  });
}

async function softDeleteDocument(localId: string, documentId: string, actorUserId: string) {
  return prisma.$transaction(async (tx) => {
    const document = await loadActiveDocument(localId, documentId);
    await tx.document.update({
      where: { id: documentId },
      data: { deletedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_DELETED',
        localId,
        actorUserId,
        targetType: 'Document',
        targetId: document.id,
        metaJson: JSON.stringify({
          id: document.id,
          kind: document.kind,
          organization: document.organization,
        }),
      },
    });
    return { ok: true };
  });
}

async function listVersions(access: LocalAccess, documentId: string) {
  await loadActiveDocument(access.localId, documentId);
  const manage = await canManageDocuments(access);
  const items = await prisma.documentVersion.findMany({
    where: {
      localId: access.localId,
      documentId,
      ...(manage ? {} : { status: 'PUBLISHED', isCurrent: true }),
    },
    orderBy: { createdAt: 'desc' },
    select: versionSummarySelect,
  });
  return { items };
}

async function createVersion(
  localId: string,
  documentId: string,
  actorUserId: string,
  body: z.infer<typeof createVersionSchema>,
) {
  return prisma.$transaction(async (tx) => {
    await loadActiveDocument(localId, documentId);
    const row = await tx.documentVersion.create({
      data: {
        localId,
        documentId,
        version: body.version,
      },
      select: versionSummarySelect,
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_VERSION_CREATED',
        localId,
        actorUserId,
        targetType: 'DocumentVersion',
        targetId: row.id,
        metaJson: JSON.stringify({ documentId, versionId: row.id }),
      },
    });
    return { version: row };
  });
}

async function patchVersion(
  localId: string,
  documentId: string,
  versionId: string,
  actorUserId: string,
  body: z.infer<typeof patchVersionSchema>,
) {
  return prisma.$transaction(async (tx) => {
    await loadVersionInDocument(localId, documentId, versionId);
    const row = await tx.documentVersion.update({
      where: { id: versionId },
      data: {
        ...(body.version !== undefined ? { version: body.version } : {}),
        ...(body.status !== undefined ? { status: body.status as DocumentVersionStatus } : {}),
      },
      select: versionSummarySelect,
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_VERSION_UPDATED',
        localId,
        actorUserId,
        targetType: 'DocumentVersion',
        targetId: row.id,
        metaJson: JSON.stringify({ documentId, versionId: row.id, status: row.status }),
      },
    });
    return { version: row };
  });
}

async function setCurrentVersion(
  localId: string,
  documentId: string,
  versionId: string,
  actorUserId: string,
) {
  return prisma.$transaction(async (tx) => {
    await loadVersionInDocument(localId, documentId, versionId);
    await tx.documentVersion.updateMany({
      where: { localId, documentId, isCurrent: true, NOT: { id: versionId } },
      data: { isCurrent: false },
    });
    const row = await tx.documentVersion.update({
      where: { id: versionId },
      data: { isCurrent: true },
      select: versionSummarySelect,
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_VERSION_CURRENT_SET',
        localId,
        actorUserId,
        targetType: 'DocumentVersion',
        targetId: row.id,
        metaJson: JSON.stringify({ documentId, versionId: row.id }),
      },
    });
    return { version: row };
  });
}

async function publishVersion(
  localId: string,
  documentId: string,
  versionId: string,
  actorUserId: string,
) {
  return prisma.$transaction(async (tx) => {
    await loadVersionInDocument(localId, documentId, versionId);
    const row = await tx.documentVersion.update({
      where: { id: versionId },
      data: { status: 'PUBLISHED' },
      select: versionSummarySelect,
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_VERSION_PUBLISHED',
        localId,
        actorUserId,
        targetType: 'DocumentVersion',
        targetId: row.id,
        metaJson: JSON.stringify({ documentId, versionId: row.id }),
      },
    });
    return { version: row };
  });
}

async function listArticleTree(access: LocalAccess, documentId: string, versionId: string) {
  await assertVersionReadable(access, documentId, versionId);
  const rows = await prisma.documentArticle.findMany({
    where: { localId: access.localId, documentId, versionId },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      parentId: true,
      nodeKind: true,
      sortOrder: true,
      chapter: true,
      articleNo: true,
      title: true,
      body: true,
      pageNo: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  return { tree: buildArticleTree(rows) };
}

async function createArticle(
  localId: string,
  documentId: string,
  versionId: string,
  actorUserId: string,
  body: z.infer<typeof createArticleSchema>,
) {
  return prisma.$transaction(async (tx) => {
    await loadVersionInDocument(localId, documentId, versionId);
    const parentKind = await resolveParentKind(localId, documentId, versionId, body.parentId ?? null);
    assertHierarchy(parentKind, body.nodeKind);
    const article = await tx.documentArticle.create({
      data: {
        localId,
        documentId,
        versionId,
        parentId: body.parentId ?? null,
        nodeKind: body.nodeKind,
        sortOrder: body.sortOrder ?? 0,
        chapter: body.chapter ?? null,
        articleNo: body.articleNo ?? null,
        title: body.title ?? null,
        body: body.body ?? null,
        pageNo: body.pageNo ?? null,
      },
      select: {
        id: true,
        parentId: true,
        nodeKind: true,
        sortOrder: true,
        chapter: true,
        articleNo: true,
        title: true,
        body: true,
        pageNo: true,
      },
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_ARTICLE_CREATED',
        localId,
        actorUserId,
        targetType: 'DocumentArticle',
        targetId: article.id,
        metaJson: JSON.stringify({
          documentId,
          versionId,
          nodeKind: article.nodeKind,
          articleNo: article.articleNo,
        }),
      },
    });
    return { article };
  });
}

async function patchArticle(
  localId: string,
  documentId: string,
  versionId: string,
  articleId: string,
  actorUserId: string,
  body: z.infer<typeof patchArticleSchema>,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.documentArticle.findFirst({
      where: { id: articleId, localId, documentId, versionId },
      select: { id: true, parentId: true, nodeKind: true },
    });
    if (!existing) {
      throw articleNotFound();
    }
    if (body.parentId !== undefined || body.nodeKind !== undefined) {
      const nextParentId = body.parentId !== undefined ? body.parentId : existing.parentId;
      const nextKind = body.nodeKind ?? existing.nodeKind;
      const parentKind = await resolveParentKind(localId, documentId, versionId, nextParentId);
      assertHierarchy(parentKind, nextKind);
      if (articleId === nextParentId) {
        throw hierarchyError();
      }
      if (nextParentId) {
        let cursor: string | null = nextParentId;
        while (cursor) {
          if (cursor === articleId) {
            throw hierarchyError();
          }
          const ancestor: { parentId: string | null } | null = await tx.documentArticle.findFirst({
            where: { id: cursor, localId, documentId, versionId },
            select: { parentId: true },
          });
          if (!ancestor) {
            break;
          }
          cursor = ancestor.parentId;
        }
      }
      const children = await tx.documentArticle.findMany({
        where: { parentId: articleId, localId, documentId, versionId },
        select: { nodeKind: true },
      });
      for (const child of children) {
        assertHierarchy(nextKind, child.nodeKind);
      }
    }
    const article = await tx.documentArticle.update({
      where: { id: articleId },
      data: {
        ...(body.parentId !== undefined ? { parentId: body.parentId } : {}),
        ...(body.nodeKind !== undefined ? { nodeKind: body.nodeKind } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        ...(body.chapter !== undefined ? { chapter: body.chapter } : {}),
        ...(body.articleNo !== undefined ? { articleNo: body.articleNo } : {}),
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.body !== undefined ? { body: body.body } : {}),
        ...(body.pageNo !== undefined ? { pageNo: body.pageNo } : {}),
      },
      select: {
        id: true,
        parentId: true,
        nodeKind: true,
        sortOrder: true,
        chapter: true,
        articleNo: true,
        title: true,
        body: true,
        pageNo: true,
      },
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_ARTICLE_UPDATED',
        localId,
        actorUserId,
        targetType: 'DocumentArticle',
        targetId: article.id,
        metaJson: JSON.stringify({
          documentId,
          versionId,
          nodeKind: article.nodeKind,
          articleNo: article.articleNo,
        }),
      },
    });
    return { article };
  });
}

async function deleteArticle(
  localId: string,
  documentId: string,
  versionId: string,
  articleId: string,
  actorUserId: string,
) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.documentArticle.findFirst({
      where: { id: articleId, localId, documentId, versionId },
      select: { id: true, nodeKind: true, articleNo: true },
    });
    if (!existing) {
      throw articleNotFound();
    }
    const childCount = await tx.documentArticle.count({ where: { parentId: articleId } });
    if (childCount > 0) {
      throw hierarchyError();
    }
    await tx.documentArticle.delete({ where: { id: articleId } });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_ARTICLE_DELETED',
        localId,
        actorUserId,
        targetType: 'DocumentArticle',
        targetId: articleId,
        metaJson: JSON.stringify({
          documentId,
          versionId,
          nodeKind: existing.nodeKind,
          articleNo: existing.articleNo,
        }),
      },
    });
    return { ok: true };
  });
}

async function listEffectiveDates(access: LocalAccess, documentId: string, versionId: string) {
  await assertVersionReadable(access, documentId, versionId);
  const items = await prisma.documentEffectiveDate.findMany({
    where: { localId: access.localId, versionId },
    orderBy: [{ sortOrder: 'asc' }, { effectiveOn: 'asc' }],
    select: {
      id: true,
      effectiveOn: true,
      isTransitional: true,
      note: true,
      sortOrder: true,
      createdAt: true,
    },
  });
  return { items };
}

async function createEffectiveDate(
  localId: string,
  documentId: string,
  versionId: string,
  actorUserId: string,
  body: z.infer<typeof createEffectiveDateSchema>,
) {
  return prisma.$transaction(async (tx) => {
    await loadVersionInDocument(localId, documentId, versionId);
    const row = await tx.documentEffectiveDate.create({
      data: {
        localId,
        versionId,
        effectiveOn: body.effectiveOn,
        isTransitional: body.isTransitional ?? false,
        note: body.note ?? null,
        sortOrder: body.sortOrder ?? 0,
      },
      select: {
        id: true,
        effectiveOn: true,
        isTransitional: true,
        note: true,
        sortOrder: true,
        createdAt: true,
      },
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_EFFECTIVE_DATE_CREATED',
        localId,
        actorUserId,
        targetType: 'DocumentEffectiveDate',
        targetId: row.id,
        metaJson: JSON.stringify({ documentId, versionId, effectiveDateId: row.id }),
      },
    });
    return { effectiveDate: row };
  });
}

async function deleteEffectiveDate(
  localId: string,
  documentId: string,
  versionId: string,
  dateId: string,
  actorUserId: string,
) {
  return prisma.$transaction(async (tx) => {
    await loadVersionInDocument(localId, documentId, versionId);
    const existing = await tx.documentEffectiveDate.findFirst({
      where: { id: dateId, localId, versionId },
      select: { id: true },
    });
    if (!existing) {
      throw effectiveDateNotFound();
    }
    await tx.documentEffectiveDate.delete({ where: { id: dateId } });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_DOCUMENT_EFFECTIVE_DATE_DELETED',
        localId,
        actorUserId,
        targetType: 'DocumentEffectiveDate',
        targetId: dateId,
        metaJson: JSON.stringify({ documentId, versionId, effectiveDateId: dateId }),
      },
    });
    return { ok: true };
  });
}

export const localDocumentRoutes: FastifyPluginAsync = async (app) => {
  const member = { preHandler: [app.authenticateGathering, localMemberGuard] };
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('documents.manage')] };
  const base = '/api/local/:localId/documents';

  app.get<LocalParams>(base, member, async (request) => {
    const access = request.localAccess!;
    return listDocuments(access, listQuerySchema.parse(request.query));
  });

  app.post<LocalParams>(base, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return createDocument(localId, userId, createDocumentSchema.parse(request.body));
  });

  app.get<DocumentParams>(`${base}/:documentId`, member, async (request) => {
    const access = request.localAccess!;
    return getDocument(access, request.params.documentId);
  });

  app.patch<DocumentParams>(`${base}/:documentId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return patchDocument(localId, request.params.documentId, userId, patchDocumentSchema.parse(request.body));
  });

  app.delete<DocumentParams>(`${base}/:documentId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return softDeleteDocument(localId, request.params.documentId, userId);
  });

  app.get<DocumentParams>(`${base}/:documentId/versions`, member, async (request) => {
    const access = request.localAccess!;
    return listVersions(access, request.params.documentId);
  });

  app.post<DocumentParams>(`${base}/:documentId/versions`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return createVersion(localId, request.params.documentId, userId, createVersionSchema.parse(request.body));
  });

  app.patch<VersionParams>(`${base}/:documentId/versions/:versionId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return patchVersion(
      localId,
      request.params.documentId,
      request.params.versionId,
      userId,
      patchVersionSchema.parse(request.body),
    );
  });

  app.post<VersionParams>(`${base}/:documentId/versions/:versionId/current`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return setCurrentVersion(localId, request.params.documentId, request.params.versionId, userId);
  });

  app.post<VersionParams>(`${base}/:documentId/versions/:versionId/publish`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return publishVersion(localId, request.params.documentId, request.params.versionId, userId);
  });

  app.get<VersionParams>(`${base}/:documentId/versions/:versionId/articles`, member, async (request) => {
    const access = request.localAccess!;
    return listArticleTree(access, request.params.documentId, request.params.versionId);
  });

  app.post<VersionParams>(`${base}/:documentId/versions/:versionId/articles`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return createArticle(
      localId,
      request.params.documentId,
      request.params.versionId,
      userId,
      createArticleSchema.parse(request.body),
    );
  });

  app.patch<ArticleParams>(`${base}/:documentId/versions/:versionId/articles/:articleId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return patchArticle(
      localId,
      request.params.documentId,
      request.params.versionId,
      request.params.articleId,
      userId,
      patchArticleSchema.parse(request.body),
    );
  });

  app.delete<ArticleParams>(`${base}/:documentId/versions/:versionId/articles/:articleId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return deleteArticle(
      localId,
      request.params.documentId,
      request.params.versionId,
      request.params.articleId,
      userId,
    );
  });

  app.get<VersionParams>(`${base}/:documentId/versions/:versionId/effective-dates`, member, async (request) => {
    const access = request.localAccess!;
    return listEffectiveDates(access, request.params.documentId, request.params.versionId);
  });

  app.post<VersionParams>(`${base}/:documentId/versions/:versionId/effective-dates`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    return createEffectiveDate(
      localId,
      request.params.documentId,
      request.params.versionId,
      userId,
      createEffectiveDateSchema.parse(request.body),
    );
  });

  app.delete<EffectiveDateParams>(
    `${base}/:documentId/versions/:versionId/effective-dates/:dateId`,
    manage,
    async (request) => {
      const { localId, userId } = request.localAccess!;
      return deleteEffectiveDate(
        localId,
        request.params.documentId,
        request.params.versionId,
        request.params.dateId,
        userId,
      );
    },
  );
};