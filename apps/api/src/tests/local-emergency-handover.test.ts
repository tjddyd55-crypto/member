import { randomInt, randomUUID } from 'node:crypto';
import type { GatheringAdminRole } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';
import { hashPassword } from '../services/auth-service.js';

const fixture = randomUUID();
const password = 'EmergencyHandoverPassw0rd!';
const localIds: string[] = [];
const districtIds: string[] = [];
const userIds: string[] = [];
const adminIds: string[] = [];
let app: FastifyInstance;
let localId: string;
let otherLocalId: string;
let root: Awaited<ReturnType<typeof admin>>;
let ordinary: Awaited<ReturnType<typeof admin>>;
let owner: Account;
let nominee: Account;
let member: Account;
let otherOwner: Account;

type Account = Awaited<ReturnType<typeof signup>>;

const PRIVATE_KEYS = ['phone', 'email', 'birthDate', 'homeAddress', 'hanjaName', 'englishName', 'name'] as const;

async function admin(role: GatheringAdminRole) {
  const loginId = `eh.${role.toLowerCase()}.${fixture.slice(0, 8)}`;
  const { id } = await prisma.gatheringAdminAccount.create({
    data: { loginId, role, passwordHash: await hashPassword(password) },
  });
  adminIds.push(id);
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering-admin/auth/login',
    payload: { loginId, password },
  });
  expect(response.statusCode, response.body).toBe(200);
  const cookie = response.cookies.find((item) => item.name === 'gathering_admin_session');
  return {
    id,
    loginId,
    headers: {
      cookie: `gathering_admin_session=${cookie!.value}`,
      'x-gathering-admin-csrf': response.json().csrfToken as string,
    },
    headersNoCsrf: {
      cookie: `gathering_admin_session=${cookie!.value}`,
    },
  };
}

async function signup(target: string, memberName = '가상 비상 인계 회원') {
  const phone = `010009${randomInt(10000, 100000)}`;
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: memberName,
      localId: target,
      password,
      directoryConsent: true,
      birthDate: '1980-06-10',
      sex: 'MALE',
    },
  });
  expect(response.statusCode, response.body).toBe(200);
  const { user, tokens } = response.json();
  const id = user.id as string;
  userIds.push(id);
  return { id, phone, name: memberName, headers: { authorization: `Bearer ${tokens.accessToken}` } };
}

async function scaffoldLocal(codeSuffix: string) {
  const districtId = (
    await prisma.district.create({
      data: { code: `${fixture}-${codeSuffix}-d`, name: `가상 비상 지구 ${codeSuffix}` },
    })
  ).id;
  districtIds.push(districtId);
  const code = `${fixture}-${codeSuffix}`;
  const local = await prisma.local.create({
    data: {
      districtId,
      code,
      slug: code,
      name: `가상 비상 로컬 ${codeSuffix}`,
      verificationState: 'CONFIRMED',
      serviceEnabled: true,
    },
  });
  localIds.push(local.id);
  return local.id;
}

function localUrl(path = '', target = localId) {
  return `/api/local/${target}/emergency-handovers${path}`;
}

function hqUrl(path: string, target = localId) {
  return `/api/gathering-admin/jc-orgs/locals/${target}/${path}`;
}

function localCall(
  method: 'GET' | 'POST',
  path = '',
  actor: Account = owner,
  target = localId,
  payload?: object,
) {
  return app.inject({ method, url: localUrl(path, target), headers: actor.headers, payload });
}

function hqCall(
  path: string,
  payload?: object,
  actor = root,
  target = localId,
  useCsrf = true,
) {
  return app.inject({
    method: payload ? 'POST' : 'GET',
    url: hqUrl(path, target),
    payload,
    headers: useCsrf ? actor.headers : actor.headersNoCsrf,
  });
}

function expectError(response: { statusCode: number; json: () => { error: { code: string } } }, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json().error.code).toBe(code);
}

async function membershipId(account: Account, target = localId) {
  return (
    await prisma.localMembership.findUniqueOrThrow({
      where: { userId_localId: { userId: account.id, localId: target } },
      select: { id: true },
    })
  ).id;
}

function plansUrl(path = '', target = localId) {
  return `/api/local/${target}/successor-plans${path}`;
}

async function ensureProfile(account: Account, name: string, targetLocal: string) {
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
  await prisma.localMembership.updateMany({
    where: { userId: account.id, localId: targetLocal },
    data: { memberProfileId: profile.id },
  });
  return profile;
}

function auditHasNoPrivateFields(metaJson: string | null) {
  expect(metaJson).toBeTruthy();
  const lower = metaJson!.toLowerCase();
  for (const key of PRIVATE_KEYS) {
    expect(lower).not.toContain(`"${key}"`);
  }
  expect(lower).not.toContain(owner.phone);
  expect(lower).not.toContain(nominee.phone);
  expect(lower).not.toContain(owner.name);
  expect(lower).not.toContain(nominee.name);
}

beforeAll(async () => {
  app = await buildApp();
  gatheringAuthLimiter.reset();
  root = await admin('SUPER_ADMIN');
  ordinary = await admin('ADMIN');
  localId = await scaffoldLocal('main');
  otherLocalId = await scaffoldLocal('other');
  owner = await signup(localId, '가상 비상 소유자');
  nominee = await signup(localId, '가상 비상 후보');
  member = await signup(localId, '가상 비상 일반');
  otherOwner = await signup(otherLocalId, '가상 타로컬 소유자');
  await prisma.localMembership.createMany({
    data: [
      { userId: owner.id, localId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
      { userId: nominee.id, localId, status: 'ACTIVE' },
      { userId: member.id, localId, status: 'ACTIVE' },
      { userId: otherOwner.id, localId: otherLocalId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
    ],
  });
});

afterAll(async () => {
  await app?.close();
  const localIdIn = { in: localIds };
  const adminIdIn = { in: adminIds };

  const handoverWhere =
    adminIds.length > 0
      ? {
          OR: [
            { localId: localIdIn },
            { requestedByAdminId: adminIdIn },
            { decidedByAdminId: adminIdIn },
          ],
        }
      : { localId: localIdIn };
  await prisma.localEmergencyHandover.deleteMany({ where: handoverWhere });

  if (adminIds.length > 0) {
    await prisma.gatheringAdminAudit.deleteMany({
      where: { OR: [{ actorAdminId: adminIdIn }, { targetId: adminIdIn }] },
    });
    await prisma.jcOrganizationHistory.deleteMany({ where: { actorAdminId: adminIdIn } });
    await prisma.gatheringAdminSession.deleteMany({ where: { adminId: adminIdIn } });
    await prisma.gatheringAdminAccount.deleteMany({ where: { id: adminIdIn } });
    expect(await prisma.gatheringAdminAccount.count({ where: { id: adminIdIn } })).toBe(0);
  }

  const userIdIn = { in: userIds };
  await prisma.$transaction([
    prisma.auditLog.deleteMany({ where: { localId: localIdIn } }),
    prisma.localSuccessorPlan.deleteMany({ where: { localId: localIdIn } }),
    prisma.localPermissionGrant.deleteMany({ where: { localId: localIdIn } }),
    prisma.localOwnerAssignment.deleteMany({ where: { localId: localIdIn } }),
    prisma.localMembership.deleteMany({ where: { localId: localIdIn } }),
    prisma.memberProfile.deleteMany({ where: { localId: localIdIn } }),
    prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: userIdIn } }),
    prisma.gatheringSession.deleteMany({ where: { userId: userIdIn } }),
    prisma.gatheringRecoveryCode.deleteMany({ where: { userId: userIdIn } }),
    prisma.gatheringProfile.deleteMany({ where: { userId: userIdIn } }),
    prisma.user.deleteMany({ where: { id: userIdIn } }),
    prisma.local.deleteMany({ where: { id: localIdIn } }),
    prisma.district.deleteMany({ where: { id: { in: districtIds } } }),
  ]);
});

describe('P5-05 일반 인계 권한 보존', () => {
  beforeEach(() => {
    gatheringAuthLimiter.reset();
  });
  it('효력일 전 apply 실패 후 역할이 바뀌지 않는다', async () => {
    const isolated = await scaffoldLocal('plan-early');
    const isoOwner = await signup(isolated, '가상 조기 소유자');
    const isoNominee = await signup(isolated, '가상 조기 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const profile = await ensureProfile(isoNominee, '가상 조기 후보', isolated);
    const ownerMid = await membershipId(isoOwner, isolated);
    const created = await app.inject({
      method: 'POST',
      url: plansUrl('', isolated),
      headers: isoOwner.headers,
      payload: {
        targetYear: new Date().getFullYear(),
        nomineeMemberProfileId: profile.id,
        effectiveDate: new Date(Date.now() + 86_400_000),
      },
    });
    expect(created.statusCode).toBe(200);
    const planId = created.json().plan.id as string;
    await app.inject({
      method: 'POST',
      url: plansUrl(`/${planId}/accept`, isolated),
      headers: isoNominee.headers,
    });
    const apply = await app.inject({
      method: 'POST',
      url: plansUrl(`/${planId}/apply`, isolated),
      headers: isoOwner.headers,
    });
    expectError(apply, 409, 'HANDOVER_NOT_DUE');
    expect((await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).role).toBe(
      'LOCAL_OWNER',
    );
  });

  it('기한이 지난 ACCEPTED plan 취소 후에도 역할이 유지된다', async () => {
    const isolated = await scaffoldLocal('plan-cancel');
    const isoOwner = await signup(isolated, '가상 취소 소유자');
    const isoNominee = await signup(isolated, '가상 취소 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const profile = await ensureProfile(isoNominee, '가상 취소 후보', isolated);
    const ownerMid = await membershipId(isoOwner, isolated);
    const nomineeMid = await membershipId(isoNominee, isolated);
    const created = await app.inject({
      method: 'POST',
      url: plansUrl('', isolated),
      headers: isoOwner.headers,
      payload: {
        targetYear: new Date().getFullYear() + 1,
        nomineeMemberProfileId: profile.id,
        effectiveDate: new Date(Date.now() - 60_000),
      },
    });
    const planId = created.json().plan.id as string;
    await app.inject({
      method: 'POST',
      url: plansUrl(`/${planId}/accept`, isolated),
      headers: isoNominee.headers,
    });
    const cancelled = await app.inject({
      method: 'POST',
      url: plansUrl(`/${planId}/cancel`, isolated),
      headers: isoOwner.headers,
    });
    expect(cancelled.statusCode).toBe(200);
    expect((await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).role).toBe(
      'LOCAL_OWNER',
    );
    expect((await prisma.localMembership.findUniqueOrThrow({ where: { id: nomineeMid } })).role).toBe('MEMBER');
  });
});

describe('P5-05 비상 인계', () => {
  beforeEach(() => {
    gatheringAuthLimiter.reset();
  });

  it('소유자 요청 성공·역할 불변', async () => {
    const isolated = await scaffoldLocal('owner-req');
    const isoOwner = await signup(isolated, '가상 요청 소유자');
    const isoNominee = await signup(isolated, '가상 요청 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const nomineeMid = await membershipId(isoNominee, isolated);
    const ownerMid = await membershipId(isoOwner, isolated);
    const beforeOwner = await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } });
    const beforeNominee = await prisma.localMembership.findUniqueOrThrow({ where: { id: nomineeMid } });

    const created = await localCall('POST', '', isoOwner, isolated, {
      nomineeMembershipId: nomineeMid,
      reason: '비상 인계 테스트 요청',
    });
    expect(created.statusCode).toBe(200);
    expect(created.json().item.status).toBe('REQUESTED');

    expect(await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).toMatchObject({
      role: beforeOwner.role,
    });
    expect(await prisma.localMembership.findUniqueOrThrow({ where: { id: nomineeMid } })).toMatchObject({
      role: beforeNominee.role,
    });
  });

  it('본인 지정은 409', async () => {
    const isolated = await scaffoldLocal('self');
    const isoOwner = await signup(isolated, '가상 본인 소유자');
    await prisma.localMembership.create({
      data: { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
    });
    const ownerMid = await membershipId(isoOwner, isolated);
    expectError(
      await localCall('POST', '', isoOwner, isolated, {
        nomineeMembershipId: ownerMid,
        reason: '본인 지정 시도',
      }),
      409,
      'EMERGENCY_HANDOVER_SELF',
    );
  });

  it('ADMIN 본사 요청·승인은 403', async () => {
    const isolated = await scaffoldLocal('admin-forbidden');
    const isoOwner = await signup(isolated, '가상 관리자 소유자');
    const isoNominee = await signup(isolated, '가상 관리자 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const nomineeMid = await membershipId(isoNominee, isolated);
    expectError(
      await hqCall(
        'emergency-handovers',
        { nomineeMembershipId: nomineeMid, reason: '관리자 요청' },
        ordinary,
        isolated,
      ),
      403,
      'FORBIDDEN',
    );

    const created = await localCall('POST', '', isoOwner, isolated, {
      nomineeMembershipId: nomineeMid,
      reason: '승인 권한 테스트',
    });
    const requestId = created.json().item.id as string;
    expectError(
      await hqCall(`emergency-handovers/${requestId}/approve`, { decisionNote: '거부되어야 함' }, ordinary, isolated),
      403,
      'FORBIDDEN',
    );
  });

  it('CSRF 없는 승인은 거부된다', async () => {
    const isolated = await scaffoldLocal('csrf');
    const isoOwner = await signup(isolated, '가상 CSRF 소유자');
    const isoNominee = await signup(isolated, '가상 CSRF 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const nomineeMid = await membershipId(isoNominee, isolated);
    const created = await localCall('POST', '', isoOwner, isolated, {
      nomineeMembershipId: nomineeMid,
      reason: 'CSRF 테스트',
    });
    const requestId = created.json().item.id as string;
    const response = await hqCall(
      `emergency-handovers/${requestId}/approve`,
      { decisionNote: 'CSRF 없음' },
      root,
      isolated,
      false,
    );
    expect(response.statusCode).not.toBe(200);
  });

  it('동시 승인은 한쪽만 성공한다', async () => {
    const isolated = await scaffoldLocal('race');
    const isoOwner = await signup(isolated, '가상 동시 소유자');
    const isoNominee = await signup(isolated, '가상 동시 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const nomineeMid = await membershipId(isoNominee, isolated);
    const created = await app.inject({
      method: 'POST',
      url: localUrl('', isolated),
      headers: isoOwner.headers,
      payload: { nomineeMembershipId: nomineeMid, reason: '동시 승인' },
    });
    const requestId = created.json().item.id as string;
    const [first, second] = await Promise.all([
      hqCall(`emergency-handovers/${requestId}/approve`, { decisionNote: '동시1' }, root, isolated),
      hqCall(`emergency-handovers/${requestId}/approve`, { decisionNote: '동시2' }, root, isolated),
    ]);
    const statuses = [first.statusCode, second.statusCode].sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('SUPER_ADMIN 승인 시 소유권 이전·이전 OWNER admin.grant 403', async () => {
    const isolated = await scaffoldLocal('approve');
    const isoOwner = await signup(isolated, '가상 승인 소유자');
    const isoNominee = await signup(isolated, '가상 승인 후보');
    const isoMember = await signup(isolated, '가상 승인 회원');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
        { userId: isoMember.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const nomineeMid = await membershipId(isoNominee, isolated);
    const ownerMid = await membershipId(isoOwner, isolated);
    const memberMid = await membershipId(isoMember, isolated);

    const created = await app.inject({
      method: 'POST',
      url: localUrl('', isolated),
      headers: isoOwner.headers,
      payload: { nomineeMembershipId: nomineeMid, reason: '승인 후 이전' },
    });
    const requestId = created.json().item.id as string;
    expect(
      (
        await hqCall(
          `emergency-handovers/${requestId}/approve`,
          { decisionNote: '본사 승인 메모' },
          root,
          isolated,
        )
      ).statusCode,
    ).toBe(200);

    expect((await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).role).toBe('MEMBER');
    expect((await prisma.localMembership.findUniqueOrThrow({ where: { id: nomineeMid } })).role).toBe(
      'LOCAL_OWNER',
    );

    const formerGrant = await app.inject({
      method: 'POST',
      url: `/api/local/${isolated}/permission-grants`,
      headers: isoOwner.headers,
      payload: { membershipId: memberMid, permissionKey: 'positions.manage' },
    });
    expectError(formerGrant, 403, 'LOCAL_FORBIDDEN');
  });

  it('재승인 409', async () => {
    const isolated = await scaffoldLocal('reapprove');
    const isoOwner = await signup(isolated, '가상 재승인 소유자');
    const isoNominee = await signup(isolated, '가상 재승인 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const nomineeMid = await membershipId(isoNominee, isolated);
    const created = await app.inject({
      method: 'POST',
      url: localUrl('', isolated),
      headers: isoOwner.headers,
      payload: { nomineeMembershipId: nomineeMid, reason: '재승인 테스트' },
    });
    const requestId = created.json().item.id as string;
    expect(
      (await hqCall(`emergency-handovers/${requestId}/approve`, { decisionNote: '1차 승인' }, root, isolated))
        .statusCode,
    ).toBe(200);
    expectError(
      await hqCall(`emergency-handovers/${requestId}/approve`, { decisionNote: '2차 승인' }, root, isolated),
      409,
      'EMERGENCY_HANDOVER_STATE',
    );
  });

  it('거절·취소 후 역할 불변', async () => {
    const isolated = await scaffoldLocal('reject-cancel');
    const isoOwner = await signup(isolated, '가상 거절 소유자');
    const isoNominee = await signup(isolated, '가상 거절 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const nomineeMid = await membershipId(isoNominee, isolated);
    const ownerMid = await membershipId(isoOwner, isolated);

    const rejectFlow = await app.inject({
      method: 'POST',
      url: localUrl('', isolated),
      headers: isoOwner.headers,
      payload: { nomineeMembershipId: nomineeMid, reason: '거절 플로우' },
    });
    const rejectId = rejectFlow.json().item.id as string;
    expect(
      (
        await hqCall(`emergency-handovers/${rejectId}/reject`, { decisionNote: '거절 사유' }, root, isolated)
      ).statusCode,
    ).toBe(200);
    expect((await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).role).toBe('LOCAL_OWNER');

    const cancelFlow = await app.inject({
      method: 'POST',
      url: localUrl('', isolated),
      headers: isoOwner.headers,
      payload: { nomineeMembershipId: nomineeMid, reason: '취소 플로우' },
    });
    const cancelId = cancelFlow.json().item.id as string;
    expect(
      (await app.inject({
        method: 'POST',
        url: localUrl(`/${cancelId}/cancel`, isolated),
        headers: isoOwner.headers,
      })).statusCode,
    ).toBe(200);
    expect((await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).role).toBe('LOCAL_OWNER');
  });

  it('비ACTIVE 후보 승인 실패·역할 불변', async () => {
    const isolated = await scaffoldLocal('inactive');
    const isoOwner = await signup(isolated, '가상 비활성 소유자');
    const isoNominee = await signup(isolated, '가상 비활성 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const nomineeMid = await membershipId(isoNominee, isolated);
    const ownerMid = await membershipId(isoOwner, isolated);
    const created = await app.inject({
      method: 'POST',
      url: localUrl('', isolated),
      headers: isoOwner.headers,
      payload: { nomineeMembershipId: nomineeMid, reason: '비활성 승인' },
    });
    const requestId = created.json().item.id as string;
    await prisma.localMembership.update({ where: { id: nomineeMid }, data: { status: 'SUSPENDED' } });
    expectError(
      await hqCall(`emergency-handovers/${requestId}/approve`, { decisionNote: '승인 시도' }, root, isolated),
      409,
      'SUCCESSOR_NOT_ACTIVE',
    );
    expect((await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).role).toBe('LOCAL_OWNER');
    expect((await prisma.localEmergencyHandover.findUniqueOrThrow({ where: { id: requestId } })).status).toBe(
      'REQUESTED',
    );
  });

  it('열린 ACTIVE plan 이 승인 후 CANCELLED', async () => {
    const isolated = await scaffoldLocal('open-plan');
    const isoOwner = await signup(isolated, '가상 plan 소유자');
    const isoNominee = await signup(isolated, '가상 plan 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const profile = await ensureProfile(isoNominee, '가상 plan 후보', isolated);
    const nomineeMid = await membershipId(isoNominee, isolated);
    const planCreated = await app.inject({
      method: 'POST',
      url: plansUrl('', isolated),
      headers: isoOwner.headers,
      payload: {
        targetYear: new Date().getFullYear() + 2,
        nomineeMemberProfileId: profile.id,
        effectiveDate: new Date(Date.now() - 60_000),
      },
    });
    const planId = planCreated.json().plan.id as string;
    await app.inject({
      method: 'POST',
      url: plansUrl(`/${planId}/accept`, isolated),
      headers: isoNominee.headers,
    });
    expect((await prisma.localSuccessorPlan.findUniqueOrThrow({ where: { id: planId } })).status).toBe('ACCEPTED');

    const created = await app.inject({
      method: 'POST',
      url: localUrl('', isolated),
      headers: isoOwner.headers,
      payload: { nomineeMembershipId: nomineeMid, reason: 'plan 취소 연동' },
    });
    const requestId = created.json().item.id as string;
    expect(
      (
        await hqCall(`emergency-handovers/${requestId}/approve`, { decisionNote: '승인' }, root, isolated)
      ).statusCode,
    ).toBe(200);
    expect((await prisma.localSuccessorPlan.findUniqueOrThrow({ where: { id: planId } })).status).toBe('CANCELLED');
  });

  it('감사로그에 이름·연락처가 없다', async () => {
    const isolated = await scaffoldLocal('audit');
    const isoOwner = await signup(isolated, '감사로그 소유자');
    const isoNominee = await signup(isolated, '감사로그 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const nomineeMid = await membershipId(isoNominee, isolated);
    const created = await app.inject({
      method: 'POST',
      url: localUrl('', isolated),
      headers: isoOwner.headers,
      payload: { nomineeMembershipId: nomineeMid, reason: '감사 검증' },
    });
    const requestId = created.json().item.id as string;
    await hqCall(`emergency-handovers/${requestId}/approve`, { decisionNote: '승인 메모' }, root, isolated);

    const audits = await prisma.auditLog.findMany({
      where: {
        localId: isolated,
        action: {
          in: [
            'LOCAL_EMERGENCY_HANDOVER_REQUESTED',
            'LOCAL_EMERGENCY_HANDOVER_APPROVED',
          ],
        },
      },
    });
    expect(audits.length).toBeGreaterThanOrEqual(2);
    for (const audit of audits) {
      auditHasNoPrivateFields(audit.metaJson);
      if (audit.action === 'LOCAL_EMERGENCY_HANDOVER_APPROVED') {
        expect(audit.actorUserId).toBeNull();
      }
    }
  });

  it('타 로컬 후보 지정은 403', async () => {
    const nomineeMid = await membershipId(nominee);
    expectError(
      await localCall('POST', '', otherOwner, otherLocalId, {
        nomineeMembershipId: nomineeMid,
        reason: '잘못된 로컬',
      }),
      403,
      'LOCAL_FORBIDDEN',
    );
  });

  it('로컬 회원이 본사 approve 를 호출하면 403', async () => {
    gatheringAuthLimiter.reset();
    const nomineeMid = await membershipId(nominee, localId);
    const created = await localCall('POST', '', owner, localId, {
      nomineeMembershipId: nomineeMid,
      reason: '본사 호출 차단',
    });
    const requestId = created.json().item.id as string;
    const response = await app.inject({
      method: 'POST',
      url: hqUrl(`emergency-handovers/${requestId}/approve`, localId),
      headers: owner.headers,
      payload: { decisionNote: '회원 승인 시도' },
    });
    expect([401, 403]).toContain(response.statusCode);
  });
});