import type { Prisma, PrismaClient } from '@prisma/client';
import { STORAGE_QUOTA_BYTES, UPLOAD_INTENT_TTL_MS, type StorageUsage } from '@member/gathering-domain';

type UsageDb = Prisma.TransactionClient | PrismaClient;

export async function loadBillableUsage(db: UsageDb, groupId: string, now: Date): Promise<StorageUsage> {
  const pendingSince = new Date(now.getTime() - UPLOAD_INTENT_TTL_MS);
  const [media, receipts, documents, invitationRow] = await Promise.all([
    sumBytes(db, 'media', groupId, pendingSince),
    sumBytes(db, 'receipt', groupId, pendingSince),
    sumBytes(db, 'document', groupId, pendingSince),
    db.gatheringInvitationStorageReport.findUnique({ where: { groupId }, select: { bytes: true } }),
  ]);
  const invitationBytes = invitationRow ? Number(invitationRow.bytes) : 0;
  return { mediaBytes: media, receiptBytes: receipts, otherBytes: documents + invitationBytes };
}

export async function loadGroupQuotaBytes(db: UsageDb, groupId: string, now = new Date()) {
  const covering = await db.gatheringSubscription.findFirst({
    where: { groupId, status: 'ACTIVE', startsAt: { lte: now }, expiresAt: { gt: now } },
    orderBy: { expiresAt: 'desc' },
    select: { storageQuotaBytes: true },
  });
  if (covering) return Number(covering.storageQuotaBytes);
  const latest = await db.gatheringSubscription.findFirst({
    where: { groupId, startsAt: { lte: now } },
    orderBy: { createdAt: 'desc' },
    select: { storageQuotaBytes: true },
  });
  return latest ? Number(latest.storageQuotaBytes) : STORAGE_QUOTA_BYTES;
}

export async function isSubscriptionActive(db: UsageDb, groupId: string, now: Date) {
  const row = await db.gatheringSubscription.findFirst({
    where: {
      groupId,
      status: 'ACTIVE',
      startsAt: { lte: now },
      expiresAt: { gt: now },
    },
    select: { id: true },
  });
  return row !== null;
}

async function sumBytes(db: UsageDb, kind: 'media' | 'receipt' | 'document', groupId: string, pendingSince: Date) {
  const where = {
    groupId,
    deletedAt: null,
    OR: [{ status: 'READY' as const }, { status: 'PENDING' as const, createdAt: { gte: pendingSince } }],
  };
  if (kind === 'media') {
    const aggregate = await db.gatheringMediaAsset.aggregate({ where, _sum: { sizeBytes: true } });
    return Number(aggregate._sum.sizeBytes ?? 0n);
  }
  if (kind === 'document') {
    const aggregate = await db.gatheringDocument.aggregate({ where, _sum: { sizeBytes: true } });
    return Number(aggregate._sum.sizeBytes ?? 0n);
  }
  const [receipts, attachments] = await Promise.all([
    db.gatheringReceiptAsset.aggregate({ where, _sum: { sizeBytes: true } }),
    db.gatheringSponsorshipAttachment.aggregate({ where, _sum: { sizeBytes: true } }),
  ]);
  return Number(receipts._sum.sizeBytes ?? 0n) + Number(attachments._sum.sizeBytes ?? 0n);
}
