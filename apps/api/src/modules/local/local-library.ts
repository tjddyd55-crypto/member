import { assertLocalUploadAllowed } from './subscription.js';
import { randomBytes } from 'node:crypto';
import type { NoticeAudience, Prisma } from '@prisma/client';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { documentFormat, matchesDocument } from '../gathering/documents/formats.js';
import {
  assertGatheringStorageConfigured,
  buildLocalLibraryStorageKey,
  currentObjectStorage,
} from '../gathering/storage/r2.js';
import { hasLocalPermission, localMemberGuard, localPermissionGuard, type LocalAccess } from './access.js';

type LocalParams = { Params: { localId: string } };
type FolderParams = { Params: { localId: string; folderId: string } };
type FileParams = { Params: { localId: string; fileId: string } };

const audienceSchema = z.enum(['ALL', 'YB', 'OB']);
const DOWNLOAD_TTL_SECONDS = 120;

const folderListQuery = z.object({ parentId: z.string().min(1).optional() }).strip();
const fileListQuery = z.object({ folderId: z.string().min(1).optional() }).strip();

const createFolderSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    audience: audienceSchema.default('ALL'),
    parentId: z.string().min(1).nullable().optional(),
  })
  .strict();

const patchFolderSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    audience: audienceSchema.optional(),
  })
  .strict();

const uploadUrlSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    mimeType: z.string().optional(),
    sizeBytes: z.number().int().positive(),
    folderId: z.string().min(1).nullable().optional(),
    audience: audienceSchema.default('ALL'),
  })
  .strict();

const confirmFileSchema = z
  .object({
    fileObjectId: z.string().min(1),
    name: z.string().trim().min(1).max(255),
    folderId: z.string().min(1).nullable().optional(),
    audience: audienceSchema.default('ALL'),
  })
  .strict();

const patchFileSchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    audience: audienceSchema.optional(),
    folderId: z.string().min(1).nullable().optional(),
  })
  .strict();

const folderSelect = {
  id: true,
  parentId: true,
  name: true,
  audience: true,
  createdAt: true,
  updatedAt: true,
} as const;

function fileLimitBytes() {
  const configured = Number(process.env.LOCAL_LIBRARY_MAX_BYTES ?? 50 * 1024 ** 2);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 50 * 1024 ** 2;
}

function folderNotFound() {
  return new AppError(404, 'LIBRARY_FOLDER_NOT_FOUND', '폴더를 찾을 수 없습니다.');
}

function fileNotFound() {
  return new AppError(404, 'LIBRARY_FILE_NOT_FOUND', '파일을 찾을 수 없습니다.');
}

async function canManageLibrary(access: LocalAccess) {
  return hasLocalPermission(access, 'documents.manage');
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

function audienceVisibleToMember(audience: NoticeAudience, memberClass: 'YB' | 'OB' | null) {
  return visibleAudiences(memberClass).includes(audience);
}

const pendingStorageKey = (finalKey: string) => finalKey + '-pending';

async function assertFolderChainVisibleToMember(
  localId: string,
  folderId: string,
  memberClass: 'YB' | 'OB' | null,
) {
  let currentId: string | null = folderId;
  const visited = new Set<string>();
  while (currentId) {
    if (visited.has(currentId)) throw folderNotFound();
    visited.add(currentId);
    const row: { audience: NoticeAudience; parentId: string | null } | null =
      await prisma.localLibraryFolder.findFirst({
        where: { id: currentId, localId, deletedAt: null },
        select: { id: true, audience: true, parentId: true },
      });
    if (!row || !audienceVisibleToMember(row.audience, memberClass)) throw folderNotFound();
    currentId = row.parentId;
  }
}

function parseParentId(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  return raw;
}

async function requireFolder(localId: string, folderId: string) {
  const row = await prisma.localLibraryFolder.findFirst({
    where: { id: folderId, localId, deletedAt: null },
    select: folderSelect,
  });
  if (!row) throw folderNotFound();
  return row;
}

async function assertFolderLocation(localId: string, folderId: string | null | undefined) {
  if (folderId) await requireFolder(localId, folderId);
}

function libraryKeyPrefix(prefixEnv: string, localId: string) {
  return `${prefixEnv}/local/${localId}/library/`;
}

function assertLibraryObjectKey(storageKey: string, prefixEnv: string, localId: string) {
  const prefix = libraryKeyPrefix(prefixEnv, localId);
  if (!storageKey.startsWith(prefix)) {
    throw new AppError(403, 'LOCAL_FORBIDDEN', '로컬 자료실 경로만 사용할 수 있습니다.');
  }
}

async function audit(
  tx: Prisma.TransactionClient,
  action: string,
  localId: string,
  actorUserId: string,
  targetType: string,
  targetId: string,
) {
  await tx.auditLog.create({
    data: {
      action,
      localId,
      actorUserId,
      targetType,
      targetId,
      metaJson: JSON.stringify({ id: targetId }),
    },
  });
}

async function softDeleteFolderTree(tx: Prisma.TransactionClient, localId: string, folderId: string, now: Date) {
  const pending = [folderId];
  const folderIds: string[] = [];
  while (pending.length) {
    const id = pending.pop()!;
    folderIds.push(id);
    const children = await tx.localLibraryFolder.findMany({
      where: { localId, parentId: id, deletedAt: null },
      select: { id: true },
    });
    for (const child of children) pending.push(child.id);
  }
  await tx.localLibraryFile.updateMany({
    where: { localId, folderId: { in: folderIds }, deletedAt: null },
    data: { deletedAt: now },
  });
  await tx.localLibraryFolder.updateMany({
    where: { id: { in: folderIds }, localId, deletedAt: null },
    data: { deletedAt: now },
  });
}

function presentFile(row: {
  id: string;
  name: string;
  audience: NoticeAudience;
  folderId: string | null;
  createdAt: Date;
  fileObject: { size: number; mimeType: string };
}) {
  return {
    id: row.id,
    name: row.name,
    audience: row.audience,
    folderId: row.folderId,
    sizeBytes: row.fileObject.size,
    mimeType: row.fileObject.mimeType,
    createdAt: row.createdAt.toISOString(),
  };
}

export const localLibraryRoutes: FastifyPluginAsync = async (app) => {
  const member = { preHandler: [app.authenticateGathering, localMemberGuard] };
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('documents.manage')] };
  const base = '/api/local/:localId/library';

  app.get<LocalParams>(`${base}/folders`, member, async (request) => {
    const access = request.localAccess!;
    const query = folderListQuery.parse(request.query);
    const parentId = parseParentId(query.parentId);
    const manager = await canManageLibrary(access);
    const where: Prisma.LocalLibraryFolderWhereInput = {
      localId: access.localId,
      deletedAt: null,
      parentId,
    };
    if (!manager) {
      const memberClass = await viewerMemberClass(access);
      if (parentId !== null) await assertFolderChainVisibleToMember(access.localId, parentId, memberClass);
      where.audience = { in: visibleAudiences(memberClass) };
    }
    const items = await prisma.localLibraryFolder.findMany({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: folderSelect,
    });
    return { items, canManage: manager };
  });

  app.post<LocalParams>(`${base}/folders`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = createFolderSchema.parse(request.body);
    if (body.parentId) await requireFolder(localId, body.parentId);
    const folder = await prisma.$transaction(async (tx) => {
      const created = await tx.localLibraryFolder.create({
        data: {
          localId,
          parentId: body.parentId ?? null,
          name: body.name,
          audience: body.audience,
          createdByUserId: userId,
        },
        select: folderSelect,
      });
      await audit(tx, 'LOCAL_LIBRARY_FOLDER_CREATED', localId, userId, 'LocalLibraryFolder', created.id);
      return created;
    });
    return { folder };
  });

  app.patch<FolderParams>(`${base}/folders/:folderId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = patchFolderSchema.parse(request.body);
    await requireFolder(localId, request.params.folderId);
    const folder = await prisma.$transaction(async (tx) => {
      const updated = await tx.localLibraryFolder.update({
        where: { id: request.params.folderId },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.audience !== undefined ? { audience: body.audience } : {}),
        },
        select: folderSelect,
      });
      await audit(tx, 'LOCAL_LIBRARY_FOLDER_UPDATED', localId, userId, 'LocalLibraryFolder', updated.id);
      return updated;
    });
    return { folder };
  });

  app.delete<FolderParams>(`${base}/folders/:folderId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    await requireFolder(localId, request.params.folderId);
    await prisma.$transaction(async (tx) => {
      await softDeleteFolderTree(tx, localId, request.params.folderId, new Date());
      await audit(tx, 'LOCAL_LIBRARY_FOLDER_DELETED', localId, userId, 'LocalLibraryFolder', request.params.folderId);
    });
    return { ok: true };
  });

  app.get<LocalParams>(`${base}/files`, member, async (request) => {
    const access = request.localAccess!;
    const query = fileListQuery.parse(request.query);
    const folderId = parseParentId(query.folderId);
    const manager = await canManageLibrary(access);
    const where: Prisma.LocalLibraryFileWhereInput = {
      localId: access.localId,
      deletedAt: null,
      folderId,
      fileObject: { status: 'READY', deletedAt: null },
    };
    if (!manager) {
      const memberClass = await viewerMemberClass(access);
      if (folderId !== null) await assertFolderChainVisibleToMember(access.localId, folderId, memberClass);
      where.audience = { in: visibleAudiences(memberClass) };
    }
    const rows = await prisma.localLibraryFile.findMany({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        audience: true,
        folderId: true,
        createdAt: true,
        fileObject: { select: { size: true, mimeType: true } },
      },
    });
    return { items: rows.map(presentFile), canManage: manager };
  });

  app.post<LocalParams>(`${base}/files/upload-url`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = uploadUrlSchema.parse(request.body);
    if (body.sizeBytes > fileLimitBytes()) {
      throw new AppError(413, 'FILE_TOO_LARGE', '파일 크기가 허용 범위를 벗어났습니다.');
    }
    await assertLocalUploadAllowed(localId, body.sizeBytes);
    const format = documentFormat(body.name, body.mimeType);
    await assertFolderLocation(localId, body.folderId);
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
        originalName: body.name,
        mimeType: format.mimeType,
        size: body.sizeBytes,
        status: 'PENDING',
        createdByUserId: userId,
      },
    });
    const target = await storage.presignPut({
      key: pendingStorageKey(storageKey),
      contentType: format.mimeType,
      sizeBytes: body.sizeBytes,
      expiresInSeconds: 15 * 60,
    });
    return {
      fileObjectId: file.id,
      uploadUrl: target.url,
      expiresAt: target.expiresAt,
      headers: target.headers,
      folderId: body.folderId ?? null,
      audience: body.audience,
      name: body.name,
    };
  });

  app.post<LocalParams>(`${base}/files/confirm`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = confirmFileSchema.parse(request.body);
    const folderId = body.folderId ?? null;

    const pending = await prisma.fileObject.findFirst({
      where: { id: body.fileObjectId, localId, status: 'PENDING', deletedAt: null, createdByUserId: userId },
    });
    if (!pending) throw new AppError(404, 'LIBRARY_UPLOAD_NOT_FOUND', '업로드 대기 중인 파일이 없습니다.');

    assertGatheringStorageConfigured();
    const storage = currentObjectStorage();
    const finalKey = pending.storageKey;
    assertLibraryObjectKey(finalKey, storage.prefixEnv, localId);
    await assertFolderLocation(localId, folderId);

    const format = documentFormat(body.name, pending.mimeType);
    let head = await storage.head(finalKey);
    if (!head) {
      const staged = await storage.head(pendingStorageKey(finalKey));
      if (!staged) throw new AppError(409, 'OBJECT_MISSING', '업로드된 파일을 찾지 못했습니다.');
      if (staged.sizeBytes !== pending.size) {
        await prisma.fileObject.updateMany({ where: { id: pending.id, status: 'PENDING' }, data: { status: 'FAILED' } });
        throw new AppError(409, 'SIZE_MISMATCH', '저장소의 파일 크기가 일치하지 않습니다.');
      }
      await storage.relocate(pendingStorageKey(finalKey), finalKey);
      head = await storage.head(finalKey);
    }
    if (!head || head.sizeBytes !== pending.size) {
      await prisma.fileObject.updateMany({ where: { id: pending.id, status: 'PENDING' }, data: { status: 'FAILED' } });
      throw new AppError(409, 'SIZE_MISMATCH', '저장소의 파일 크기가 일치하지 않습니다.');
    }
    const raw = await storage.readPrefix(finalKey, pending.size);
    const bytes = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
    if (bytes.length !== pending.size || !(await matchesDocument(format.extension, bytes))) {
      await prisma.fileObject.updateMany({
        where: { id: pending.id, status: 'PENDING' },
        data: { status: 'FAILED' },
      });
      throw new AppError(415, 'DOCUMENT_TYPE', '지원하지 않거나 파일 내용이 형식과 일치하지 않습니다.');
    }

    const libraryFile = await prisma.$transaction(async (tx) => {
      const claimed = await tx.fileObject.updateMany({
        where: { id: pending.id, status: 'PENDING', deletedAt: null },
        data: { status: 'READY' },
      });
      if (claimed.count !== 1) {
        throw new AppError(409, 'LIBRARY_UPLOAD_CONFLICT', '이미 처리된 업로드입니다.');
      }
      const created = await tx.localLibraryFile.create({
        data: {
          localId,
          folderId: folderId ?? null,
          fileObjectId: pending.id,
          name: body.name,
          audience: body.audience,
          uploadedByUserId: userId,
        },
        select: {
          id: true,
          name: true,
          audience: true,
          folderId: true,
          createdAt: true,
          fileObject: { select: { size: true, mimeType: true } },
        },
      });
      await audit(tx, 'LOCAL_LIBRARY_FILE_CREATED', localId, userId, 'LocalLibraryFile', created.id);
      return created;
    });
    return { file: presentFile(libraryFile) };
  });

  app.patch<FileParams>(`${base}/files/:fileId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const body = patchFileSchema.parse(request.body);
    const existing = await prisma.localLibraryFile.findFirst({
      where: { id: request.params.fileId, localId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!existing) throw fileNotFound();
    if (body.folderId !== undefined) await assertFolderLocation(localId, body.folderId);
    if (body.name) documentFormat(body.name);
    const file = await prisma.$transaction(async (tx) => {
      const updated = await tx.localLibraryFile.update({
        where: { id: existing.id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.audience !== undefined ? { audience: body.audience } : {}),
          ...(body.folderId !== undefined ? { folderId: body.folderId } : {}),
        },
        select: {
          id: true,
          name: true,
          audience: true,
          folderId: true,
          createdAt: true,
          fileObject: { select: { size: true, mimeType: true, status: true, deletedAt: true } },
        },
      });
      if (updated.fileObject.status !== 'READY' || updated.fileObject.deletedAt) throw fileNotFound();
      await audit(tx, 'LOCAL_LIBRARY_FILE_UPDATED', localId, userId, 'LocalLibraryFile', updated.id);
      return presentFile(updated);
    });
    return { file };
  });

  app.delete<FileParams>(`${base}/files/:fileId`, manage, async (request) => {
    const { localId, userId } = request.localAccess!;
    const existing = await prisma.localLibraryFile.findFirst({
      where: { id: request.params.fileId, localId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) throw fileNotFound();
    await prisma.$transaction(async (tx) => {
      await tx.localLibraryFile.update({
        where: { id: existing.id },
        data: { deletedAt: new Date() },
      });
      await audit(tx, 'LOCAL_LIBRARY_FILE_DELETED', localId, userId, 'LocalLibraryFile', existing.id);
    });
    return { ok: true };
  });

  app.get<FileParams>(`${base}/files/:fileId/download`, member, async (request) => {
    const access = request.localAccess!;
    const row = await prisma.localLibraryFile.findFirst({
      where: {
        id: request.params.fileId,
        localId: access.localId,
        deletedAt: null,
        fileObject: { status: 'READY', deletedAt: null },
      },
      select: {
        id: true,
        audience: true,
        folderId: true,
        fileObject: { select: { storageKey: true } },
      },
    });
    if (!row) throw fileNotFound();
    const manager = await canManageLibrary(access);
    if (!manager) {
      const memberClass = await viewerMemberClass(access);
      if (!audienceVisibleToMember(row.audience, memberClass)) throw fileNotFound();
      if (row.folderId) await assertFolderChainVisibleToMember(access.localId, row.folderId, memberClass);
    }
    assertGatheringStorageConfigured();
    const target = await currentObjectStorage().presignGet({
      key: row.fileObject.storageKey,
      expiresInSeconds: DOWNLOAD_TTL_SECONDS,
    });
    return { url: target.url, expiresAt: target.expiresAt };
  });
};