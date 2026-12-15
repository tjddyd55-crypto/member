import type { Prisma, PrismaClient } from '@prisma/client';
import { ORGANIZATION_PLAN_POLICY, UPLOAD_INTENT_TTL_MS, formalTermExpiry } from '@member/gathering-domain';
import { AppError } from  '../../lib/errors.js';
import { prisma } from  '../../lib/prisma.js';

type Db = Prisma.TransactionClient | PrismaClient;

export type LocalSubscriptionStatusView = 'UNSET' | 'SCHEDULED' | 'ACTIVE' | 'EXPIRED' | 'REVOKED';

/** 로컬 단체의 저장 사용량: 해당 로컬 FileObject(자료실·사진·정관 등) READY + 유효한 PENDING. */
export async function loadLocalUsedBytes(db: Db, localId: string, now: Date) {
  const pendingSince = new Date(now.getTime() - UPLOAD_INTENT_TTL_MS);
  const agg = await db.fileObject.aggregate({
    where: {
      localId,
      deletedAt: null,
      OR: [{ status: 'READY' }, { status: 'PENDING', createdAt: { gte: pendingSince } }],
    },
    _sum: { size: true },
  });
  return Number(agg._sum.size ?? 0);
}

export async function readLocalSubscription(localId: string, now = new Date()) {
  const rows = await prisma.localSubscription.findMany({ where: { localId }, orderBy: { createdAt: 'desc' } });
  const covering = rows.find(
    (r) => r.status === 'ACTIVE' && r.startsAt && r.expiresAt && r.startsAt <= now && r.expiresAt > now,
  );
  const latest = rows[0];
  let status: LocalSubscriptionStatusView;
  if (rows.length === 0) status = 'UNSET';
  else if (covering) status = 'ACTIVE';
  else if (latest!.status === 'REVOKED') status = 'REVOKED';
  else if (latest!.status === 'ACTIVE' && latest!.startsAt && latest!.startsAt > now) status = 'SCHEDULED';
  else status = 'EXPIRED';
  // 기록이 없는 기존 로컬(UNSET)과 미래 시작(SCHEDULED)은 기존 동작을 유지한다.
  const writable = status === 'UNSET' || status === 'ACTIVE' || status === 'SCHEDULED';
  const quotaBytes = Number((covering ?? latest)?.storageQuotaBytes ?? ORGANIZATION_PLAN_POLICY.storageQuotaBytes);
  const usedBytes = await loadLocalUsedBytes(prisma, localId, now);
  const shown = covering ?? latest;
  return {
    status,
    source: shown?.source ?? null,
    startsAt: shown?.startsAt?.toISOString() ?? null,
    expiresAt: shown?.expiresAt?.toISOString() ?? null,
    quotaBytes,
    usedBytes,
    remainingBytes: Math.max(0, quotaBytes - usedBytes),
    overQuota: usedBytes >= quotaBytes,
    uploadsAllowed: writable && usedBytes < quotaBytes,
    writeBlockedReason: !writable ? status : usedBytes >= quotaBytes ? 'QUOTA_EXCEEDED' : null,
    policy: ORGANIZATION_PLAN_POLICY,
  };
}

export type LocalGrantInput = {
  source: 'PAID' | 'COMPLIMENTARY';
  idempotencyKey: string;
  note?: string;
  startsAt?: string;
};

/** 운영자 수동 부여(입금 확인 후). 실제 결제 연동 아님. */
export async function grantLocalSubscription(actorUserId: string, localId: string, input: LocalGrantInput) {
  const local = await prisma.local.findUnique({ where: { id: localId }, select: { id: true } });
  if (!local) throw new AppError(404, 'LOCAL_NOT_FOUND', '로컬을 찾을 수 없습니다.');
  const startsAt = input.startsAt ? new Date(input.startsAt) : new Date();
  if (Number.isNaN(startsAt.getTime())) throw new AppError(400, 'INVALID_DATE', '시작 시각이 올바르지 않습니다.');
  const row = await prisma.$transaction(async (tx) => {
    const replay = await tx.localSubscription.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (replay) {
      if (replay.localId !== localId) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', '같은 키를 다른 로컬에 쓸 수 없습니다.');
      return replay;
    }
    const now = new Date();
    const previous = await tx.localSubscription.findFirst({
      where: { localId, status: 'ACTIVE' },
      orderBy: { expiresAt: 'desc' },
    });
    const stillCovers = Boolean(previous?.expiresAt && previous.expiresAt > now);
    if (previous && !(startsAt > now && stillCovers)) {
      await tx.localSubscription.update({ where: { id: previous.id }, data: { status: 'EXPIRED' } });
    }
    return tx.localSubscription.create({
      data: {
        localId,
        status: 'ACTIVE',
        source: input.source,
        approvedByUserId: actorUserId,
        approvedAt: now,
        startsAt,
        expiresAt: formalTermExpiry(startsAt, stillCovers ? previous?.expiresAt ?? null : null, now),
        storageQuotaBytes: BigInt(ORGANIZATION_PLAN_POLICY.storageQuotaBytes),
        note: input.note ?? null,
        idempotencyKey: input.idempotencyKey,
      },
    });
  });
  return {
    id: row.id,
    localId: row.localId,
    status: row.status,
    source: row.source,
    startsAt: row.startsAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    annualFeeWon: ORGANIZATION_PLAN_POLICY.annualFeeWon,
  };
}

const BLOCK_MESSAGE: Record<string, string> = {
  EXPIRED: '로컬 이용 기간이 끝나 새 파일을 올릴 수 없습니다. 기존 자료는 볼 수 있습니다.',
  REVOKED: '로컬 이용권이 정지되어 새 파일을 올릴 수 없습니다. 기존 자료는 볼 수 있습니다.',
  QUOTA_EXCEEDED: '저장공간(50GB)이 부족해 새 파일을 올릴 수 없습니다. 기존 자료는 볼 수 있습니다.',
};

/** STEP15: 새 업로드 전에 로컬 이용권·용량을 확인한다. 기록 없는 기존 로컬(UNSET)은 기간으로 막지 않는다. 읽기·삭제는 막지 않는다. */
export async function assertLocalUploadAllowed(localId: string, additionalBytes: number, now = new Date()) {
  const view = await readLocalSubscription(localId, now);
  let reason: string | null = null;
  if (view.status === 'EXPIRED' || view.status === 'REVOKED') reason = view.status;
  else if (view.usedBytes + Math.max(0, additionalBytes) > view.quotaBytes) reason = 'QUOTA_EXCEEDED';
  if (reason) throw new AppError(409, reason === 'QUOTA_EXCEEDED' ? 'QUOTA_EXCEEDED' : reason === 'REVOKED' ? 'SUSPENDED' : 'ENTITLEMENT_REQUIRED', BLOCK_MESSAGE[reason] ?? '새 파일을 올릴 수 없습니다.');
}
