import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { resetSmsAdapterForTests } from '../modules/local/sms-adapter.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const userIds: string[] = [];
const profileIds: string[] = [];
const batchIds: string[] = [];

let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let owner: Account;
let member: Account;

type Account = { id: string; headers: { authorization: string } };

async function signup(target: string, name = '가상 문자 회원') {
  const phone = `010000${randomInt(10000, 100000)}`;
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name,
      localId: target,
      password: 'LocalFixturePassw0rd!',
      directoryConsent: true,
      birthDate: '1985-06-01',
      sex: 'MALE',
    },
  });
  expect(response.statusCode).toBe(200);
  const { user, tokens } = response.json();
  userIds.push(user.id as string);
  return { id: user.id as string, headers: { authorization: 'Bearer ' + tokens.accessToken } };
}

async function createProfile(local: string, name: string, opts: { phone?: string; memberClass?: 'YB' | 'OB'; userId?: string }) {
  const profile = await prisma.memberProfile.create({
    data: {
      localId: local,
      name,
      phone: opts.phone ?? null,
      memberClass: opts.memberClass ?? 'YB',
      userId: opts.userId,
      status: 'ACTIVE',
    },
    select: { id: true },
  });
  profileIds.push(profile.id);
  return profile.id;
}

async function join(
  account: Account,
  target: string,
  role: 'LOCAL_OWNER' | 'MEMBER',
  memberProfileId: string,
) {
  await prisma.localMembership.create({
    data: { userId: account.id, localId: target, role, status: 'ACTIVE', memberProfileId },
  });
}

function smsUrl(path: string, target = localId) {
  return `/api/local/${target}/sms${path}`;
}

function call(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  actor: Account,
  payload?: object,
  target = localId,
) {
  return app.inject({ method, url: smsUrl(path, target), payload, headers: actor.headers });
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 문자 지구' } })).id;
  const code = `${fixture}-sms`;
  localId = (
    await prisma.local.create({
      data: {
        districtId: districtId!,
        code,
        slug: code,
        name: '가상 문자 로컬',
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    })
  ).id;

  owner = await signup(localId, '가상 문자 소유자');
  member = await signup(localId, '가상 문자 일반');

  const ownerProfile = await createProfile(localId, '가상 소유자 프로필', {
    userId: owner.id,
    phone: '010-0000-1001',
  });
  const memberProfile = await createProfile(localId, '가상 일반 프로필', {
    userId: member.id,
    phone: '010-0000-1002',
    memberClass: 'YB',
  });
  const noPhoneProfile = await createProfile(localId, '가상 번호없음', {
    phone: null,
    memberClass: 'OB',
  });
  const noConsentProfile = await createProfile(localId, '가상 미동의', {
    phone: '010-0000-1003',
    memberClass: 'YB',
  });

  await join(owner, localId, 'LOCAL_OWNER', ownerProfile);
  await join(member, localId, 'MEMBER', memberProfile);

  await prisma.localSmsConsent.create({
    data: { localId, memberProfileId: ownerProfile, consented: true, updatedByUserId: owner.id },
  });
  await prisma.localSmsConsent.create({
    data: { localId, memberProfileId: memberProfile, consented: true, updatedByUserId: member.id },
  });
  await prisma.localSmsConsent.create({
    data: { localId, memberProfileId: noPhoneProfile, consented: true, updatedByUserId: owner.id },
  });

  void noConsentProfile;
});

beforeEach(() => {
  delete process.env.LOCAL_SMS_PROVIDER;
  resetSmsAdapterForTests();
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: [localId] };
    await prisma.$transaction([
      prisma.localSmsRecipient.deleteMany({ where: { batchId: { in: batchIds } } }),
      prisma.localSmsBatch.deleteMany({ where: { localId: localIdIn } }),
      prisma.localSmsConsent.deleteMany({ where: { localId: localIdIn } }),
      prisma.auditLog.deleteMany({ where: { localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { userId } }),
      prisma.memberProfile.deleteMany({ where: { localId: localIdIn } }),
      prisma.gatheringSession.deleteMany({ where: { userId } }),
      prisma.gatheringRecoveryCode.deleteMany({ where: { userId } }),
      prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: userId } }),
      prisma.gatheringLocalAffiliation.deleteMany({ where: { userId } }),
      prisma.gatheringProfile.deleteMany({ where: { userId } }),
      prisma.user.deleteMany({ where: { id: userId } }),
      prisma.local.deleteMany({ where: { id: localIdIn } }),
      prisma.district.deleteMany({ where: { id: { in: districtId ? [districtId] : [] } } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
});

describe('P6-07 로컬 문자', () => {
  it('권한 없는 회원은 preview·batches 에 접근할 수 없다', async () => {
    expect((await call('POST', '/preview', member, { body: '가상 본문', targetType: 'ALL' })).statusCode).toBe(403);
    expect((await call('POST', '/batches', member, { body: '가상 본문', targetType: 'ALL' })).statusCode).toBe(403);
  });

  it('관리자 preview 가 대상·제외 수를 계산한다', async () => {
    const res = await call('POST', '/preview', owner, { body: '가상 안내', targetType: 'ALL' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.targetCount).toBe(4);
    expect(body.consentedCount).toBe(3);
    expect(body.excludedNoConsentCount).toBe(1);
    expect(body.excludedNoPhoneCount).toBe(1);
    expect(body.deliverableCount).toBe(2);
    expect(body.costNote).toBe('단가 미정');
    expect(body.providerStatus).toBe('disabled');
    expect(JSON.stringify(body)).not.toMatch(/010-?\d{3,4}-?\d{4}/);
  });

  it('기본 어댑터 비활성이면 batch status 가 DISABLED 이다', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const res = await call('POST', '/batches', owner, { body: '가상 기록', targetType: 'YB' });
      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.batch.status).toBe('DISABLED');
      expect(json.deliveryDisabledNotice).toContain('비활성');
      batchIds.push(json.batch.id as string);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(JSON.stringify(json)).not.toMatch(/010-?\d{3,4}-?\d{4}/);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('LOCAL_SMS_PROVIDER=mock 이면 MOCK_RECORDED 이다', async () => {
    process.env.LOCAL_SMS_PROVIDER = 'mock';
    resetSmsAdapterForTests();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const res = await call('POST', '/batches', owner, { body: '가상 mock', targetType: 'ALL' });
      expect(res.statusCode).toBe(200);
      expect(res.json().batch.status).toBe('MOCK_RECORDED');
      batchIds.push(res.json().batch.id as string);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      delete process.env.LOCAL_SMS_PROVIDER;
      resetSmsAdapterForTests();
    }
  });

  it('이력 목록·상세를 조회하고 본인 수신동의를 변경한다', async () => {
    const list = await call('GET', '/batches', owner);
    expect(list.statusCode).toBe(200);
    expect((list.json().items as unknown[]).length).toBeGreaterThanOrEqual(1);
    const batchId = (list.json().items as { id: string }[])[0]!.id;

    const detail = await call('GET', `/batches/${batchId}`, owner);
    expect(detail.statusCode).toBe(200);
    const recipients = detail.json().batch.recipients as { memberName: string; status: string }[];
    expect(recipients.length).toBeGreaterThan(0);
    expect(recipients.every((r) => r.memberName && !('phone' in r))).toBe(true);
    expect(JSON.stringify(detail.json())).not.toMatch(/010-?\d{3,4}-?\d{4}/);

    const before = await call('GET', '/my-consent', member);
    expect(before.statusCode).toBe(200);
    expect(before.json().consented).toBe(true);

    const updated = await call('PUT', '/my-consent', member, { consented: false });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().consented).toBe(false);

    const after = await call('GET', '/my-consent', member);
    expect(after.json().consented).toBe(false);
  });
});