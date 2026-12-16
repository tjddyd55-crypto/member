import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const profileIds: string[] = [];
const positionIds: string[] = [];
const confirmationIds: string[] = [];
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let owner: Account;
let otherOwner: Account;
let secretary: Account;
let outsider: Account;
type Account = Awaited<ReturnType<typeof signup>>;

const PRIVATE_KEYS = ['phone', 'email', 'birthDate', 'homeAddress', 'hanjaName', 'englishName'] as const;

function calendarYear() {
  return new Date().getFullYear();
}

async function signup(target = localId, memberName = '가상 사무국장 회원') {
  const phone = `010006${randomInt(10000, 100000)}`;
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: memberName,
      localId: target,
      password: 'LocalFixturePassw0rd!',
      directoryConsent: true,
      birthDate: '1980-01-15',
      sex: 'MALE',
    },
  });
  expect(response.statusCode).toBe(200);
  const { user, tokens } = response.json();
  const id = user.id as string;
  userIds.push(id);
  return { id, phone, headers: { authorization: `Bearer ${tokens.accessToken}` } };
}

function baseUrl(path: string, target = localId) {
  return `/api/local/${target}${path}`;
}

function apiCall(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  payload?: object,
  actor: Account | null = owner,
  target = localId,
) {
  return app.inject({ method, url: baseUrl(path, target), payload, headers: actor?.headers });
}

function posUrl(path: string, target = localId) {
  return `/api/local/${target}/positions${path}`;
}

function posCall(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  payload?: object,
  actor: Account | null = owner,
  target = localId,
) {
  return app.inject({ method, url: posUrl(path, target), payload, headers: actor?.headers });
}

function expectError(response: Awaited<ReturnType<typeof apiCall>>, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json().error.code).toBe(code);
}

async function ensureProfile(account: Account, name: string, targetLocal = localId) {
  const profile = await prisma.memberProfile.create({
    data: {
      localId: targetLocal,
      userId: account.id,
      name,
      phone: account.phone,
      homeAddress: '가상 테스트 주소',
      status: 'ACTIVE',
    },
  });
  profileIds.push(profile.id);
  await prisma.localMembership.updateMany({
    where: { userId: account.id, localId: targetLocal },
    data: { memberProfileId: profile.id },
  });
  return profile;
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 사무국장 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 사무국장 ${suffix}`,
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    });
    localIds.push(local.id);
  }
  [localId, otherLocalId] = localIds;
  owner = await signup(localId, '가상 로컬 소유자');
  otherOwner = await signup(otherLocalId, '가상 타로컬 소유자');
  secretary = await signup(localId, '가상 사무국장 후보');
  outsider = await signup(localId, '가상 일반 회원');
  await prisma.localMembership.createMany({
    data: [
      { userId: owner.id, localId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
      { userId: otherOwner.id, localId: otherLocalId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
      { userId: secretary.id, localId, status: 'ACTIVE' },
      { userId: outsider.id, localId, status: 'ACTIVE' },
    ],
  });
  await ensureProfile(secretary, '가상 사무국장 후보');
  await ensureProfile(outsider, '가상 일반 회원');
  await ensureProfile(owner, '가상 로컬 소유자');
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: localIds };
    const memberProfileId = { in: profileIds };
    await prisma.$transaction([
      prisma.localRosterConfirmation.deleteMany({ where: { localId: localIdIn } }),
      prisma.localPermissionGrant.deleteMany({ where: { localId: localIdIn } }),
      prisma.memberPositionHistory.deleteMany({ where: { localId: localIdIn } }),
      prisma.positionYearSlot.deleteMany({ where: { localId: localIdIn } }),
      prisma.positionMaster.deleteMany({ where: { localId: localIdIn } }),
      prisma.auditLog.deleteMany({ where: { localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { userId, localId: localIdIn } }),
      prisma.memberProfile.deleteMany({ where: { id: memberProfileId } }),
      prisma.memberProfile.deleteMany({ where: { localId: localIdIn, userId } }),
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

describe('로컬 사무국장 지정·명부 확정(P5-03)', () => {
  let secretaryProfileId: string;
  let ownerProfileId: string;
  let year: number;
  let secretaryPositionId: string;

  beforeAll(async () => {
    secretaryProfileId = (await prisma.memberProfile.findFirstOrThrow({
      where: { userId: secretary.id, localId },
      select: { id: true },
    })).id;
    ownerProfileId = (await prisma.memberProfile.findFirstOrThrow({
      where: { userId: owner.id, localId },
      select: { id: true },
    })).id;
    year = calendarYear() + 1;

    const pos = await posCall('POST', '', {
      name: '사무국장',
      organization: 'ACTIVE',
      category: 'SECRETARIAT',
      defaultCapacity: 1,
      sortOrder: 10,
    });
    secretaryPositionId = pos.json().position.id as string;
    positionIds.push(secretaryPositionId);
    await posCall('PUT', `/years/${year}/slots`, {
      slots: [{ positionId: secretaryPositionId, capacity: 1 }],
    });
  });

  it('설정 기본값은 PRESIDENT이고 소유자만 PATCH 할 수 있다', async () => {
    const getRes = await apiCall('GET', '/local-settings');
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().rosterConfirmRequires).toBe('PRESIDENT');

    expectError(await apiCall('PATCH', '/local-settings', { rosterConfirmRequires: 'SECRETARY_GENERAL' }, outsider), 403, 'LOCAL_FORBIDDEN');

    const patchRes = await apiCall('PATCH', '/local-settings', { rosterConfirmRequires: 'SECRETARY_GENERAL' });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().rosterConfirmRequires).toBe('SECRETARY_GENERAL');

    await apiCall('PATCH', '/local-settings', { rosterConfirmRequires: 'PRESIDENT' });
  });

  it('슬롯이 없으면 사무국장 지정은 409 SECRETARY_POSITION_MISSING', async () => {
    const bareYear = calendarYear() + 4;
    expectError(
      await apiCall('POST', '/secretaries', { year: bareYear, memberProfileId: secretaryProfileId }),
      409,
      'SECRETARY_POSITION_MISSING',
    );
  });

  it('사무국장 지정은 소유자만 가능하고 배정·기본 그랜트를 만든다', async () => {
    expectError(
      await apiCall('POST', '/secretaries', { year, memberProfileId: secretaryProfileId }, secretary),
      403,
      'LOCAL_FORBIDDEN',
    );
    expectError(
      await apiCall('POST', '/secretaries', { year, memberProfileId: secretaryProfileId }, otherOwner, localId),
      403,
      'LOCAL_NOT_MEMBER',
    );

    const roleBefore = await prisma.localMembership.findUniqueOrThrow({
      where: { userId_localId: { userId: secretary.id, localId } },
      select: { role: true },
    });

    const appointed = await apiCall('POST', '/secretaries', { year, memberProfileId: secretaryProfileId });
    expect(appointed.statusCode).toBe(201);
    const body = appointed.json();
    expect(body.permissionKeys).toEqual(['members.manage', 'positions.manage']);
    expect(body.grantIds.length).toBe(2);

    const roleAfter = await prisma.localMembership.findUniqueOrThrow({
      where: { userId_localId: { userId: secretary.id, localId } },
      select: { role: true },
    });
    expect(roleAfter.role).toBe(roleBefore.role);
    expect(roleAfter.role).toBe('MEMBER');

    const created = await posCall('POST', '', {
      name: '사무국장권한직책',
      organization: 'ACTIVE',
      category: 'OFFICER',
    }, secretary);
    expect(created.statusCode).toBe(200);
  });

  it('소유자 자기 지정은 409 SECRETARY_SELF', async () => {
    const soloYear = calendarYear() + 2;
    await posCall('PUT', `/years/${soloYear}/slots`, {
      slots: [{ positionId: secretaryPositionId, capacity: 1 }],
    });
    expectError(
      await apiCall('POST', '/secretaries', { year: soloYear, memberProfileId: ownerProfileId }),
      409,
      'SECRETARY_SELF',
    );
  });

  it('PRESIDENT 설정에서는 사무국장 확정 403·소유자 확정 200', async () => {
    await apiCall('PATCH', '/local-settings', { rosterConfirmRequires: 'PRESIDENT' });

    expectError(
      await apiCall('POST', '/roster-confirmations', { year }, secretary),
      403,
      'LOCAL_FORBIDDEN',
    );

    const confirmed = await apiCall('POST', '/roster-confirmations', { year, note: '확정' });
    expect(confirmed.statusCode).toBe(200);
    const confirmationId = confirmed.json().confirmation.id as string;
    confirmationIds.push(confirmationId);

    const again = await apiCall('POST', '/roster-confirmations', { year });
    expect(again.statusCode).toBe(200);
  });

  it('SECRETARY_GENERAL 설정에서는 해당 연도 사무국장만 확정할 수 있다', async () => {
    await apiCall('PATCH', '/local-settings', { rosterConfirmRequires: 'SECRETARY_GENERAL' });

    await apiCall('POST', `/roster-confirmations/${confirmationIds[0]}/revoke`);
    expectError(await apiCall('POST', '/roster-confirmations', { year }, outsider), 403, 'LOCAL_FORBIDDEN');

    const bySecretary = await apiCall('POST', '/roster-confirmations', { year }, secretary);
    expect(bySecretary.statusCode).toBe(200);

    expectError(
      await apiCall('POST', '/roster-confirmations', { year: calendarYear() + 3 }, secretary),
      403,
      'LOCAL_FORBIDDEN',
    );
  });

  it('타 로컬 접근이 차단되고 응답에 연락처 등 개인정보가 없다', async () => {
    expectError(await apiCall('GET', '/local-settings', undefined, otherOwner, localId), 403, 'LOCAL_NOT_MEMBER');

    const list = await apiCall('GET', `/secretaries?year=${year}`);
    expect(list.statusCode).toBe(200);
    const serialized = JSON.stringify(list.json());
    for (const key of PRIVATE_KEYS) {
      expect(serialized).not.toContain(key);
    }
    expect(list.json().items[0].memberName).toBe('가상 사무국장 후보');
    expect(list.json().items[0].grantKeys).toContain('positions.manage');
  });

  it('감사로그 메타에 이름·연락처 없이 id·연도·조직·설정만 남긴다', async () => {
    const logs = await prisma.auditLog.findMany({
      where: {
        localId,
        action: {
          in: [
            'LOCAL_SETTINGS_UPDATED',
            'LOCAL_SECRETARY_APPOINTED',
            'LOCAL_ROSTER_CONFIRMED',
            'LOCAL_ROSTER_CONFIRMATION_REVOKED',
          ],
        },
      },
    });
    expect(logs.length).toBeGreaterThanOrEqual(3);
    for (const log of logs) {
      const meta = JSON.parse(log.metaJson ?? '{}') as Record<string, unknown>;
      expect(meta).not.toHaveProperty('name');
      expect(meta).not.toHaveProperty('phone');
      expect(meta).not.toHaveProperty('memberName');
    }
    const appointed = logs.find((l) => l.action === 'LOCAL_SECRETARY_APPOINTED');
    expect(appointed).toBeTruthy();
    const appointedMeta = JSON.parse(appointed!.metaJson ?? '{}') as Record<string, unknown>;
    expect(appointedMeta).toHaveProperty('assignmentId');
    expect(appointedMeta).toHaveProperty('grantIds');
    expect(appointedMeta).toHaveProperty('year');
    expect(appointedMeta).toHaveProperty('organization');
    expect(appointedMeta).toHaveProperty('permissionKeys');
  });

  it('이미 유효한 그랜트가 있어도 사무국장 지정에 성공하고 기존 그랜트 id를 재사용한다', async () => {
    const outsiderProfileId = (await prisma.memberProfile.findFirstOrThrow({
      where: { userId: outsider.id, localId },
      select: { id: true },
    })).id;
    const membership = await prisma.localMembership.findFirstOrThrow({
      where: { userId: outsider.id, localId },
      select: { id: true },
    });
    const grantYear = calendarYear() + 4;
    await posCall('PUT', `/years/${grantYear}/slots`, {
      slots: [{ positionId: secretaryPositionId, capacity: 1 }],
    });

    const grantPayload = (permissionKey: string) => ({
      membershipId: membership.id,
      permissionKey,
    });
    const membersGrant = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/permission-grants`,
      payload: grantPayload('members.manage'),
      headers: owner.headers,
    });
    expect(membersGrant.statusCode).toBe(200);
    const positionsGrant = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/permission-grants`,
      payload: grantPayload('positions.manage'),
      headers: owner.headers,
    });
    expect(positionsGrant.statusCode).toBe(200);
    const existingGrantIds = [membersGrant.json().grant.id, positionsGrant.json().grant.id] as string[];

    const appointed = await apiCall('POST', '/secretaries', {
      year: grantYear,
      memberProfileId: outsiderProfileId,
    });
    expect(appointed.statusCode).toBe(201);
    const body = appointed.json();
    expect(body.grantIds.sort()).toEqual(existingGrantIds.sort());
    expect(body.permissionKeys).toEqual(['members.manage', 'positions.manage']);
  });

  it('기본 permissionKeys로 다른 연도에 같은 회원을 재지정할 수 있다', async () => {
    const reassignYear = calendarYear() + 5;
    await posCall('PUT', `/years/${reassignYear}/slots`, {
      slots: [{ positionId: secretaryPositionId, capacity: 1 }],
    });
    const appointed = await apiCall('POST', '/secretaries', {
      year: reassignYear,
      memberProfileId: secretaryProfileId,
    });
    expect(appointed.statusCode).toBe(201);
    expect(appointed.json().grantIds.length).toBe(2);
  });

  it('permissionKeys가 비어 있어도 지정된 사무국장은 설정·목록을 조회할 수 있다', async () => {
    const outsiderProfileId = (await prisma.memberProfile.findFirstOrThrow({
      where: { userId: outsider.id, localId },
      select: { id: true },
    })).id;
    const readYear = calendarYear() + 2;
    await posCall('PUT', `/years/${readYear}/slots`, {
      slots: [{ positionId: secretaryPositionId, capacity: 1 }],
    });
    const appointed = await apiCall('POST', '/secretaries', {
      year: readYear,
      memberProfileId: outsiderProfileId,
      permissionKeys: [],
    });
    expect(appointed.statusCode).toBe(201);
    expect(appointed.json().grantIds).toEqual([]);

    const settings = await apiCall('GET', '/local-settings', undefined, outsider);
    expect(settings.statusCode).toBe(200);

    const list = await apiCall('GET', `/secretaries?year=${readYear}`, undefined, outsider);
    expect(list.statusCode).toBe(200);
    expect(list.json().items.some((row: { memberProfileId: string }) => row.memberProfileId === outsiderProfileId)).toBe(
      true,
    );
  });

  it('OB 사무국장도 권한 그랜트 없이 설정·목록을 조회할 수 있다', async () => {
    const obPos = await posCall('POST', '', {
      name: '사무국장',
      organization: 'OB',
      category: 'SECRETARIAT',
      defaultCapacity: 1,
      sortOrder: 10,
    });
    const obPositionId = obPos.json().position.id as string;
    positionIds.push(obPositionId);
    const obYear = calendarYear() + 3;
    await posCall('PUT', `/years/${obYear}/slots`, {
      slots: [{ positionId: obPositionId, capacity: 1 }],
    });
    const appointed = await apiCall('POST', '/secretaries', {
      year: obYear,
      organization: 'OB',
      memberProfileId: secretaryProfileId,
      permissionKeys: [],
    });
    expect(appointed.statusCode).toBe(201);

    const settings = await apiCall('GET', '/local-settings', undefined, secretary);
    expect(settings.statusCode).toBe(200);

    const list = await apiCall(
      'GET',
      `/secretaries?year=${obYear}&organization=OB`,
      undefined,
      secretary,
    );
    expect(list.statusCode).toBe(200);
    expect(
      list.json().items.some((row: { memberProfileId: string }) => row.memberProfileId === secretaryProfileId),
    ).toBe(true);
  });
});