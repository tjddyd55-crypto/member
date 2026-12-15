import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../services/auth-service.js';

const fixtureId = randomUUID();
const operatorSecret = process.env.GATHERING_OPERATOR_SECRET || 'test-operator-secret-not-for-prod';
const password = 'LocalFixturePassw0rd!';
const userIds: string[] = [];
let app: FastifyInstance;
let districtId = '';
let localId = '';
let otherLocalId = '';
let memberHeaders: Record<string, string>;
let outsiderHeaders: Record<string, string>;

async function login() {
  const phone = `010000${randomInt(10000, 100000)}`;
  const user = await prisma.user.create({
    data: { phone, passwordHash: await hashPassword(password), gatheringProfile: { create: { displayName: '가상 이용권 테스트', directoryConsentAt: new Date() } } },
    select: { id: true },
  });
  userIds.push(user.id);
  const res = await app.inject({ method: 'POST', url: '/api/gathering/auth/login', payload: { phone, password } });
  return { authorization: `Bearer ${res.json().tokens.accessToken}` };
}

const read = (id = localId, headers = memberHeaders) => app.inject({ method: 'GET', url: `/api/local/${id}/subscription`, headers });
const grant = (payload: object, secret: string | undefined = operatorSecret, id = localId) =>
  app.inject({
    method: 'POST',
    url: `/api/local/admin/${id}/subscription`,
    headers: { ...memberHeaders, ...(secret ? { 'x-gathering-operator-secret': secret } : {}) },
    payload,
  });

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixtureId, name: '가상 지구' } })).id;
  for (const s of ['a', 'b']) {
    const code = `${fixtureId}-${s}`;
    const l = await prisma.local.create({ data: { districtId, name: `가상 로컬 ${s}`, code, slug: code, serviceEnabled: true } });
    if (s === 'a') localId = l.id;
    else otherLocalId = l.id;
  }
  memberHeaders = await login();
  outsiderHeaders = await login();
  await prisma.localMembership.create({ data: { userId: userIds[0], localId, status: 'ACTIVE' } });
});

afterAll(async () => {
  await app?.close();
  await prisma.localSubscription.deleteMany({ where: { localId: { in: [localId, otherLocalId] } } });
  await prisma.fileObject.deleteMany({ where: { localId: { in: [localId, otherLocalId] } } });
  await prisma.localMembership.deleteMany({ where: { localId: { in: [localId, otherLocalId] } } });
  await prisma.gatheringSession.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.local.deleteMany({ where: { id: { in: [localId, otherLocalId] } } });
  await prisma.district.deleteMany({ where: { id: districtId } });
  await prisma.$disconnect();
});

const uploadLibrary = () =>
  app.inject({
    method: 'POST',
    url: `/api/local/${localId}/library/files/upload-url`,
    headers: memberHeaders,
    payload: { name: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1000 },
  });

describe('STEP15 로컬 이용권·저장공간', () => {
  it('기록 없는 기존 로컬은 UNSET·제한 없음, 정책 60,000원·50GB·초대장 무료·문자 별도', async () => {
    const res = await read();
    expect(res.statusCode).toBe(200);
    const b = res.json();
    expect(b.status).toBe('UNSET');
    expect(b.uploadsAllowed).toBe(true);
    expect(b.quotaBytes).toBe(50_000_000_000);
    expect(b.policy).toEqual({ annualFeeWon: 60_000, storageQuotaBytes: 50_000_000_000, invitationFree: true, smsBilledSeparately: true });
  });

  it('다른 로컬 회원은 조회 불가', async () => {
    expect((await read(localId, outsiderHeaders)).statusCode).toBe(403);
  });

  it('운영자 비밀 없이는 부여 불가', async () => {
    expect((await grant({ source: 'PAID', idempotencyKey: 'nokey-0001' }, 'wrong-secret')).statusCode).toBe(404);
  });

  it('부여하면 ACTIVE·1년, 같은 키 재요청은 멱등', async () => {
    const first = await grant({ source: 'PAID', idempotencyKey: `k-${fixtureId}-1` });
    expect(first.statusCode).toBe(200);
    const again = await grant({ source: 'PAID', idempotencyKey: `k-${fixtureId}-1` });
    expect(again.json().id).toBe(first.json().id);
    expect(await prisma.localSubscription.count({ where: { localId } })).toBe(1);
    const b = (await read()).json();
    expect(b.status).toBe('ACTIVE');
    const years = new Date(b.expiresAt).getUTCFullYear() - new Date(b.startsAt).getUTCFullYear();
    expect(years).toBe(1);
  });

  it('만료되면 EXPIRED·업로드 불가 표시', async () => {
    await prisma.localSubscription.updateMany({ where: { localId }, data: { startsAt: new Date('2024-01-01'), expiresAt: new Date('2025-01-01') } });
    const b = (await read()).json();
    expect(b.status).toBe('EXPIRED');
    expect(b.uploadsAllowed).toBe(false);
    expect(b.writeBlockedReason).toBe('EXPIRED');
  });

  it('용량 한도 초과 표시', async () => {
    await prisma.localSubscription.updateMany({ where: { localId }, data: { startsAt: new Date(), expiresAt: new Date(Date.now() + 86400_000), status: 'ACTIVE' } });
    await prisma.fileObject.create({
      data: { localId, storageKey: `test/${fixtureId}`, originalName: 'big', mimeType: 'application/pdf', size: 2_000_000_000, status: 'READY' },
    });
    await prisma.localSubscription.updateMany({ where: { localId }, data: { storageQuotaBytes: 1_000_000_000n } });
    const b = (await read()).json();
    expect(b.usedBytes).toBe(2_000_000_000);
    expect(b.overQuota).toBe(true);
    expect(b.uploadsAllowed).toBe(false);
    expect(b.writeBlockedReason).toBe('QUOTA_EXCEEDED');
  });
  it('만료·용량 초과 시 자료실 새 업로드 409, 기록 없으면 통과', async () => {
    await prisma.localMembership.updateMany({ where: { localId, userId: userIds[0] }, data: { role: 'LOCAL_OWNER' } });
    await prisma.fileObject.deleteMany({ where: { localId } });
    await prisma.localSubscription.deleteMany({ where: { localId } });
    const base = await uploadLibrary();
    expect(base.statusCode).not.toBe(409);
    await prisma.localSubscription.create({
      data: { localId, status: 'ACTIVE', source: 'PAID', startsAt: new Date('2024-01-01'), expiresAt: new Date('2025-01-01') },
    });
    const expired = await uploadLibrary();
    expect(expired.statusCode).toBe(409);
    expect(expired.json().error.code).toBe('ENTITLEMENT_REQUIRED');
    await prisma.localSubscription.updateMany({ where: { localId }, data: { expiresAt: new Date(Date.now() + 86400_000), storageQuotaBytes: 500n } });
    const over = await uploadLibrary();
    expect(over.statusCode).toBe(409);
    expect(over.json().error.code).toBe('QUOTA_EXCEEDED');
    expect((await read()).statusCode).toBe(200);
  });

});
