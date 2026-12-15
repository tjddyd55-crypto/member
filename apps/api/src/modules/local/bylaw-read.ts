import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { assertGatheringStorageConfigured, currentObjectStorage } from '../gathering/storage/r2.js';
import { localMemberGuard } from './access.js';

type LocalParams = { Params: { localId: string } };

const organizationSchema = z.enum(['ACTIVE', 'OB']).default('ACTIVE');
const SEARCH_LIMIT = 50;

const currentQuerySchema = z.object({ organization: organizationSchema }).strip();
const searchQuerySchema = z
  .object({ organization: organizationSchema, q: z.string().trim().min(1).max(100) })
  .strip();

const articleSelect = {
  id: true,
  parentId: true,
  nodeKind: true,
  sortOrder: true,
  chapter: true,
  articleNo: true,
  title: true,
  body: true,
  pageNo: true,
} as const;

type ArticleRow = {
  id: string;
  parentId: string | null;
  nodeKind: 'CHAPTER' | 'ARTICLE' | 'PARAGRAPH' | 'ITEM' | 'SUPPLEMENT';
  sortOrder: number;
  chapter: string | null;
  articleNo: string | null;
  title: string | null;
  body: string | null;
  pageNo: number | null;
};

type ArticleNode = ArticleRow & { children: ArticleNode[] };

function buildTree(rows: ArticleRow[]): ArticleNode[] {
  const byId = new Map<string, ArticleNode>();
  for (const row of rows) byId.set(row.id, { ...row, children: [] });
  const roots: ArticleNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

/** 게시되고 현행인 정관 버전만 (회원·관리자 공통, 전자 정관 열람용) */
export async function findPublishedBylaw(localId: string, organization: 'ACTIVE' | 'OB') {
  const document = await prisma.document.findFirst({
    where: {
      localId,
      organization,
      kind: 'BYLAW',
      deletedAt: null,
      versions: { some: { isCurrent: true, status: 'PUBLISHED' } },
    },
    select: {
      id: true,
      title: true,
      organization: true,
      versions: {
        where: { isCurrent: true, status: 'PUBLISHED' },
        take: 1,
        select: { id: true, version: true, fileId: true, createdAt: true },
      },
    },
  });
  const version = document?.versions[0];
  if (!document || !version) return null;
  return { document, version };
}

function documentSummary(found: NonNullable<Awaited<ReturnType<typeof findPublishedBylaw>>>) {
  return {
    id: found.document.id,
    title: found.document.title,
    organization: found.document.organization,
    version: {
      id: found.version.id,
      version: found.version.version,
      hasOriginalFile: Boolean(found.version.fileId),
    },
  };
}

async function loadArticles(localId: string, documentId: string, versionId: string) {
  return prisma.documentArticle.findMany({
    where: { localId, documentId, versionId },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    select: articleSelect,
  });
}

function chapterLabel(row: ArticleRow): string | null {
  if (row.nodeKind === 'SUPPLEMENT') return row.title ?? '부칙';
  if (row.nodeKind !== 'CHAPTER') return null;
  const no = row.chapter ? '제' + row.chapter + '장' : '';
  return [no, row.title ?? ''].filter(Boolean).join(' ') || null;
}

export const localBylawReadRoutes: FastifyPluginAsync = async (app) => {
  const member = { preHandler: [app.authenticateGathering, localMemberGuard] };
  const base = '/api/local/:localId/bylaws';

  app.get<LocalParams>(base + '/current', member, async (request) => {
    const { localId } = request.localAccess!;
    const { organization } = currentQuerySchema.parse(request.query);
    const found = await findPublishedBylaw(localId, organization);
    if (!found) return { document: null, tree: [], effectiveDates: [] };
    const [rows, effectiveDates] = await Promise.all([
      loadArticles(localId, found.document.id, found.version.id),
      prisma.documentEffectiveDate.findMany({
        where: { localId, versionId: found.version.id },
        orderBy: [{ sortOrder: 'asc' }, { effectiveOn: 'asc' }],
        select: { id: true, effectiveOn: true, isTransitional: true, note: true },
      }),
    ]);
    return { document: documentSummary(found), tree: buildTree(rows), effectiveDates };
  });

  app.get<LocalParams>(base + '/search', member, async (request) => {
    const { localId } = request.localAccess!;
    const { organization, q } = searchQuerySchema.parse(request.query);
    const found = await findPublishedBylaw(localId, organization);
    if (!found) return { document: null, q, items: [] };
    const rows = await loadArticles(localId, found.document.id, found.version.id);
    const byId = new Map(rows.map((row) => [row.id, row]));

    const rootOf = (row: ArticleRow): ArticleRow => {
      let current = row;
      const seen = new Set<string>([row.id]);
      while (current.parentId) {
        const parent = byId.get(current.parentId);
        if (!parent || seen.has(parent.id)) break;
        seen.add(parent.id);
        current = parent;
      }
      return current;
    };
    const articleOf = (row: ArticleRow): ArticleRow | null => {
      let current: ArticleRow | undefined = row;
      const seen = new Set<string>();
      while (current && !seen.has(current.id)) {
        if (current.nodeKind === 'ARTICLE') return current;
        seen.add(current.id);
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
      return null;
    };

    const needle = q.toLocaleLowerCase('ko-KR');
    const contains = (value: string | null) => Boolean(value && value.toLocaleLowerCase('ko-KR').includes(needle));
    const items = [];
    for (const row of rows) {
      const articleNoLabel = row.articleNo ? '제' + row.articleNo + '조' : null;
      if (!(contains(row.title) || contains(row.body) || contains(row.chapter) || contains(articleNoLabel) || contains(row.articleNo))) {
        continue;
      }
      const article = articleOf(row);
      items.push({
        id: row.id,
        nodeKind: row.nodeKind,
        articleNo: row.articleNo ?? article?.articleNo ?? null,
        title: row.title,
        body: row.body,
        pageNo: row.pageNo,
        articleId: article?.id ?? null,
        articleTitle: article?.title ?? null,
        chapterLabel: chapterLabel(rootOf(row)),
      });
      if (items.length >= SEARCH_LIMIT) break;
    }
    return { document: documentSummary(found), q, items };
  });

  app.get<LocalParams>(base + '/original', member, async (request) => {
    const { localId } = request.localAccess!;
    const { organization } = currentQuerySchema.parse(request.query);
    const found = await findPublishedBylaw(localId, organization);
    if (!found?.version.fileId) {
      throw new AppError(404, 'BYLAW_ORIGINAL_NOT_FOUND', '등록된 정관 원본 PDF가 없습니다.');
    }
    const file = await prisma.fileObject.findFirst({
      where: { id: found.version.fileId, status: 'READY', deletedAt: null },
      select: { storageKey: true },
    });
    if (!file) {
      throw new AppError(404, 'BYLAW_ORIGINAL_NOT_FOUND', '등록된 정관 원본 PDF가 없습니다.');
    }
    assertGatheringStorageConfigured();
    const target = await currentObjectStorage().presignGet({
      key: file.storageKey,
      expiresInSeconds: 120,
    });
    return { url: target.url, expiresAt: target.expiresAt };
  });
};
