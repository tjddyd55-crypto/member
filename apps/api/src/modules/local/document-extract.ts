import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { localPermissionGuard } from './access.js';
import { parseBylawPages, type ParsedArticleDraft } from './bylaw-pdf-parser.js';
import { extractPdfPageTexts } from './document-pdf.js';

type VersionParams = { Params: { localId: string; documentId: string; versionId: string } };
type ExtractJobParams = VersionParams & { Params: { localId: string; documentId: string; versionId: string; jobId: string } };

const MAX_PAGE_SPAN = 80;

const extractJobBodySchema = z
  .object({
    fileBase64: z.string().min(1),
    fileName: z.string().trim().min(1).max(255),
    pageFrom: z.number().int(),
    pageTo: z.number().int(),
  })
  .strict();

function parseExtractJobBody(body: unknown): z.infer<typeof extractJobBodySchema> {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  if (!raw || typeof raw.pageFrom !== 'number' || typeof raw.pageTo !== 'number') {
    throw extractRangeError();
  }
  try {
    validatePageRange(raw.pageFrom, raw.pageTo);
  } catch {
    throw extractRangeError();
  }
  return extractJobBodySchema.parse(body);
}

const jobSelect = {
  id: true,
  localId: true,
  documentId: true,
  versionId: true,
  pageFrom: true,
  pageTo: true,
  fileName: true,
  status: true,
  progress: true,
  errorMessage: true,
  attempts: true,
  createdAt: true,
  updatedAt: true,
  finishedAt: true,
} as const;

const versionSummarySelect = {
  id: true,
  version: true,
  status: true,
  isCurrent: true,
  createdAt: true,
} as const;

function versionNotFound() {
  return new AppError(404, 'DOCUMENT_VERSION_NOT_FOUND', '문서 버전을 찾을 수 없습니다.');
}

function extractJobNotFound() {
  return new AppError(404, 'DOCUMENT_EXTRACT_JOB_NOT_FOUND', '추출 작업을 찾을 수 없습니다.');
}

function extractRangeError() {
  return new AppError(400, 'DOCUMENT_EXTRACT_RANGE', '페이지 구간이 올바르지 않습니다.');
}

function extractPdfError() {
  return new AppError(400, 'DOCUMENT_EXTRACT_PDF', 'PDF 파일 또는 페이지 범위가 올바르지 않습니다.');
}

function extractNotAllowed() {
  return new AppError(409, 'DOCUMENT_EXTRACT_NOT_ALLOWED', '게시된 버전에는 추출할 수 없습니다.');
}

async function loadVersionInDocument(localId: string, documentId: string, versionId: string) {
  const row = await prisma.documentVersion.findFirst({
    where: { id: versionId, localId, documentId, document: { deletedAt: null } },
    select: {
      id: true,
      localId: true,
      documentId: true,
      status: true,
    },
  });
  if (!row) {
    throw versionNotFound();
  }
  return row;
}

function validatePageRange(pageFrom: number, pageTo: number) {
  if (pageFrom < 1 || pageTo < 1 || pageFrom > pageTo) {
    throw extractRangeError();
  }
  if (pageTo - pageFrom + 1 > MAX_PAGE_SPAN) {
    throw extractRangeError();
  }
}

function decodePdfBase64(fileBase64: string): Buffer {
  let raw = fileBase64.trim();
  const dataUrl = /^data:[^;]+;base64,(.*)$/i.exec(raw);
  if (dataUrl) {
    raw = dataUrl[1]!;
  }
  try {
    return Buffer.from(raw, 'base64');
  } catch {
    throw extractPdfError();
  }
}

async function insertArticleTree(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  localId: string,
  documentId: string,
  versionId: string,
  drafts: ParsedArticleDraft[],
) {
  const idByKey = new Map<string, string>();
  for (const draft of drafts) {
    const created = await tx.documentArticle.create({
      data: {
        localId,
        documentId,
        versionId,
        parentId: draft.parentKey ? (idByKey.get(draft.parentKey) ?? null) : null,
        nodeKind: draft.nodeKind,
        sortOrder: draft.sortOrder,
        chapter: draft.chapter,
        articleNo: draft.articleNo,
        title: draft.title,
        body: draft.body,
        pageNo: draft.pageNo,
      },
      select: { id: true },
    });
    idByKey.set(draft.key, created.id);
  }
  return drafts.length;
}

async function runExtractJob(
  localId: string,
  documentId: string,
  versionId: string,
  actorUserId: string,
  body: z.infer<typeof extractJobBodySchema>,
) {
  const version = await loadVersionInDocument(localId, documentId, versionId);
  if (version.status === 'PUBLISHED') {
    throw extractNotAllowed();
  }
  const pdfBuffer = decodePdfBase64(body.fileBase64);

  const job = await prisma.documentProcessingJob.create({
    data: {
      localId,
      documentId,
      versionId,
      pageFrom: body.pageFrom,
      pageTo: body.pageTo,
      fileName: body.fileName,
      status: 'QUEUED',
    },
    select: jobSelect,
  });

  await prisma.documentProcessingJob.update({
    where: { id: job.id },
    data: { status: 'PROCESSING', progress: 10, attempts: { increment: 1 } },
  });

  try {
    const { pages } = await extractPdfPageTexts(pdfBuffer, body.pageFrom, body.pageTo);
    const parsed = parseBylawPages(pages);
    if (!parsed.articles.some((draft) => draft.nodeKind === 'ARTICLE' || draft.nodeKind === 'SUPPLEMENT')) {
      throw new AppError(422, 'DOCUMENT_EXTRACT_EMPTY', '추출된 조항이 없어 기존 내용을 변경하지 않았습니다.');
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.documentArticle.deleteMany({ where: { localId, documentId, versionId } });
      await tx.documentEffectiveDate.deleteMany({ where: { localId, versionId } });
      await tx.documentExtractedPage.deleteMany({ where: { localId, versionId } });

      const articleCount = await insertArticleTree(tx, localId, documentId, versionId, parsed.articles);

      for (const page of pages) {
        await tx.documentExtractedPage.create({
          data: {
            localId,
            documentId,
            versionId,
            jobId: job.id,
            pageNo: page.pageNo,
            text: page.text,
          },
        });
      }

      for (const [index, eff] of parsed.effectiveDates.entries()) {
        await tx.documentEffectiveDate.create({
          data: {
            localId,
            versionId,
            effectiveOn: eff.effectiveOn,
            isTransitional: eff.isTransitional,
            sortOrder: index,
          },
        });
      }

      const updatedVersion = await tx.documentVersion.update({
        where: { id: versionId },
        data: { status: 'PENDING_REVIEW' },
        select: versionSummarySelect,
      });

      const finishedJob = await tx.documentProcessingJob.update({
        where: { id: job.id },
        data: { status: 'DONE', progress: 100, finishedAt: new Date(), errorMessage: null },
        select: jobSelect,
      });

      await tx.auditLog.create({
        data: {
          action: 'LOCAL_DOCUMENT_EXTRACTED',
          localId,
          actorUserId,
          targetType: 'DocumentVersion',
          targetId: versionId,
          metaJson: JSON.stringify({
            id: versionId,
            pageFrom: body.pageFrom,
            pageTo: body.pageTo,
            jobId: job.id,
            fileName: body.fileName,
          }),
        },
      });

      return {
        job: finishedJob,
        version: updatedVersion,
        articleCount,
        pageCount: pages.length,
      };
    });

    return result;
  } catch (error) {
    await prisma.documentProcessingJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        progress: 0,
        finishedAt: new Date(),
        errorMessage: '추출 처리 실패',
      },
    });
    if (error instanceof AppError) {
      throw error;
    }
    if (error instanceof Error && error.message === 'DOCUMENT_EXTRACT_PDF') {
      throw extractPdfError();
    }
    throw error;
  }
}

async function getExtractJob(localId: string, documentId: string, versionId: string, jobId: string) {
  await loadVersionInDocument(localId, documentId, versionId);
  const job = await prisma.documentProcessingJob.findFirst({
    where: { id: jobId, localId, documentId, versionId },
    select: jobSelect,
  });
  if (!job) {
    throw extractJobNotFound();
  }
  return { job };
}

async function listExtractedPages(localId: string, documentId: string, versionId: string) {
  await loadVersionInDocument(localId, documentId, versionId);
  const items = await prisma.documentExtractedPage.findMany({
    where: { localId, versionId },
    orderBy: { pageNo: 'asc' },
    select: { pageNo: true, text: true },
  });
  return { items };
}

export const localDocumentExtractRoutes: FastifyPluginAsync = async (app) => {
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('documents.manage')] };
  const base = '/api/local/:localId/documents/:documentId/versions/:versionId';

  app.post<VersionParams>(`${base}/extract-jobs`, { ...manage, bodyLimit: 15 * 1024 * 1024 }, async (request) => {
    const { localId, userId } = request.localAccess!;
    const { documentId, versionId } = request.params;
    return runExtractJob(
      localId,
      documentId,
      versionId,
      userId,
      parseExtractJobBody(request.body),
    );
  });

  app.get<ExtractJobParams>(`${base}/extract-jobs/:jobId`, manage, async (request) => {
    const { localId } = request.localAccess!;
    const { documentId, versionId, jobId } = request.params;
    return getExtractJob(localId, documentId, versionId, jobId);
  });

  app.get<VersionParams>(`${base}/extracted-pages`, manage, async (request) => {
    const { localId } = request.localAccess!;
    const { documentId, versionId } = request.params;
    return listExtractedPages(localId, documentId, versionId);
  });
};