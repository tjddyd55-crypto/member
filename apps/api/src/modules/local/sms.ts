import type { FastifyPluginAsync } from 'fastify';
import type { LocalSmsBatchStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { getSmsAdapter, providerStatus } from './sms-adapter.js';
import { classifySmsMessage, estimateSmsCost } from './sms-message.js';
import {
  buildRecipientPlans,
  computeAudienceStats,
  loadConsentMap,
  loadSmsTargetProfiles,
  type SmsTargetType,
} from './sms-target.js';
import { localMemberGuard, localPermissionGuard, type LocalAccess } from './access.js';

type LocalParams = { Params: { localId: string } };
type BatchParams = { Params: { localId: string; batchId: string } };

const targetTypeSchema = z.enum(['ALL', 'YB', 'OB', 'SELECTED']);

const smsBodyObjectSchema = z
  .object({
    body: z.string().trim().min(1).max(2000),
    targetType: targetTypeSchema,
    memberProfileIds: z.array(z.string().min(1)).optional(),
    scheduledAt: z.coerce.date().optional(),
  })
  .strict();

function parseSmsBody(input: unknown) {
  const value = smsBodyObjectSchema.parse(input);
  if (value.targetType === 'SELECTED' && (!value.memberProfileIds || value.memberProfileIds.length === 0)) {
    throw new AppError(400, 'SMS_TARGET_EMPTY', '개별 대상을 선택해 주세요.');
  }
  return value;
}

const consentPutSchema = z
  .object({
    memberProfileId: z.string().min(1),
    consented: z.boolean(),
  })
  .strict();

const myConsentPutSchema = z.object({ consented: z.boolean() }).strict();

const listQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strip();

function batchNotFound() {
  return new AppError(404, 'SMS_BATCH_NOT_FOUND', '문자 기록을 찾을 수 없습니다.');
}

async function auditSms(
  tx: Prisma.TransactionClient,
  action: string,
  localId: string,
  actorUserId: string,
  targetId: string,
  meta: Record<string, unknown>,
) {
  await tx.auditLog.create({
    data: {
      action,
      localId,
      actorUserId,
      targetType: 'LocalSmsBatch',
      targetId,
      metaJson: JSON.stringify(meta),
    },
  });
}

async function buildPreview(localId: string, targetType: SmsTargetType, body: string, memberProfileIds?: string[]) {
  const adapter = getSmsAdapter();
  const targets = await loadSmsTargetProfiles(localId, targetType, memberProfileIds);
  const consentMap = await loadConsentMap(
    localId,
    targets.map((t) => t.id),
  );
  const stats = computeAudienceStats(targets, consentMap);
  const message = classifySmsMessage(body);
  const cost = estimateSmsCost(stats.deliverableCount, message.messageKind);

  return {
    targetCount: stats.targetCount,
    consentedCount: stats.consentedCount,
    excludedNoConsentCount: stats.excludedNoConsentCount,
    excludedNoPhoneCount: stats.excludedNoPhoneCount,
    deliverableCount: stats.deliverableCount,
    estimatedCostKrw: cost.estimatedCostKrw,
    costNote: cost.costNote,
    charCount: message.charCount,
    byteCount: message.byteCount,
    messageKind: message.messageKind,
    providerStatus: providerStatus(adapter),
  };
}

async function requireMemberProfileId(access: LocalAccess): Promise<string> {
  if (!access.memberProfileId) {
    throw new AppError(403, 'LOCAL_PROFILE_REQUIRED', '연결된 회원 프로필이 필요합니다.');
  }
  const profile = await prisma.memberProfile.findFirst({
    where: { id: access.memberProfileId, localId: access.localId, deletedAt: null },
    select: { id: true },
  });
  if (!profile) throw new AppError(403, 'LOCAL_PROFILE_REQUIRED', '연결된 회원 프로필이 필요합니다.');
  return profile.id;
}

export const localSmsRoutes: FastifyPluginAsync = async (app) => {
  const manage = { preHandler: [app.authenticateGathering, localPermissionGuard('sms.manage')] };
  const member = { preHandler: [app.authenticateGathering, localMemberGuard] };
  const base = '/api/local/:localId/sms';

  app.post<LocalParams>(`${base}/preview`, manage, async (request) => {
    const { localId } = request.localAccess!;
    const body = parseSmsBody(request.body);
    return buildPreview(localId, body.targetType, body.body, body.memberProfileIds);
  });

  app.post<LocalParams>(`${base}/batches`, manage, async (request) => {
    const access = request.localAccess!;
    const input = parseSmsBody(request.body);
    const adapter = getSmsAdapter();
    const targets = await loadSmsTargetProfiles(
      access.localId,
      input.targetType,
      input.memberProfileIds,
    );
    const consentMap = await loadConsentMap(
      access.localId,
      targets.map((t) => t.id),
    );
    const stats = computeAudienceStats(targets, consentMap);
    const message = classifySmsMessage(input.body);
    const cost = estimateSmsCost(stats.deliverableCount, message.messageKind);
    const batchStatus: LocalSmsBatchStatus = adapter.enabled ? 'MOCK_RECORDED' : 'DISABLED';
    const plans = buildRecipientPlans(targets, consentMap);

    const deliverableIds = plans.filter((p) => p.status === 'MOCK_SENT').map((p) => p.memberProfileId);

    const batch = await prisma.$transaction(async (tx) => {
      const created = await tx.localSmsBatch.create({
        data: {
          localId: access.localId,
          createdByUserId: access.userId,
          body: input.body,
          targetType: input.targetType,
          status: batchStatus,
          recipientCount: stats.targetCount,
          excludedNoConsentCount: stats.excludedNoConsentCount,
          excludedNoPhoneCount: stats.excludedNoPhoneCount,
          estimatedCostKrw: cost.estimatedCostKrw,
          scheduledAt: input.scheduledAt ?? null,
          recipients: {
            create: plans.map((plan) => ({
              memberProfileId: plan.memberProfileId,
              status: plan.status,
            })),
          },
        },
        select: { id: true, status: true, createdAt: true },
      });

      if (adapter.enabled && deliverableIds.length > 0) {
        await adapter.send({
          localId: access.localId,
          batchId: created.id,
          body: input.body,
          memberProfileIds: deliverableIds,
        });
      }

      await auditSms(tx, 'LOCAL_SMS_BATCH_RECORDED', access.localId, access.userId, created.id, {
        id: created.id,
        recipientCount: stats.targetCount,
        deliverableCount: stats.deliverableCount,
      });

      return created;
    });

    return {
      batch: {
        id: batch.id,
        status: batch.status,
        createdAt: batch.createdAt.toISOString(),
        recipientCount: stats.targetCount,
        excludedNoConsentCount: stats.excludedNoConsentCount,
        excludedNoPhoneCount: stats.excludedNoPhoneCount,
        estimatedCostKrw: cost.estimatedCostKrw,
        costNote: cost.costNote,
        messageKind: message.messageKind,
        providerStatus: providerStatus(adapter),
      },
      deliveryDisabledNotice: '실제 발송은 비활성 상태입니다.',
    };
  });

  app.get<LocalParams>(`${base}/batches`, manage, async (request) => {
    const { localId } = request.localAccess!;
    const query = listQuerySchema.parse(request.query);
    const items = await prisma.localSmsBatch.findMany({
      where: { localId },
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      select: {
        id: true,
        body: true,
        targetType: true,
        status: true,
        recipientCount: true,
        excludedNoConsentCount: true,
        excludedNoPhoneCount: true,
        estimatedCostKrw: true,
        scheduledAt: true,
        createdAt: true,
      },
    });
    return {
      items: items.map((row) => ({
        ...row,
        scheduledAt: row.scheduledAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  });

  app.get<BatchParams>(`${base}/batches/:batchId`, manage, async (request) => {
    const { localId } = request.localAccess!;
    const batch = await prisma.localSmsBatch.findFirst({
      where: { id: request.params.batchId, localId },
      select: {
        id: true,
        body: true,
        targetType: true,
        status: true,
        recipientCount: true,
        excludedNoConsentCount: true,
        excludedNoPhoneCount: true,
        estimatedCostKrw: true,
        scheduledAt: true,
        createdAt: true,
        recipients: {
          select: {
            id: true,
            status: true,
            createdAt: true,
            memberProfile: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!batch) throw batchNotFound();

    return {
      batch: {
        id: batch.id,
        body: batch.body,
        targetType: batch.targetType,
        status: batch.status,
        recipientCount: batch.recipientCount,
        excludedNoConsentCount: batch.excludedNoConsentCount,
        excludedNoPhoneCount: batch.excludedNoPhoneCount,
        estimatedCostKrw: batch.estimatedCostKrw,
        scheduledAt: batch.scheduledAt?.toISOString() ?? null,
        createdAt: batch.createdAt.toISOString(),
        recipients: batch.recipients.map((row) => ({
          id: row.id,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
          memberProfileId: row.memberProfile.id,
          memberName: row.memberProfile.name,
        })),
      },
    };
  });

  app.get<LocalParams>(`${base}/consents`, manage, async (request) => {
    const { localId } = request.localAccess!;
    const profiles = await prisma.memberProfile.findMany({
      where: { localId, deletedAt: null, status: 'ACTIVE', membership: { is: { status: 'ACTIVE' } } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    const consentMap = await loadConsentMap(
      localId,
      profiles.map((p) => p.id),
    );
    return {
      items: profiles.map((profile) => ({
        memberProfileId: profile.id,
        memberName: profile.name,
        consented: consentMap.get(profile.id) === true,
      })),
    };
  });

  app.put<LocalParams>(`${base}/consents`, manage, async (request) => {
    const access = request.localAccess!;
    const body = consentPutSchema.parse(request.body);
    const profile = await prisma.memberProfile.findFirst({
      where: {
        id: body.memberProfileId,
        localId: access.localId,
        deletedAt: null,
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    if (!profile) {
      throw new AppError(404, 'MEMBER_PROFILE_NOT_FOUND', '회원을 찾을 수 없습니다.');
    }

    const row = await prisma.$transaction(async (tx) => {
      const updated = await tx.localSmsConsent.upsert({
        where: { localId_memberProfileId: { localId: access.localId, memberProfileId: body.memberProfileId } },
        create: {
          localId: access.localId,
          memberProfileId: body.memberProfileId,
          consented: body.consented,
          updatedByUserId: access.userId,
        },
        update: {
          consented: body.consented,
          updatedByUserId: access.userId,
        },
        select: { memberProfileId: true, consented: true, updatedAt: true },
      });
      await tx.auditLog.create({
        data: {
          action: 'LOCAL_SMS_CONSENT_UPDATED',
          localId: access.localId,
          actorUserId: access.userId,
          targetType: 'LocalSmsConsent',
          targetId: updated.memberProfileId,
          metaJson: JSON.stringify({ id: updated.memberProfileId }),
        },
      });
      return updated;
    });

    return {
      memberProfileId: row.memberProfileId,
      consented: row.consented,
      updatedAt: row.updatedAt.toISOString(),
    };
  });

  app.get<LocalParams>(`${base}/my-consent`, member, async (request) => {
    const access = request.localAccess!;
    const memberProfileId = await requireMemberProfileId(access);
    const row = await prisma.localSmsConsent.findUnique({
      where: { localId_memberProfileId: { localId: access.localId, memberProfileId } },
      select: { consented: true, updatedAt: true },
    });
    return {
      consented: row?.consented === true,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  });

  app.put<LocalParams>(`${base}/my-consent`, member, async (request) => {
    const access = request.localAccess!;
    const body = myConsentPutSchema.parse(request.body);
    const memberProfileId = await requireMemberProfileId(access);

    const row = await prisma.$transaction(async (tx) => {
      const updated = await tx.localSmsConsent.upsert({
        where: { localId_memberProfileId: { localId: access.localId, memberProfileId } },
        create: {
          localId: access.localId,
          memberProfileId,
          consented: body.consented,
          updatedByUserId: access.userId,
        },
        update: {
          consented: body.consented,
          updatedByUserId: access.userId,
        },
        select: { consented: true, updatedAt: true },
      });
      await tx.auditLog.create({
        data: {
          action: 'LOCAL_SMS_MY_CONSENT_UPDATED',
          localId: access.localId,
          actorUserId: access.userId,
          targetType: 'LocalSmsConsent',
          targetId: memberProfileId,
          metaJson: JSON.stringify({ id: memberProfileId }),
        },
      });
      return updated;
    });

    return {
      consented: row.consented,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
};