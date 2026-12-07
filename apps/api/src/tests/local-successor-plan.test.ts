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
const planIds: string[] = [];
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let owner: Account;
let otherOwner: Account;
let nominee: Account;
let outsider: Account;
let positionsManager: Account;
type Account = Awaited<ReturnType<typeof signup>>;

const PRIVATE_KEYS = ['phone', 'email', 'birthDate', 'homeAddress', 'hanjaName', 'englishName'] as const;

async function signup(target = localId, memberName = '가상 차기회장 회원') {
  const phone = `010005${randomInt(10000, 100000)}`;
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

function plansUrl(path = '', target = localId) {
  return `/api/local/${target}/successor-plans${path}`;
}

function call(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  payload?: object,
  actor: Account | null = owner,
  target = localId,
) {
  return app.inject({ method, url: plansUrl(path, target), payload, headers: actor?.headers });
}

function posUrl(path: string, target = localId) {
  return `/api/local/${target}/positions${path}`;
}

function posCall(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT',
  path: string,
  payload?: object,
  actor: Account | null = owner,
  target = localId,
) {
  return app.inject({ method, url: posUrl(path, target), payload, headers: actor?.headers });
}

function expectError(response: Awaited<ReturnType<typeof call>>, status: number, code: string) {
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

async function memberMembershipId(account: Account, target = localId) {
  const row = await prisma.localMembership.findUniqueOrThrow({
    where: { userId_localId: { userId: account.id, localId: target } },
    select: { id: true },
  });
  return row.id;
}

function calendarYear() {
  return new Date().getFullYear();
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 차기회장 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 차기회장 ${suffix}`,
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    });
    localIds.push(local.id);
  }
  [localId, otherLocalId] = localIds;
  owner = await signup(localId, '가상 로컬 소유자');
  otherOwner = await signup(otherLocalId, '가상 타로컬 소유자');
  nominee = await signup(localId, '가상 차기 후보');
  outsider = await signup(localId, '가상 일반 회원');
  positionsManager = await signup(localId, '가상 직책관리 위임');
  await prisma.localMembership.createMany({
    data: [
      { userId: owner.id, localId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
      { userId: otherOwner.id, localId: otherLocalId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
      { userId: nominee.id, localId, status: 'ACTIVE' },
      { userId: outsider.id, localId, status: 'ACTIVE' },
      { userId: positionsManager.id, localId, status: 'ACTIVE' },
    ],
  });
  await ensureProfile(nominee, '가상 차기 후보');
  await ensureProfile(outsider, '가상 일반 회원');
  await ensureProfile(positionsManager, '가상 직책관리 위임');
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: localIds };
    const memberProfileId = { in: profileIds };
    await prisma.$transaction([
      prisma.localSuccessorPlan.deleteMany({ where: { localId: localIdIn } }),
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

describe('로컬 차기 회장 지정(P5-02)', () => {
  let nomineeProfileId: string;
  let year: number;
  let presidentPositionId: string;
  let secretaryPositionId: string;

  beforeAll(async () => {
    nomineeProfileId = (await prisma.memberProfile.findFirstOrThrow({
      where: { userId: nominee.id, localId },
      select: { id: true },
    })).id;
    year = calendarYear() + 2;

    const chair = await posCall('POST', '', {
      name: '회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
      sortOrder: 10,
    });
    presidentPositionId = chair.json().position.id as string;
    positionIds.push(presidentPositionId);

    const sec = await posCall('POST', '', {
      name: '차기총무',
      organization: 'ACTIVE',
      category: 'SECRETARIAT',
      defaultCapacity: 1,
    });
    secretaryPositionId = sec.json().position.id as string;
    positionIds.push(secretaryPositionId);

    await posCall('PUT', `/years/${year}/slots`, {
      slots: [
        { positionId: presidentPositionId, capacity: 1 },
        { positionId: secretaryPositionId, capacity: 1 },
      ],
    });

    const managerMembership = await memberMembershipId(positionsManager);
    const grantRes = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/permission-grants`,
      headers: owner.headers,
      payload: { membershipId: managerMembership, permissionKey: 'positions.manage' },
    });
    expect(grantRes.statusCode).toBe(200);
  });

  it('소유자만 지정·취소·수정할 수 있고 일반 회원·타 로컬은 거부된다', async () => {
    expectError(
      await call('POST', '', { targetYear: year, nomineeMemberProfileId: nomineeProfileId }, nominee),
      403,
      'LOCAL_FORBIDDEN',
    );
    expectError(
      await call('POST', '', { targetYear: year, nomineeMemberProfileId: nomineeProfileId }, outsider),
      403,
      'LOCAL_FORBIDDEN',
    );
    expectError(
      await call('POST', '', { targetYear: year, nomineeMemberProfileId: nomineeProfileId }, otherOwner, localId),
      403,
      'LOCAL_NOT_MEMBER',
    );

    const created = await call('POST', '', { targetYear: year, nomineeMemberProfileId: nomineeProfileId });
    expect(created.statusCode).toBe(200);
    const planId = created.json().plan.id as string;
    planIds.push(planId);

    expectError(await call('POST', `/${planId}/cancel`, {}, nominee), 403, 'LOCAL_FORBIDDEN');
    expectError(await call('PATCH', `/${planId}`, { note: '불가' }, nominee), 403, 'LOCAL_FORBIDDEN');

    const cancelled = await call('POST', `/${planId}/cancel`, {});
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json().plan.status).toBe('CANCELLED');
  });

  it('비연결·비활성 후보는 409이고 중복 지정도 409이다', async () => {
    const unlinked = await prisma.memberProfile.create({
      data: {
        localId,
        name: '미연결 후보',
        phone: '01000001111',
        homeAddress: '주소',
        status: 'ACTIVE',
      },
    });
    profileIds.push(unlinked.id);
    expectError(
      await call('POST', '', { targetYear: year, nomineeMemberProfileId: unlinked.id }),
      409,
      'SUCCESSOR_NOT_LINKED',
    );

    const suspended = await signup(localId, '정지 후보');
    await prisma.localMembership.create({
      data: { userId: suspended.id, localId, status: 'SUSPENDED' },
    });
    const suspendedProfile = await ensureProfile(suspended, '정지 후보');
    expectError(
      await call('POST', '', { targetYear: year, nomineeMemberProfileId: suspendedProfile.id }),
      409,
      'SUCCESSOR_NOT_ACTIVE',
    );

    const dupYear = calendarYear() + 3;
    const first = await call('POST', '', { targetYear: dupYear, nomineeMemberProfileId: nomineeProfileId });
    expect(first.statusCode).toBe(200);
    planIds.push(first.json().plan.id as string);

    expectError(
      await call('POST', '', { targetYear: dupYear, nomineeMemberProfileId: nomineeProfileId }),
      409,
      'SUCCESSOR_PLAN_EXISTS',
    );
  });

  it('후보 본인만 수락·거절할 수 있고 소유자 대리는 403이다', async () => {
    const nominate = await call('POST', '', {
      targetYear: calendarYear() + 4,
      nomineeMemberProfileId: nomineeProfileId,
    });
    expect(nominate.statusCode).toBe(200);
    const planId = nominate.json().plan.id as string;
    planIds.push(planId);

    expectError(await call('POST', `/${planId}/accept`, {}, owner), 403, 'LOCAL_FORBIDDEN');
    expectError(await call('POST', `/${planId}/accept`, {}, outsider), 403, 'LOCAL_FORBIDDEN');

    const accepted = await call('POST', `/${planId}/accept`, {}, nominee);
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().plan.status).toBe('ACCEPTED');

    expectError(await call('POST', `/${planId}/decline`, {}, nominee), 409, 'SUCCESSOR_PLAN_STATE');

    const declinePlan = await call('POST', '', {
      targetYear: calendarYear() + 5,
      nomineeMemberProfileId: nomineeProfileId,
    });
    const declineId = declinePlan.json().plan.id as string;
    planIds.push(declineId);
    const declined = await call('POST', `/${declineId}/decline`, {}, nominee);
    expect(declined.statusCode).toBe(200);
    expect(declined.json().plan.status).toBe('DECLINED');
  });

  it('후보 본인은 자기 지정만 목록에 보이고 소유자는 전체를 본다', async () => {
    const nomineeB = await signup(localId, '가상 차기 후보 B');
    await prisma.localMembership.create({
      data: { userId: nomineeB.id, localId, status: 'ACTIVE' },
    });
    const nomineeBProfile = await ensureProfile(nomineeB, '가상 차기 후보 B');

    const planB = await call('POST', '', {
      targetYear: calendarYear() + 5,
      nomineeMemberProfileId: nomineeBProfile.id,
    });
    expect(planB.statusCode).toBe(200);
    const planBId = planB.json().plan.id as string;
    planIds.push(planBId);

    const nomineeAList = await call('GET', '', undefined, nominee);
    expect(nomineeAList.statusCode).toBe(200);
    const nomineeAIds = (nomineeAList.json().items as { id: string }[]).map((i) => i.id);
    expect(nomineeAIds).not.toContain(planBId);
    expect(nomineeAIds.length).toBeGreaterThan(0);

    const ownerList = await call('GET', '', undefined, owner);
    expect(ownerList.statusCode).toBe(200);
    const ownerIds = (ownerList.json().items as { id: string }[]).map((i) => i.id);
    expect(ownerIds).toContain(planBId);

    expectError(await call('GET', `/${planBId}/preview`, undefined, nominee), 403, 'LOCAL_FORBIDDEN');
  });

  it('거절된 지정은 취소할 수 없다', async () => {
    const declineYear = calendarYear() + 2;
    const created = await call('POST', '', {
      targetYear: declineYear,
      nomineeMemberProfileId: nomineeProfileId,
    });
    expect(created.statusCode).toBe(200);
    const planId = created.json().plan.id as string;
    planIds.push(planId);

    const declined = await call('POST', `/${planId}/decline`, {}, nominee);
    expect(declined.statusCode).toBe(200);

    expectError(await call('POST', `/${planId}/cancel`, {}), 409, 'SUCCESSOR_PLAN_STATE');

    const row = await prisma.localSuccessorPlan.findUniqueOrThrow({ where: { id: planId } });
    expect(row.status).toBe('DECLINED');
  });

  it('동시 수락 경합에서 한쪽만 성공한다', async () => {
    const raceYear = calendarYear() + 1;
    await posCall('PUT', `/years/${raceYear}/slots`, {
      slots: [{ positionId: presidentPositionId, capacity: 1 }],
    });
    const racePlan = await call('POST', '', {
      targetYear: raceYear,
      nomineeMemberProfileId: nomineeProfileId,
    });
    expect(racePlan.statusCode).toBe(200);
    const planId = racePlan.json().plan.id as string;
    planIds.push(planId);

    const responses = await Promise.all([
      call('POST', `/${planId}/accept`, {}, nominee),
      call('POST', `/${planId}/accept`, {}, nominee),
    ]);
    const statuses = responses.map((r) => r.statusCode).sort();
    expect(statuses).toEqual([200, 409]);
    expect(responses.find((r) => r.statusCode === 409)!.json().error.code).toBe('SUCCESSOR_PLAN_STATE');

    const row = await prisma.localSuccessorPlan.findUniqueOrThrow({ where: { id: planId } });
    expect(row.status).toBe('ACCEPTED');
  });

  it('조회 권한·preview·감사로그·권한 불변을 검증한다', async () => {
    const previewYear = calendarYear() + 2;
    const nominate = await call('POST', '', {
      targetYear: previewYear,
      nomineeMemberProfileId: nomineeProfileId,
      note: '사전구성 테스트',
    });
    expect(nominate.statusCode).toBe(200);
    const planId = nominate.json().plan.id as string;
    planIds.push(planId);

    await posCall('POST', `/years/${previewYear}/assignments`, {
      positionId: presidentPositionId,
      memberProfileId: nomineeProfileId,
    });
    await posCall('POST', `/years/${previewYear}/assignments`, {
      positionId: secretaryPositionId,
      memberProfileId: (await ensureProfile(outsider, '총무 배정')).id,
    });

    expectError(await call('GET', '', undefined, outsider), 403, 'LOCAL_FORBIDDEN');

    const managerList = await call('GET', '', undefined, positionsManager);
    expect(managerList.statusCode).toBe(200);

    const nomineeList = await call('GET', '', undefined, nominee);
    expect(nomineeList.statusCode).toBe(200);

    const preview = await call('GET', `/${planId}/preview`, undefined, nominee);
    expect(preview.statusCode).toBe(200);
    const body = preview.json();
    expect(body.nomineeIsPresident).toBe(true);
    expect(body.assignments.some((a: { category: string }) => a.category === 'SECRETARIAT')).toBe(true);
    expect(
      body.assignments.every(
        (a: { memberName: string | null; memberNames: string[] }) =>
          (a.memberName === null || typeof a.memberName === 'string') &&
          Array.isArray(a.memberNames) &&
          a.memberNames.every((n) => typeof n === 'string'),
      ),
    ).toBe(true);
    const serialized = JSON.stringify(body);
    for (const key of PRIVATE_KEYS) {
      expect(serialized).not.toContain(key);
    }

    const beforeRole = await prisma.localMembership.findUniqueOrThrow({
      where: { userId_localId: { userId: nominee.id, localId } },
      select: { role: true },
    });
    const grantCountBefore = await prisma.localPermissionGrant.count({
      where: { localId, membership: { userId: nominee.id } },
    });

    const acceptRes = await call('POST', `/${planId}/accept`, {}, nominee);
    expect(acceptRes.statusCode).toBe(200);

    const afterRole = await prisma.localMembership.findUniqueOrThrow({
      where: { userId_localId: { userId: nominee.id, localId } },
      select: { role: true },
    });
    const grantCountAfter = await prisma.localPermissionGrant.count({
      where: { localId, membership: { userId: nominee.id } },
    });
    expect(afterRole.role).toBe(beforeRole.role);
    expect(grantCountAfter).toBe(grantCountBefore);

    const logs = await prisma.auditLog.findMany({
      where: {
        localId,
        targetId: planId,
        action: {
          in: [
            'LOCAL_SUCCESSOR_NOMINATED',
            'LOCAL_SUCCESSOR_ACCEPTED',
            'LOCAL_SUCCESSOR_DECLINED',
            'LOCAL_SUCCESSOR_CANCELLED',
            'LOCAL_SUCCESSOR_UPDATED',
          ],
        },
      },
    });
    expect(logs.length).toBeGreaterThanOrEqual(2);
    for (const log of logs) {
      const meta = JSON.parse(log.metaJson ?? '{}') as Record<string, unknown>;
      expect(meta).toHaveProperty('planId');
      expect(meta).toHaveProperty('status');
      expect(meta).toHaveProperty('targetYear');
      expect(meta).toHaveProperty('organization');
      expect(meta).not.toHaveProperty('name');
      expect(meta).not.toHaveProperty('phone');
    }

    const patched = await call('PATCH', `/${planId}`, { effectiveDate: null, note: '수정됨' });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().plan.note).toBe('수정됨');
  });

  it('preview는 정원이 2 이상인 직책의 활성 배정 회원을 모두 표시한다', async () => {
    const multiYear = calendarYear();
    const dualSec = await posCall('POST', '', {
      name: '복수총무',
      organization: 'ACTIVE',
      category: 'SECRETARIAT',
      defaultCapacity: 2,
    });
    const dualSecId = dualSec.json().position.id as string;
    positionIds.push(dualSecId);

    await posCall('PUT', `/years/${multiYear}/slots`, {
      slots: [
        { positionId: presidentPositionId, capacity: 1 },
        { positionId: dualSecId, capacity: 2 },
      ],
    });

    const memberOne = await signup(localId, '복수총무 일번');
    await prisma.localMembership.create({ data: { userId: memberOne.id, localId, status: 'ACTIVE' } });
    const profileOne = await ensureProfile(memberOne, '복수총무 일번');

    const memberTwo = await signup(localId, '복수총무 이번');
    await prisma.localMembership.create({ data: { userId: memberTwo.id, localId, status: 'ACTIVE' } });
    const profileTwo = await ensureProfile(memberTwo, '복수총무 이번');

    await posCall('POST', `/years/${multiYear}/assignments`, {
      positionId: dualSecId,
      memberProfileId: profileOne.id,
    });
    await posCall('POST', `/years/${multiYear}/assignments`, {
      positionId: dualSecId,
      memberProfileId: profileTwo.id,
    });

    const nominate = await call('POST', '', {
      targetYear: multiYear,
      nomineeMemberProfileId: nomineeProfileId,
    });
    expect(nominate.statusCode).toBe(200);
    const planId = nominate.json().plan.id as string;
    planIds.push(planId);

    const preview = await call('GET', `/${planId}/preview`, undefined, owner);
    expect(preview.statusCode).toBe(200);
    const dualAssignment = preview.json().assignments.find(
      (a: { positionName: string }) => a.positionName === '복수총무',
    );
    expect(dualAssignment.memberNames.sort()).toEqual(['복수총무 이번', '복수총무 일번'].sort());
  });
});