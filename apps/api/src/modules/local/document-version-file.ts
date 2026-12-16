import { assertLocalUploadAllowed } from './subscription.js';
import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { assertStoredObject } from '../gathering/storage/confirm.js';
import { matchesDocument } from '../gathering/documents/formats.js';
import {
  assertGatheringStorageConfigured,
  buildLocalLibraryStorageKey,
  currentObjectStorage,
} from '../gathering/storage/r2.js';
import { localPermissionGuard } from './access.js';

type VersionParams = { Params: { localId: string; documentId: string; versionId: string } };

const BYLAW_PDF_MAX_BYTES = 50 * 1024 ** 2;

const uploadUrlSchema = z
  .object({
    sizeBytes: z.number().int().positive(),
    fileName: z.string().trim().min(1).max(255).optional(),
  })
  .strict();

const confirmSchema = z.object({ fileObjectId: z.string().min(1) }).strict();

function versionNotFound() {
  return new AppError(404, 'DOCUMENT_VERSION_NOT_FOUND', '문서 버전을 찾을 수 없습니다.');
}

function libraryKeyPrefix(prefixEnv: string, localId: string) {
  return `${prefixEnv}/local/${localId}/library/`;
}

const pendingStorageKey = (finalKey: string) => finalKey + '-pending';

async function loadVersion(localId: string, documentId: string, versionId: string) {
  const version = await prisma.documentVersion.findFirst({
    where: { id: versionId, localId, documentId },
    select: { id: true },
  });
  if (!version) throw versionNotFound();
  return version;
}

export const localDocumentVersionFileRoutes: FastifyPluginAsync = async (app) => {
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('documents.manage')] };
  const path =
    '/api/local/:localId/documents/:documentId/versions/:versionId/original-file';

  app.post<VersionParams>(`${path}/upload-url`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = uploadUrlSchema.parse(request.body);
    if (body.sizeBytes > BYLAW_PDF_MAX_BYTES) {
      throw new AppError(413, 'FILE_TOO_LARGE', '파일 크기가 허용 범위를 벗어났습니다.');
    }
    await assertLocalUploadAllowed(localId, body.sizeBytes);
    await loadVersion(localId, request.params.documentId, request.params.versionId);
    assertGatheringStorageConfigured();
    const storage = currentObjectStorage();
    const objectId = randomBytes(16).toString('hex');
    const storageKey = buildLocalLibraryStorageKey({
      prefixEnv: storage.prefixEnv,
      localId,
      objectId,
    });
    const file = await prisma.fileObject.create({
      data: {
        localId,
        storageKey,
        originalName: body.fileName?.trim() || 'bylaw-original.pdf',
        mimeType: 'application/pdf',
        size: body.sizeBytes,
        status: 'PENDING',
        createdByUserId: userId,
      },
    });
    const target = await storage.presignPut({
      key: pendingStorageKey(storageKey),
      contentType: 'application/pdf',
      sizeBytes: body.sizeBytes,
      expiresInSeconds: 15 * 60,
    });
    return {
      fileObjectId: file.id,
      uploadUrl: target.url,
      expiresAt: target.expiresAt,
      headers: target.headers,
    };
  });

  app.post<VersionParams>(`${path}/confirm`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = confirmSchema.parse(request.body);
    await loadVersion(localId, request.params.documentId, request.params.versionId);

    const pending = await prisma.fileObject.findFirst({
      where: { id: body.fileObjectId, localId, status: 'PENDING', deletedAt: null, createdByUserId: userId },
    });
    if (!pending) throw new AppError(404, 'BYLAW_UPLOAD_NOT_FOUND', '업로드 대기 중인 파일이 없습니다.');

    assertGatheringStorageConfigured();
    const storage = currentObjectStorage();
    const finalKey = pending.storageKey;
    const prefix = libraryKeyPrefix(storage.prefixEnv, localId);
    if (!finalKey.startsWith(prefix)) {
      throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬 자료실 경로만 사용할 수 있습니다.');
    }

    let head = await storage.head(finalKey);
    if (!head) {
      const staged = await storage.head(pendingStorageKey(finalKey));
      if (!staged) throw new AppError(409, 'OBJECT_MISSING', '업로드된 파일을 찾지 못했습니다.');
      if (staged.sizeBytes !== pending.size) {
        await prisma.fileObject.updateMany({
          where: { id: pending.id, status: 'PENDING' },
          data: { status: 'FAILED' },
        });
        throw new AppError(409, 'SIZE_MISMATCH', '저장소의 파일 크기가 일치하지 않습니다.');
      }
      await storage.relocate(pendingStorageKey(finalKey), finalKey);
    }

    await assertStoredObject({
      storageKey: finalKey,
      mimeType: 'application/pdf',
      sizeBytes: pending.size,
      fail: async () => {
        await prisma.fileObject.updateMany({
          where: { id: pending.id, status: 'PENDING' },
          data: { status: 'FAILED' },
        });
      },
    });

    const raw = await storage.readPrefix(finalKey, pending.size);
    const bytes = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
    if (bytes.length !== pending.size || !(await matchesDocument('pdf', bytes))) {
      await prisma.fileObject.updateMany({
        where: { id: pending.id, status: 'PENDING' },
        data: { status: 'FAILED' },
      });
      throw new AppError(415, 'DOCUMENT_TYPE', 'PDF 원본만 등록할 수 있습니다.');
    }

    await prisma.$transaction(async (tx) => {
      const claimed = await tx.fileObject.updateMany({
        where: { id: pending.id, status: 'PENDING', deletedAt: null },
        data: { status: 'READY' },
      });
      if (claimed.count !== 1) {
        throw new AppError(409, 'BYLAW_UPLOAD_CONFLICT', '이미 처리된 업로드입니다.');
      }
      await tx.documentVersion.update({
        where: { id: request.params.versionId },
        data: { fileId: pending.id },
      });
      await tx.auditLog.create({
        data: {
          action: 'LOCAL_DOCUMENT_VERSION_ORIGINAL_ATTACHED',
          localId,
          actorUserId: userId,
          targetType: 'DocumentVersion',
          targetId: request.params.versionId,
          metaJson: JSON.stringify({ id: request.params.versionId }),
        },
      });
    });
    return { ok: true as const, fileObjectId: pending.id };
  });
};