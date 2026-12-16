import { assertLocalUploadAllowed } from './subscription.js';
import { randomBytes } from 'node:crypto';
import {
  SIGNED_URL_TTL_SECONDS,
  isPendingUploadLive,
  validateMemberPhotoCrop,
  validateMemberPhotoUpload,
} from '@member/gathering-domain';
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { z } from 'zod';
import { isAdminRole } from '@member/shared';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import {
  canViewPrivacyKey,
  resolvePrivacyMap,
} from '../../services/privacy.js';
import { assertStoredObject } from '../gathering/storage/confirm.js';
import {
  assertGatheringStorageConfigured,
  buildLocalMemberPhotoObjectKey,
  currentObjectStorage,
} from '../gathering/storage/r2.js';
import { localMemberGuard } from './access.js';

type LocalParams = { Params: { localId: string } };
type MemberPhotoParams = { Params: { localId: string; memberProfileId: string } };
type PhotoGetQuery = { Querystring: { variant?: string } };

const uploadUrlBody = z
  .object({
    kind: z.enum(['original', 'cropped']),
    mimeType: z.string(),
    size: z.number().int().positive(),
  })
  .strict();

const cropSchema = z
  .object({
    x: z.number().int().min(0),
    y: z.number().int().min(0),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  })
  .strict();

const commitBody = z
  .object({
    originalKey: z.string().min(1),
    croppedKey: z.string().min(1),
    crop: cropSchema,
  })
  .strict();

function profileNotLinked() {
  return new AppError(404, 'MEMBER_PROFILE_NOT_LINKED', '연결된 회원 프로필이 없습니다.');
}

function memberPhotoKeyPrefix(prefixEnv: string, localId: string, memberProfileId: string) {
  return `${prefixEnv}/local/${localId}/member-photos/${memberProfileId}/`;
}

function assertOwnPhotoKey(
  storageKey: string,
  prefixEnv: string,
  localId: string,
  memberProfileId: string,
) {
  const prefix = memberPhotoKeyPrefix(prefixEnv, localId, memberProfileId);
  if (!storageKey.startsWith(prefix)) {
    throw new AppError(403, 'LOCAL_FORBIDDEN', '본인 증명사진 경로만 사용할 수 있습니다.');
  }
}

async function requireLinkedProfile(localId: string, memberProfileId: string) {
  const profile = await prisma.memberProfile.findFirst({
    where: { id: memberProfileId, localId, deletedAt: null },
    select: { id: true },
  });
  if (!profile) {
    throw new AppError(404, 'LOCAL_PROFILE_NOT_FOUND', '회원 프로필을 찾을 수 없습니다.');
  }
  return profile.id;
}

export async function createMemberPhotoUploadUrl(
  localId: string,
  memberProfileId: string,
  userId: string,
  input: z.infer<typeof uploadUrlBody>,
) {
  const decision = validateMemberPhotoUpload(input.mimeType, input.size);
  if (!decision.ok) {
    const code = decision.code === 'UNSUPPORTED_TYPE' ? 'UNSUPPORTED_TYPE' : 'FILE_TOO_LARGE';
    const message =
      decision.code === 'UNSUPPORTED_TYPE'
        ? '지원하지 않는 이미지 형식입니다.'
        : '파일 크기가 허용 범위를 벗어났습니다.';
    throw new AppError(400, code, message);
  }

  assertGatheringStorageConfigured();
  const storage = currentObjectStorage();
  const objectId = randomBytes(16).toString('hex');
  const storageKey = buildLocalMemberPhotoObjectKey({
    prefixEnv: storage.prefixEnv,
    localId,
    memberProfileId,
    objectId,
  });

  const file = await prisma.fileObject.create({
    data: {
      localId,
      storageKey,
      originalName: input.kind === 'original' ? 'photo-original' : 'photo-cropped',
      mimeType: input.mimeType,
      size: input.size,
      status: 'PENDING',
      createdByUserId: userId,
    },
  });

  const target = await storage.presignPut({
    key: storageKey,
    contentType: input.mimeType,
    sizeBytes: input.size,
    expiresInSeconds: SIGNED_URL_TTL_SECONDS,
  });

  return {
    key: storageKey,
    fileObjectId: file.id,
    uploadUrl: target.url,
    expiresAt: target.expiresAt,
    headers: target.headers,
  };
}

async function markFileFailed(fileObjectId: string) {
  await prisma.fileObject.updateMany({
    where: { id: fileObjectId, deletedAt: null, status: 'PENDING' },
    data: { status: 'FAILED' },
  });
}

export async function commitMemberPhoto(
  localId: string,
  memberProfileId: string,
  userId: string,
  body: z.infer<typeof commitBody>,
) {
  const cropCheck = validateMemberPhotoCrop(body.crop);
  if (!cropCheck.ok) {
    throw new AppError(400, 'INVALID_CROP', '크롭 영역 비율이 3:4 가 아닙니다.');
  }

  assertGatheringStorageConfigured();
  const storage = currentObjectStorage();
  assertOwnPhotoKey(body.originalKey, storage.prefixEnv, localId, memberProfileId);
  assertOwnPhotoKey(body.croppedKey, storage.prefixEnv, localId, memberProfileId);

  const pendingRows = await prisma.fileObject.findMany({
    where: {
      storageKey: { in: [body.originalKey, body.croppedKey] },
      localId,
      createdByUserId: userId,
      deletedAt: null,
      status: 'PENDING',
    },
  });
  if (pendingRows.length !== 2) {
    throw new AppError(403, 'LOCAL_FORBIDDEN', '업로드 대기 중인 본인 파일만 확정할 수 있습니다.');
  }

  const byKey = new Map(pendingRows.map((row) => [row.storageKey, row]));
  const originalRow = byKey.get(body.originalKey);
  const croppedRow = byKey.get(body.croppedKey);
  if (!originalRow || !croppedRow) {
    throw new AppError(403, 'LOCAL_FORBIDDEN', '업로드 키가 일치하지 않습니다.');
  }

  for (const row of [originalRow, croppedRow]) {
    if (!isPendingUploadLive(row.createdAt, new Date())) {
      await markFileFailed(row.id);
      throw new AppError(409, 'UPLOAD_EXPIRED', '업로드 확인 시간이 지났습니다. 다시 시도하세요.');
    }
  }

  await assertStoredObject({
    storageKey: body.originalKey,
    mimeType: originalRow.mimeType,
    sizeBytes: originalRow.size,
    fail: () => markFileFailed(originalRow.id),
  });
  await assertStoredObject({
    storageKey: body.croppedKey,
    mimeType: croppedRow.mimeType,
    sizeBytes: croppedRow.size,
    fail: () => markFileFailed(croppedRow.id),
  });

  const committedOriginalId = originalRow.id;
  const committedCroppedId = croppedRow.id;

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.fileObject.updateMany({
      where: {
        id: { in: [committedOriginalId, committedCroppedId] },
        status: 'PENDING',
        deletedAt: null,
      },
      data: { status: 'READY' },
    });
    if (claimed.count !== 2) {
      throw new AppError(409, 'PHOTO_COMMIT_CONFLICT', '이미 처리되었거나 충돌한 업로드입니다.');
    }

    const profileBefore = await tx.memberProfile.findFirstOrThrow({
      where: { id: memberProfileId, localId, deletedAt: null },
      select: {
        photoOriginalFileId: true,
        profileImageFileId: true,
      },
    });

    const committedIds = new Set([committedOriginalId, committedCroppedId]);
    const previousFileIds = [profileBefore.photoOriginalFileId, profileBefore.profileImageFileId].filter(
      (id): id is string => !!id && !committedIds.has(id),
    );

    if (previousFileIds.length > 0) {
      await tx.fileObject.updateMany({
        where: { id: { in: previousFileIds }, deletedAt: null },
        data: { deletedAt: new Date() },
      });
    }
    await tx.memberProfile.update({
      where: { id: memberProfileId },
      data: {
        photoOriginalFileId: committedOriginalId,
        profileImageFileId: committedCroppedId,
        photoCropX: body.crop.x,
        photoCropY: body.crop.y,
        photoCropWidth: body.crop.width,
        photoCropHeight: body.crop.height,
        photoUpdatedAt: new Date(),
      },
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_MEMBER_PHOTO_UPDATED',
        localId,
        actorUserId: userId,
        targetType: 'MemberProfile',
        targetId: memberProfileId,
        metaJson: JSON.stringify({ fields: ['photo'] }),
      },
    });
  });

  return { ok: true as const };
}

export async function deleteMemberPhoto(localId: string, memberProfileId: string, userId: string) {
  const profile = await prisma.memberProfile.findFirst({
    where: { id: memberProfileId, localId, deletedAt: null },
    select: {
      photoOriginalFileId: true,
      profileImageFileId: true,
    },
  });
  if (!profile) throw new AppError(404, 'LOCAL_PROFILE_NOT_FOUND', '회원 프로필을 찾을 수 없습니다.');

  const fileIds = [profile.photoOriginalFileId, profile.profileImageFileId].filter(
    (id): id is string => !!id,
  );

  await prisma.$transaction(async (tx) => {
    if (fileIds.length > 0) {
      await tx.fileObject.updateMany({
        where: { id: { in: fileIds }, deletedAt: null },
        data: { deletedAt: new Date() },
      });
    }
    await tx.memberProfile.update({
      where: { id: memberProfileId },
      data: {
        photoOriginalFileId: null,
        profileImageFileId: null,
        photoCropX: null,
        photoCropY: null,
        photoCropWidth: null,
        photoCropHeight: null,
        photoUpdatedAt: null,
      },
    });
    await tx.auditLog.create({
      data: {
        action: 'LOCAL_MEMBER_PHOTO_REMOVED',
        localId,
        actorUserId: userId,
        targetType: 'MemberProfile',
        targetId: memberProfileId,
        metaJson: JSON.stringify({ fields: ['photo'] }),
      },
    });
  });

  return { ok: true as const };
}

async function resolvePhotoFileId(
  memberProfileId: string,
  localId: string,
  variant: 'original' | 'cropped',
) {
  const profile = await prisma.memberProfile.findFirst({
    where: { id: memberProfileId, localId, deletedAt: null, status: 'ACTIVE' },
    select: {
      photoOriginalFileId: true,
      profileImageFileId: true,
      membership: { select: { userId: true } },
      privacySettings: { select: { fieldKey: true, visibility: true } },
    },
  });
  if (!profile) throw new AppError(404, 'LOCAL_PROFILE_NOT_FOUND', '회원 프로필을 찾을 수 없습니다.');

  const fileId = variant === 'original' ? profile.photoOriginalFileId : profile.profileImageFileId;
  if (!fileId) throw new AppError(404, 'PHOTO_NOT_FOUND', '등록된 사진이 없습니다.');
  return { profile, fileId };
}

export async function getMemberPhotoSignedUrl(
  localId: string,
  memberProfileId: string,
  variant: 'original' | 'cropped',
  viewerUserId: string,
  viewerRole: import('@prisma/client').MembershipRole,
  viewerProfileId: string | null,
  redirect: boolean,
  reply: FastifyReply,
) {
  const { profile, fileId } = await resolvePhotoFileId(memberProfileId, localId, variant);
  const isSelf =
    profile.membership?.userId === viewerUserId || viewerProfileId === memberProfileId;
  const privacyMap = resolvePrivacyMap(profile.privacySettings);

  if (variant === 'original' && !isSelf && !isAdminRole(viewerRole)) {
    throw new AppError(403, 'LOCAL_FORBIDDEN', '원본 사진은 본인과 관리자만 볼 수 있습니다.');
  }

  if (
    variant === 'cropped'
    && !isSelf
    && !isAdminRole(viewerRole)
    && !canViewPrivacyKey('photo', privacyMap, viewerRole, isSelf)
  ) {
    throw new AppError(403, 'LOCAL_FORBIDDEN', '사진을 볼 수 없습니다.');
  }

  const file = await prisma.fileObject.findFirst({
    where: { id: fileId, status: 'READY', deletedAt: null },
  });
  if (!file) throw new AppError(404, 'PHOTO_NOT_FOUND', '등록된 사진이 없습니다.');

  assertGatheringStorageConfigured();
  const target = await currentObjectStorage().presignGet({
    key: file.storageKey,
    expiresInSeconds: SIGNED_URL_TTL_SECONDS,
  });

  if (redirect) {
    return reply.redirect(target.url);
  }
  return { url: target.url, expiresAt: target.expiresAt, mimeType: file.mimeType };
}

export const localMemberPhotoRoutes: FastifyPluginAsync = async (app) => {
  const memberAuth = { preHandler: [app.authenticateGathering, localMemberGuard] };

  app.post<LocalParams>('/api/local/:localId/me/photo/upload-url', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    await requireLinkedProfile(request.params.localId, access.memberProfileId);
    const body = uploadUrlBody.parse(request.body);
    await assertLocalUploadAllowed(request.params.localId, body.size);
    return createMemberPhotoUploadUrl(
      request.params.localId,
      access.memberProfileId,
      access.userId,
      body,
    );
  });

  app.post<LocalParams>('/api/local/:localId/me/photo/commit', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    await requireLinkedProfile(request.params.localId, access.memberProfileId);
    const body = commitBody.parse(request.body);
    return commitMemberPhoto(
      request.params.localId,
      access.memberProfileId,
      access.userId,
      body,
    );
  });

  app.delete<LocalParams>('/api/local/:localId/me/photo', memberAuth, async (request) => {
    const access = request.localAccess!;
    if (!access.memberProfileId) throw profileNotLinked();
    return deleteMemberPhoto(request.params.localId, access.memberProfileId, access.userId);
  });

  app.get<MemberPhotoParams & PhotoGetQuery>(
    '/api/local/:localId/members/:memberProfileId/photo',
    memberAuth,
    async (request, reply) => {
      const access = request.localAccess!;
      const variantRaw = request.query.variant ?? 'cropped';
      if (variantRaw !== 'original' && variantRaw !== 'cropped') {
        throw new AppError(400, 'INVALID_VARIANT', 'variant는 original 또는 cropped 입니다.');
      }
      const redirect = request.headers.accept?.includes('text/html') ?? false;
      return getMemberPhotoSignedUrl(
        request.params.localId,
        request.params.memberProfileId,
        variantRaw,
        access.userId,
        access.role,
        access.memberProfileId,
        redirect,
        reply,
      );
    },
  );
};