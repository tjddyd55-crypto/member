import { randomBytes } from 'node:crypto';
import {
  SIGNED_URL_TTL_SECONDS,
  canDeleteStoredObject,
  evaluateUpload,
  isPendingUploadLive,
  validateReceiptUpload,
} from '@member/gathering-domain';
import { AppError } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { assertPermission, requireGroupMember } from '../access.js';
import { writeGatheringAudit } from '../audit.js';
import { GatheringAuditAction } from '../constants.js';
import { assertStoredObject } from '../storage/confirm.js';
import { buildGatheringSponsorshipKey, currentObjectStorage } from '../storage/r2.js';
import { loadBillableUsage, loadGroupQuotaBytes } from '../storage/usage.js';
import { assertGatheringWritable } from '../entitlement.js';
import { lockGroup } from '../locks.js';
import { lockOpenYearById } from './years.js';

type AttachmentItem = { mimeType: string; sizeBytes: number; originalName?: string };

export async function createSponsorshipAttachmentUploads(
  userId: string,
  groupId: string,
  sponsorshipId: string,
  items: AttachmentItem[],
) {
  const access = await requireGroupMember(userId, groupId);
  assertPermission(access, 'RECEIPT_WRITE');
  const prepared = items.map(prepareAttachment);
  const storage = currentObjectStorage();
  const reserved = await prisma.$transaction((tx) =>
    reserveAttachments(tx, access.userId, groupId, sponsorshipId, prepared, storage.prefixEnv),
  );
  return signAttachments(reserved, storage);
}

export async function completeSponsorshipAttachmentUpload(
  userId: string,
  groupId: string,
  sponsorshipId: string,
  attachmentId: string,
  sizeBytes: number,
) {
  const access = await requireGroupMember(userId, groupId);
  assertPermission(access, 'RECEIPT_WRITE');
  await assertGatheringWritable(prisma, groupId);
  const attachment = await requireOwnAttachment(userId, groupId, sponsorshipId, attachmentId);
  if (attachment.status === 'READY') return presentAttachment(attachment);
  if (attachment.status === 'FAILED' || attachment.deletedAt) {
    throw new AppError(409, 'UPLOAD_FAILED', '이 업로드는 이미 종료되었습니다.');
  }
  await prisma.$transaction((tx) => lockOpenYearById(tx, groupId, attachment.financeYearId));
  await assertPending(attachment.id, attachment.createdAt, attachment.sizeBytes, sizeBytes);
  await assertStoredObject({
    storageKey: attachment.storageKey,
    mimeType: attachment.mimeType,
    sizeBytes,
    fail: () => failAttachment(attachment.id),
  });
  const ready = await prisma.$transaction(async (tx) => {
    await lockOpenYearById(tx, groupId, attachment.financeYearId);
    const current = await tx.gatheringSponsorshipAttachment.findUniqueOrThrow({ where: { id: attachment.id } });
    if (current.deletedAt || current.status === 'FAILED') {
      throw new AppError(409, 'UPLOAD_FAILED', '이 업로드는 이미 종료되었습니다.');
    }
    if (current.status === 'READY') return current;
    const updated = await tx.gatheringSponsorshipAttachment.update({
      where: { id: attachment.id },
      data: { status: 'READY', sizeBytes: BigInt(sizeBytes) },
    });
    await writeGatheringAudit(tx, {
      groupId,
      actorUserId: access.userId,
      action: GatheringAuditAction.SPONSORSHIP_ATTACHMENT_ADDED,
      targetType: 'GatheringSponsorshipAttachment',
      targetId: updated.id,
    });
    return updated;
  });
  return presentAttachment(ready);
}

export async function downloadSponsorshipAttachment(
  userId: string,
  groupId: string,
  sponsorshipId: string,
  attachmentId: string,
) {
  await requireGroupMember(userId, groupId, 'read');
  const sponsorship = await prisma.gatheringSponsorship.findFirst({
    where: { id: sponsorshipId, groupId, deletedAt: null },
    select: { id: true },
  });
  if (!sponsorship) throw new AppError(404, 'SPONSORSHIP_NOT_FOUND', '찬조·협찬 기록을 찾을 수 없습니다.');
  const attachment = await prisma.gatheringSponsorshipAttachment.findFirst({
    where: {
      id: attachmentId,
      groupId,
      sponsorshipId,
      status: 'READY',
      deletedAt: null,
    },
  });
  if (!attachment) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', '증빙 파일을 찾을 수 없습니다.');
  const target = await currentObjectStorage().presignGet({
    key: attachment.storageKey,
    expiresInSeconds: SIGNED_URL_TTL_SECONDS,
  });
  return { url: target.url, expiresAt: target.expiresAt, mimeType: attachment.mimeType };
}

export async function deleteSponsorshipAttachment(
  userId: string,
  groupId: string,
  sponsorshipId: string,
  attachmentId: string,
) {
  const access = await requireGroupMember(userId, groupId);
  assertPermission(access, 'RECEIPT_WRITE');
  const storageKey = await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    await assertGatheringWritable(tx, groupId);
    const sponsorship = await tx.gatheringSponsorship.findFirst({
      where: { id: sponsorshipId, groupId, deletedAt: null },
      include: { financeYear: true },
    });
    if (!sponsorship) throw new AppError(404, 'SPONSORSHIP_NOT_FOUND', '찬조·협찬 기록을 찾을 수 없습니다.');
    await lockOpenYearById(tx, groupId, sponsorship.financeYearId);
    const attachment = await tx.gatheringSponsorshipAttachment.findFirst({
      where: { id: attachmentId, groupId, sponsorshipId, deletedAt: null, status: { in: ['PENDING', 'READY'] } },
    });
    if (!attachment) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', '증빙 파일을 찾을 수 없습니다.');
    const actor = access.permissions.includes('RECEIPT_WRITE') ? 'TREASURER' : 'OTHER';
    if (
      !canDeleteStoredObject({
        kind: 'RECEIPT',
        financeYearClosed: sponsorship.financeYear.status === 'CLOSED',
        actor,
      })
    ) {
      throw new AppError(403, 'FORBIDDEN', '이 증빙을 삭제할 권한이 없습니다.');
    }
    await tx.gatheringSponsorshipAttachment.update({
      where: { id: attachment.id },
      data: { status: 'DELETED', deletedAt: new Date() },
    });
    await writeGatheringAudit(tx, {
      groupId,
      actorUserId: access.userId,
      action: GatheringAuditAction.SPONSORSHIP_ATTACHMENT_REMOVED,
      targetType: 'GatheringSponsorshipAttachment',
      targetId: attachment.id,
    });
    return attachment.storageKey;
  });
  await currentObjectStorage().remove(storageKey);
  return { ok: true as const };
}

function prepareAttachment(item: AttachmentItem) {
  const decision = validateReceiptUpload(item);
  if (!decision.ok) {
    const message =
      decision.code === 'FILE_TOO_LARGE'
        ? '증빙 파일 크기 제한을 넘었습니다.'
        : '증빙은 이미지 또는 PDF만 올릴 수 있습니다.';
    throw new AppError(400, decision.code, message);
  }
  return item;
}

async function reserveAttachments(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  userId: string,
  groupId: string,
  sponsorshipId: string,
  items: AttachmentItem[],
  prefixEnv: string,
) {
  await lockGroup(tx, groupId);
  await assertGatheringWritable(tx, groupId);
  const sponsorship = await tx.gatheringSponsorship.findFirst({
    where: { id: sponsorshipId, groupId, deletedAt: null },
    select: { id: true, financeYearId: true },
  });
  if (!sponsorship) throw new AppError(404, 'SPONSORSHIP_NOT_FOUND', '찬조·협찬 기록을 찾을 수 없습니다.');
  await lockOpenYearById(tx, groupId, sponsorship.financeYearId);
  const usage = await loadBillableUsage(tx, groupId, new Date());
  const decision = evaluateUpload({
    usage,
    kind: 'RECEIPT',
    additionalBytes: items.reduce((sum, item) => sum + item.sizeBytes, 0),
    quotaBytes: await loadGroupQuotaBytes(tx, groupId),
  });
  if (!decision.allowed) {
    throw new AppError(409, 'QUOTA_EXCEEDED', '모임 저장 공간 50GB를 초과해 올릴 수 없습니다.');
  }
  const reserved = [];
  for (const item of items) {
    const objectId = randomBytes(16).toString('hex');
    const storageKey = buildGatheringSponsorshipKey({
      prefixEnv,
      groupId,
      financeYearId: sponsorship.financeYearId,
      sponsorshipId: sponsorship.id,
      objectId,
    });
    const created = await tx.gatheringSponsorshipAttachment.create({
      data: {
        groupId,
        sponsorshipId: sponsorship.id,
        financeYearId: sponsorship.financeYearId,
        storageKey,
        originalName: item.originalName ?? null,
        mimeType: item.mimeType,
        sizeBytes: BigInt(item.sizeBytes),
        status: 'PENDING',
        uploadedByUserId: userId,
      },
    });
    reserved.push({
      id: created.id,
      mimeType: created.mimeType,
      storageKey,
      sizeBytes: item.sizeBytes,
    });
  }
  return reserved;
}

async function signAttachments(
  reserved: Array<{ id: string; mimeType: string; storageKey: string; sizeBytes: number }>,
  storage: ReturnType<typeof currentObjectStorage>,
) {
  try {
    const items = [];
    for (const row of reserved) {
      const target = await storage.presignPut({
        key: row.storageKey,
        contentType: row.mimeType,
        sizeBytes: row.sizeBytes,
        expiresInSeconds: SIGNED_URL_TTL_SECONDS,
      });
      items.push({
        id: row.id,
        uploadUrl: target.url,
        expiresAt: target.expiresAt,
        headers: target.headers,
      });
    }
    return { items };
  } catch (error) {
    for (const row of reserved) {
      try {
        await failAttachment(row.id);
      } catch (failure) {
        if (!(failure instanceof AppError && failure.code === 'FINANCE_YEAR_CLOSED')) throw failure;
      }
    }
    throw error;
  }
}

async function requireOwnAttachment(
  userId: string,
  groupId: string,
  sponsorshipId: string,
  attachmentId: string,
) {
  const attachment = await prisma.gatheringSponsorshipAttachment.findFirst({
    where: { id: attachmentId, groupId, sponsorshipId, deletedAt: null },
  });
  if (!attachment) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', '증빙 파일을 찾을 수 없습니다.');
  if (attachment.uploadedByUserId !== userId) {
    throw new AppError(403, 'FORBIDDEN', '올린 사람만 업로드를 확정할 수 있습니다.');
  }
  return attachment;
}

async function assertPending(id: string, createdAt: Date, reserved: bigint, sizeBytes: number) {
  if (!isPendingUploadLive(createdAt, new Date())) {
    await failAttachment(id);
    throw new AppError(409, 'UPLOAD_EXPIRED', '업로드 확인 시간이 지났습니다. 다시 시도하세요.');
  }
  if (Number(reserved) !== sizeBytes) {
    throw new AppError(409, 'SIZE_MISMATCH', '올린 파일 크기가 예약한 크기와 다릅니다.');
  }
}

async function failAttachment(id: string) {
  await prisma.$transaction(async (tx) => {
    const attachment = await tx.gatheringSponsorshipAttachment.findUniqueOrThrow({ where: { id } });
    await lockOpenYearById(tx, attachment.groupId, attachment.financeYearId);
    await tx.gatheringSponsorshipAttachment.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'FAILED' },
    });
  });
}

function presentAttachment(row: {
  id: string;
  mimeType: string;
  sizeBytes: bigint;
  originalName: string | null;
  createdAt: Date;
}) {
  return {
    id: row.id,
    mimeType: row.mimeType,
    sizeBytes: Number(row.sizeBytes),
    originalName: row.originalName,
    createdAt: row.createdAt.toISOString(),
  };
}