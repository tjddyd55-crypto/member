import { randomBytes, randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../services/auth-service.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';

const adminBase = '/api/gathering-admin/jc-orgs';
const fixture = randomBytes(6).toString('hex');
const password = 'LocalPhase1Passw0rd!';
const memberPassword = 'LocalFixturePassw0rd!';
const displayName = '가상 통합 회원';
const ownerNote = '가상 최초 관리자 본인 확인';
const l1Name = '예시 로컬 1';
const l2Name = '예시 로컬 2';
const rejectReason = '테스트';

const districtIds: string[] = [];
const localIds: string[] = [];
const userIds: string[] = [];
const adminIds: string[] = [];
const gatheringUserIds: string[] = [];
const gatheringGroupIds: string[] = [];

let app: FastifyInstance;
let rootHeaders: Record<string, string>;
let l1Id: string;
let l2Id: string;

type Account = { id: string; phone: string; headers: Record<string, string> };

function authHeader(token: string) {
  return { authorization: `Bearer ${token}` };
}

async function signInAdmin(loginId: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering-admin/auth/login',
    payload: { loginId, password },
  });
  expect(response.statusCode, response.body).toBe(200);
  const cookie = response.cookies.find((item) => item.name === 'gathering_admin_session');
  return {
    cookie: `gathering_admin_session=${cookie!.value}`,
    'x-gathering-admin-csrf': response.json().csrfToken as string,
  };
}

async function registerMember(localId: string): Promise<Account> {
  const phone = `010009${randomInt(10000, 100000)}`;
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: displayName,
      localId,
      password: memberPassword,
      directoryConsent: true,
      birthDate: '1990-01-15',
      sex: 'FEMALE',
    },
  });
  expect(response.statusCode, response.body).toBe(200);
  const { user, tokens } = response.json();
  const id = user.id as string;
  userIds.push(id);
  gatheringUserIds.push(id);
  return { id, phone, headers: authHeader(tokens.accessToken as string) };
}

function joinRequest(account: Account, localId: string) {
  return app.inject({
    method: 'POST',
    url: `/api/local/${localId}/join-request`,
    headers: account.headers,
  });
}

function localMe(account: Account | null) {
  return app.inject({
    method: 'GET',
    url: '/api/local/me',
    headers: account?.headers,
  });
}

function ownerAdminCall(
  owner: Account,
  method: 'GET' | 'POST',
  path: string,
  payload?: object,
  localId = l1Id,
) {
  return app.inject({
    method,
    url: `/api/local/${localId}/admin/${path}`,
    payload,
    headers: owner.headers,
  });
}

function adminOrg(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  payload?: object,
  headers = rootHeaders,
) {
  return app.inject({ method, url: `${adminBase}${path}`, payload, headers });
}

async function purgeStalePhase1Admins() {
  const stale = await prisma.gatheringAdminAccount.findMany({
    where: { loginId: { startsWith: 'phase1.root.' } },
    select: { id: true },
  });
  const ids = stale.map(({ id }) => id);
  if (ids.length === 0) return;
  await prisma.gatheringAdminSession.deleteMany({ where: { adminId: { in: ids } } });
  await prisma.gatheringAdminAudit.deleteMany({ where: { actorAdminId: { in: ids } } });
  await prisma.gatheringAdminAccount.deleteMany({ where: { id: { in: ids } } });
}

beforeAll(async () => {
  gatheringAuthLimiter.reset();
  process.env.NODE_ENV = 'test';
  await purgeStalePhase1Admins();
  app = await buildApp();
  await app.ready();

  const loginId = `phase1.root.${fixture}`;
  const admin = await prisma.gatheringAdminAccount.create({
    data: { loginId, role: 'SUPER_ADMIN', passwordHash: await hashPassword(password) },
  });
  adminIds.push(admin.id);
  rootHeaders = await signInAdmin(loginId);

  const district = await adminOrg('POST', '/districts', {
    name: `가상통합${fixture}지구`,
    displayName: `가상통합${fixture}지구`,
    verificationState: 'CONFIRMED',
    lastVerifiedAt: '2026-11-23',
  });
  expect(district.statusCode, district.body).toBe(201);
  const districtId = district.json().district.id as string;
  districtIds.push(districtId);

  const createLocal = async (name: string) => {
    const response = await adminOrg('POST', '/locals', {
      districtId,
      name,
      displayName: name,
      verificationState: 'CONFIRMED',
    });
    expect(response.statusCode, response.body).toBe(201);
    const org = response.json().local as { id: string };
    localIds.push(org.id);
    return org.id;
  };

  l1Id = await createLocal(l1Name);
  l2Id = await createLocal(l2Name);
});

afterAll(async () => {
  try {
    await app?.close();
    const localId = { in: localIds };
    const userId = { in: userIds };
    const adminId = { in: adminIds };
    await prisma.$transaction([
      prisma.localOwnerAssignment.deleteMany({ where: { localId } }),
      prisma.localMemberClassChange.deleteMany({ where: { localId } }),
      prisma.auditLog.deleteMany({ where: { localId } }),
      prisma.localMembership.deleteMany({ where: { localId, userId } }),
      prisma.memberProfile.deleteMany({ where: { localId, userId } }),
      prisma.jcOrganizationHistory.deleteMany({
        where: { OR: [{ districtId: { in: districtIds } }, { localId }] },
      }),
      prisma.gatheringAuditLog.deleteMany({ where: { groupId: { in: gatheringGroupIds } } }),
      prisma.gatheringRoleAssignment.deleteMany({ where: { groupId: { in: gatheringGroupIds } } }),
      prisma.gatheringExecutiveTerm.deleteMany({ where: { groupId: { in: gatheringGroupIds } } }),
      prisma.gatheringFinanceYear.deleteMany({ where: { groupId: { in: gatheringGroupIds } } }),
      prisma.gatheringSubscriptionAudit.deleteMany({ where: { groupId: { in: gatheringGroupIds } } }),
      prisma.gatheringSubscription.deleteMany({ where: { groupId: { in: gatheringGroupIds } } }),
      prisma.gatheringTrialClaim.deleteMany({ where: { groupId: { in: gatheringGroupIds } } }),
      prisma.gatheringMembership.deleteMany({ where: { groupId: { in: gatheringGroupIds } } }),
      prisma.gatheringGroup.deleteMany({ where: { id: { in: gatheringGroupIds } } }),
      prisma.gatheringSession.deleteMany({ where: { userId: { in: [...userIds, ...gatheringUserIds] } } }),
      prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: [...userIds, ...gatheringUserIds] } } }),
      prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: { in: [...userIds, ...gatheringUserIds] } } }),
      prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: [...userIds, ...gatheringUserIds] } } }),
      prisma.local.deleteMany({ where: { id: localId } }),
      prisma.district.deleteMany({ where: { id: { in: districtIds } } }),
      prisma.gatheringProfile.deleteMany({ where: { userId: { in: [...userIds, ...gatheringUserIds] } } }),
      prisma.user.deleteMany({ where: { id: { in: [...userIds, ...gatheringUserIds] } } }),
      prisma.gatheringAdminSession.deleteMany({ where: { adminId } }),
      prisma.gatheringAdminAudit.deleteMany({ where: { actorAdminId: adminId } }),
      prisma.gatheringAdminAccount.deleteMany({ where: { id: adminId } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
});

function expectError(response: { statusCode: number; json: () => { error: { code: string } } }, status: number, code: string) {
  expect(response.statusCode, JSON.stringify(response.json())).toBe(status);
  expect(response.json().error.code).toBe(code);
}

describe('PHASE 1 로컬 권한 통합 (P1-10)', () => {
  it('본사 활성화 → 최초 관리자 → 승인·거절·재승인·권한·감사·격리', async () => {
    const prospect = await registerMember(l1Id);
    const meDisabled = await localMe(prospect);
    expect(meDisabled.statusCode).toBe(200);
    expect(meDisabled.json()).toMatchObject({
      state: 'SERVICE_NOT_ENABLED',
      affiliation: { local: { id: l1Id, name: l1Name } },
    });

    const enable = await adminOrg('PATCH', `/locals/${l1Id}/service`, {
      enabled: true,
      note: '가상 통합 테스트 서비스 시작',
    });
    expect(enable.statusCode, enable.body).toBe(200);
    expect(enable.json().local).toMatchObject({ serviceEnabled: true, isActive: true });

    const serviceAudit = await prisma.gatheringAdminAudit.findFirst({
      where: { targetId: l1Id, action: 'JC_ORG_SERVICE' },
      orderBy: { createdAt: 'asc' },
    });
    expect(serviceAudit).toBeTruthy();
    const serviceHistory = await prisma.jcOrganizationHistory.findFirst({
      where: { localId: l1Id, action: 'SERVICE' },
      orderBy: { createdAt: 'asc' },
    });
    expect(serviceHistory?.after).toMatchObject({ serviceEnabled: true });

    const meEnabledNoRequest = await localMe(prospect);
    expect(meEnabledNoRequest.json()).toMatchObject({
      state: 'NOT_REQUESTED',
      membership: null,
    });

    const ownerApplicant = await registerMember(l1Id);
    const ownerJoin = await joinRequest(ownerApplicant, l1Id);
    expect(ownerJoin.statusCode, ownerJoin.body).toBe(201);
    const ownerMembershipId = (await prisma.localMembership.findUniqueOrThrow({
      where: { userId_localId: { userId: ownerApplicant.id, localId: l1Id } },
    })).id;

    const appointed = await adminOrg('POST', `/locals/${l1Id}/owner`, {
      membershipId: ownerMembershipId,
      identityVerified: true,
      note: ownerNote,
      memberClass: 'YB',
    });
    expect(appointed.statusCode, appointed.body).toBe(200);
    const ownerRow = await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMembershipId } });
    expect(ownerRow).toMatchObject({ role: 'LOCAL_OWNER', status: 'ACTIVE', memberClass: 'YB' });

    const u1 = await registerMember(l1Id);
    const u2 = await registerMember(l1Id);
    const l2Member = await registerMember(l2Id);
    const l2Join = await joinRequest(l2Member, l2Id);
    expect(l2Join.statusCode).toBe(403);
    expect(l2Join.json().error.code).toBe('LOCAL_SERVICE_NOT_ENABLED');

    const u1Join = await joinRequest(u1, l1Id);
    const u2Join = await joinRequest(u2, l1Id);
    expect(u1Join.statusCode).toBe(201);
    expect(u2Join.statusCode).toBe(201);

    const u1Membership = await prisma.localMembership.findUniqueOrThrow({
      where: { userId_localId: { userId: u1.id, localId: l1Id } },
    });
    const u2Membership = await prisma.localMembership.findUniqueOrThrow({
      where: { userId_localId: { userId: u2.id, localId: l1Id } },
    });

    expect((await localMe(u1)).json()).toMatchObject({ state: 'PENDING', membership: { status: 'PENDING', role: 'MEMBER' } });
    expect((await localMe(u2)).json()).toMatchObject({ state: 'PENDING', membership: { status: 'PENDING', role: 'MEMBER' } });

    expectError(await app.inject({ url: `/api/local/${l1Id}/ping`, headers: u1.headers }), 403, 'LOCAL_PENDING');

    const approveU1 = await ownerAdminCall(ownerApplicant, 'POST', `join-requests/${u1Membership.id}/approve`, {
      memberClass: 'YB',
      note: '가상 승인',
    });
    expect(approveU1.statusCode).toBe(200);
    expect((await localMe(u1)).json()).toMatchObject({
      state: 'ACTIVE',
      membership: { status: 'ACTIVE', role: 'MEMBER' },
    });
    expect(await prisma.localMembership.findUnique({ where: { id: u1Membership.id } })).toMatchObject({
      memberClass: 'YB',
      status: 'ACTIVE',
    });

    const rejectU2 = await ownerAdminCall(ownerApplicant, 'POST', `join-requests/${u2Membership.id}/reject`, {
      reason: rejectReason,
    });
    expect(rejectU2.statusCode).toBe(200);
    expect((await localMe(u2)).json()).toMatchObject({
      state: 'REJECTED',
      membership: { status: 'REJECTED', role: 'MEMBER' },
    });

    const reRequest = await joinRequest(u2, l1Id);
    expect(reRequest.statusCode).toBe(200);
    expect(reRequest.json()).toEqual({ membership: { status: 'PENDING', role: 'MEMBER' } });
    expect((await localMe(u2)).json()).toMatchObject({ state: 'PENDING', membership: { status: 'PENDING', role: 'MEMBER' } });

    const approveU2 = await ownerAdminCall(ownerApplicant, 'POST', `join-requests/${u2Membership.id}/approve`, {
      memberClass: 'OB',
    });
    expect(approveU2.statusCode).toBe(200);
    expect((await localMe(u2)).json()).toMatchObject({ state: 'ACTIVE', membership: { status: 'ACTIVE', role: 'MEMBER' } });
    expect(await prisma.localMembership.findUnique({ where: { id: u2Membership.id } })).toMatchObject({
      memberClass: 'OB',
      status: 'ACTIVE',
    });

    expectError(
      await app.inject({ method: 'GET', url: `/api/local/${l1Id}/admin/join-requests` }),
      401,
      'UNAUTHORIZED',
    );

    const foreignAdmin = await registerMember(l2Id);
    await prisma.localMembership.create({
      data: { userId: foreignAdmin.id, localId: l2Id, status: 'ACTIVE', role: 'LOCAL_ADMIN' },
    });
    await adminOrg('PATCH', `/locals/${l2Id}/service`, { enabled: true, note: 'L2 활성화' });
    expectError(await ownerAdminCall(foreignAdmin, 'GET', 'join-requests', undefined, l1Id), 403, 'LOCAL_NOT_MEMBER');

    expectError(await ownerAdminCall(u1, 'POST', `join-requests/${u2Membership.id}/reject`, { reason: '불가' }), 403, 'LOCAL_FORBIDDEN');

    const pendingProbe = await registerMember(l1Id);
    await joinRequest(pendingProbe, l1Id);
    expectError(await app.inject({ url: `/api/local/${l1Id}/ping`, headers: pendingProbe.headers }), 403, 'LOCAL_PENDING');

    await adminOrg('PATCH', `/locals/${l1Id}/service`, { enabled: false, note: '비활성 검사' });
    const disabledJoin = await joinRequest(prospect, l1Id);
    expect([403, 409]).toContain(disabledJoin.statusCode);
    expect(['LOCAL_SERVICE_NOT_ENABLED', 'LOCAL_SERVICE_DISABLED']).toContain(disabledJoin.json().error.code);
    await adminOrg('PATCH', `/locals/${l1Id}/service`, { enabled: true, note: '재활성' });

    const l2Pending = await prisma.localMembership.findFirst({ where: { userId: l2Member.id, localId: l2Id } });
    expect(l2Pending).toBeNull();
    const l1Count = await prisma.localMembership.count({ where: { localId: l1Id } });
    expect(l1Count).toBeGreaterThanOrEqual(3);

    const localAudits = await prisma.auditLog.findMany({
      where: { localId: l1Id },
      orderBy: { createdAt: 'asc' },
      select: { action: true, targetId: true },
    });
    const actions = localAudits.map((row) => row.action);
    expect(actions).toContain('LOCAL_OWNER_APPOINTED');
    expect(actions.filter((a) => a === 'LOCAL_JOIN_REQUESTED').length).toBeGreaterThanOrEqual(4);
    expect(actions).toContain('LOCAL_JOIN_APPROVED');
    expect(actions.filter((a) => a === 'LOCAL_JOIN_REJECTED').length).toBeGreaterThanOrEqual(1);

    const ownerRequestIdx = actions.indexOf('LOCAL_OWNER_APPOINTED');
    const firstU1Request = localAudits.findIndex(
      (row) => row.action === 'LOCAL_JOIN_REQUESTED' && row.targetId === u1Membership.id,
    );
    const u2Reject = localAudits.findIndex(
      (row) => row.action === 'LOCAL_JOIN_REJECTED' && row.targetId === u2Membership.id,
    );
    const u2ReRequest = localAudits.findIndex(
      (row, index) =>
        index > u2Reject &&
        row.action === 'LOCAL_JOIN_REQUESTED' &&
        row.targetId === u2Membership.id,
    );
    const u2FinalApprove = localAudits.findIndex(
      (row, index) =>
        index > u2ReRequest &&
        row.action === 'LOCAL_JOIN_APPROVED' &&
        row.targetId === u2Membership.id,
    );
    expect(ownerRequestIdx).toBeGreaterThanOrEqual(0);
    expect(firstU1Request).toBeGreaterThan(ownerRequestIdx);
    expect(u2Reject).toBeGreaterThan(firstU1Request);
    expect(u2ReRequest).toBeGreaterThan(u2Reject);
    expect(u2FinalApprove).toBeGreaterThan(u2ReRequest);

    const preservedReject = await prisma.auditLog.findMany({
      where: { localId: l1Id, targetId: u2Membership.id, action: 'LOCAL_JOIN_REJECTED' },
    });
    expect(preservedReject).toHaveLength(1);
    expect(JSON.parse(preservedReject[0].metaJson!)).toMatchObject({ reason: rejectReason });
  });
});

describe('모임 API 응답 형태 회귀 스냅숏 (P1-10)', () => {
  it('그룹·재무 연도·홈 요약 최상위 키가 기존 계약과 같다', async () => {
    const owner = await registerMember(l1Id);
    const create = await app.inject({
      method: 'POST',
      url: '/api/gathering/groups',
      headers: owner.headers,
      payload: { name: '가상 통합 모임', description: '회귀 검사' },
    });
    expect(create.statusCode).toBe(200);
    const group = create.json();
    gatheringGroupIds.push(group.id as string);
    const groupKeys = Object.keys(group).sort();
    for (const key of [
      'description',
      'financeYear',
      'id',
      'name',
      'roles',
      'permissions',
      'memberCount',
    ]) {
      expect(groupKeys, `POST /groups 누락: ${key}`).toContain(key);
    }
    const financeKeys = Object.keys(group.financeYear as object).sort();
    for (const key of ['endsAt', 'openingBalanceWon', 'startsAt', 'status', 'year']) {
      expect(financeKeys, `financeYear 누락: ${key}`).toContain(key);
    }

    const listed = await app.inject({
      method: 'GET',
      url: '/api/gathering/groups',
      headers: owner.headers,
    });
    expect(listed.statusCode).toBe(200);
    expect(Object.keys(listed.json()).sort()).toEqual(['items'].sort());
    const itemKeys = Object.keys(listed.json().items[0]).sort();
    for (const key of ['description', 'id', 'name', 'roles', 'financeYear']) {
      expect(itemKeys, `GET /groups.items 누락: ${key}`).toContain(key);
    }

    const home = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/home`,
      headers: owner.headers,
    });
    expect(home.statusCode).toBe(200);
    const homeKeys = Object.keys(home.json()).sort();
    for (const key of [
      'group',
      'year',
      'hasArchive',
      'officers',
      'counts',
      'balanceWon',
      'nextEvent',
      'recentEvent',
      'quickActions',
    ]) {
      expect(homeKeys, `GET /home 누락: ${key}`).toContain(key);
    }
  });
});