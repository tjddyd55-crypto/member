import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';

const fixture = randomUUID();
const password = 'LocalFixturePassw0rd!';

let app: FastifyInstance;
let districtId: string;
let localId: string;
let otherLocalId: string;

const userIds: string[] = [];
const groupIds: string[] = [];
const localIds: string[] = [];

type Account = { id: string; headers: Record<string, string> };

async function registerLocal(name: string, targetLocalId: string): Promise<Account> {
  const phone = `010007${randomInt(10000, 100000)}`;
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name,
      localId: targetLocalId,
      password,
      directoryConsent: true,
      birthDate: '1988-03-03',
      sex: 'MALE',
    },
  });
  expect(res.statusCode).toBe(200);
  const { user, tokens } = res.json();
  const id = user.id as string;
  userIds.push(id);
  return { id, headers: { authorization: `Bearer ${tokens.accessToken}` } };
}

async function createGroup(actor: Account, title: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/groups',
    headers: actor.headers,
    payload: { name: title },
  });
  expect(res.statusCode).toBe(200);
  const body = res.json() as { id: string; financeYear: { year: number } };
  groupIds.push(body.id);
  return body;
}

async function joinGroup(owner: Account, member: Account, groupId: string) {
  const invite = await app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/invites`,
    headers: owner.headers,
    payload: { requiresApproval: false },
  });
  expect(invite.statusCode).toBe(200);
  const accepted = await app.inject({
    method: 'POST',
    url: `/api/gathering/invites/${invite.json().token}/accept`,
    headers: member.headers,
    payload: { directoryConsent: true },
  });
  expect(accepted.statusCode).toBe(200);
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  app = await buildApp();
  await app.ready();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 권한 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 권한 로컬 ${suffix}`,
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    });
    localIds.push(local.id);
    if (suffix === 'a') localId = local.id;
    else otherLocalId = local.id;
  }
});

beforeEach(() => {
  gatheringAuthLimiter.reset();
});

afterAll(async () => {
  if (groupIds.length > 0) {
    await prisma.gatheringFinanceTransaction.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringSubscriptionAudit.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringSubscription.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringExecutiveTerm.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringRoleAssignment.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringInvite.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringMembership.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringFinanceYear.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringGroup.deleteMany({ where: { id: { in: groupIds } } });
  }
  if (userIds.length > 0) {
    await prisma.localMembership.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringSession.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  await prisma.local.deleteMany({ where: { id: { in: localIds } } });
  await prisma.district.deleteMany({ where: { id: districtId } });
  await app.close();
  await prisma.$disconnect();
});

describe('STEP16 로컬·모임 권한 분리', () => {
  it('로컬 관리자만으로 모임 회원·회계 관리 권한을 얻지 못한다', async () => {
    const localOwner = await registerLocal('로컬관리', localId);
    await prisma.localMembership.create({
      data: { userId: localOwner.id, localId, status: 'ACTIVE', role: 'LOCAL_OWNER' },
    });
    const gatheringOwner = await registerLocal('모임개설', localId);
    const group = await createGroup(gatheringOwner, '가상 분리 모임');
    await joinGroup(gatheringOwner, localOwner, group.id);

    const pendingGuest = await registerLocal('대기손님', localId);
    const invite = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/invites`,
      headers: gatheringOwner.headers,
      payload: { requiresApproval: true },
    });
    const pendingJoin = await app.inject({
      method: 'POST',
      url: `/api/gathering/invites/${invite.json().token}/accept`,
      headers: pendingGuest.headers,
      payload: { directoryConsent: true },
    });
    // 초대 가입은 이제 항상 바로 활성되므로, 승인 대기 회원은 직접 만들어 권한 분리를 확인한다.
    expect(pendingJoin.json().status).toBe('ACTIVE');
    await prisma.gatheringMembership.update({
      where: { groupId_userId: { groupId: group.id, userId: pendingGuest.id } },
      data: { status: 'PENDING', joinedAt: null },
    });
    const pendingList = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/members?status=PENDING`,
      headers: gatheringOwner.headers,
    });
    const membershipId = pendingList.json().items[0].membershipId as string;

    const decision = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/members/${membershipId}/decision`,
      headers: localOwner.headers,
      payload: { decision: 'APPROVE' },
    });
    expect(decision.statusCode).toBe(403);

    const finance = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/general-transactions`,
      headers: localOwner.headers,
      payload: {
        direction: 'INCOME',
        label: '가상 수입',
        amountWon: 1_000,
        paidAt: `${group.financeYear.year}-06-01T03:00:00.000Z`,
        year: group.financeYear.year,
      },
    });
    expect(finance.statusCode).toBe(403);
  });

  it('모임 회장·총무 역할만으로 로컬 관리 API 권한을 얻지 못한다', async () => {
    const president = await registerLocal('모임회장', localId);
    const group = await createGroup(president, '가상 로컬교차 모임');
    const treasurer = await registerLocal('모임총무', localId);
    await joinGroup(president, treasurer, group.id);
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/officers`,
      headers: president.headers,
      payload: { userId: treasurer.id, role: 'TREASURER' },
    });

    for (const actor of [president, treasurer]) {
      const joinRequests = await app.inject({
        method: 'GET',
        url: `/api/local/${localId}/admin/join-requests`,
        headers: actor.headers,
      });
      expect(joinRequests.statusCode).toBe(403);

      const adminPing = await app.inject({
        method: 'GET',
        url: `/api/local/${localId}/admin-ping?role=LOCAL_OWNER`,
        headers: actor.headers,
      });
      expect(adminPing.statusCode).toBe(403);
    }
  });

  it('다른 로컬 회원·모임 비회원은 각 자료에 접근할 수 없다', async () => {
    const member = await registerLocal('소속회원', localId);
    await prisma.localMembership.create({
      data: { userId: member.id, localId, status: 'ACTIVE' },
    });
    const otherLocalMember = await registerLocal('타로컬', otherLocalId);
    await prisma.localMembership.create({
      data: { userId: otherLocalMember.id, localId: otherLocalId, status: 'ACTIVE' },
    });

    const owner = await registerLocal('모임장', localId);
    const group = await createGroup(owner, '가상 접근 모임');
    const outsider = await registerLocal('모임외부', localId);

    const crossLocal = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/ping`,
      headers: otherLocalMember.headers,
    });
    expect(crossLocal.statusCode).toBe(403);
    expect(crossLocal.json().error.code).toBe('LOCAL_NOT_MEMBER');

    const crossGathering = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}`,
      headers: outsider.headers,
    });
    expect(crossGathering.statusCode).toBe(404);
    expect(crossGathering.json().error.code).toBe('GROUP_NOT_FOUND');
  });

  it('로컬 회원 자격 상실은 모임 권한에 영향을 주지 않는다', async () => {
    const owner = await registerLocal('독립회장', localId);
    const dual = await registerLocal('이중역할', localId);
    const membership = await prisma.localMembership.create({
      data: { userId: dual.id, localId, status: 'ACTIVE' },
    });
    const group = await createGroup(owner, '가상 독립 모임');
    await joinGroup(owner, dual, group.id);
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/officers`,
      headers: owner.headers,
      payload: { userId: dual.id, role: 'TREASURER' },
    });

    await prisma.localMembership.update({
      where: { id: membership.id },
      data: { status: 'REJECTED' },
    });

    const localDenied = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/ping`,
      headers: dual.headers,
    });
    expect(localDenied.statusCode).toBe(403);

    const finance = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/general-transactions`,
      headers: dual.headers,
      payload: {
        direction: 'INCOME',
        label: '가상 유지',
        amountWon: 2_000,
        paidAt: `${group.financeYear.year}-07-01T03:00:00.000Z`,
        year: group.financeYear.year,
      },
    });
    expect(finance.statusCode).toBe(200);
  });

  it('모임 멤버십 상실은 로컬 권한에 영향을 주지 않는다', async () => {
    const localAdmin = await registerLocal('로컬만', localId);
    const localMembership = await prisma.localMembership.create({
      data: { userId: localAdmin.id, localId, status: 'ACTIVE', role: 'LOCAL_ADMIN' },
    });
    const owner = await registerLocal('모임분리', localId);
    const group = await createGroup(owner, '가상 로컬유지 모임');
    await joinGroup(owner, localAdmin, group.id);

    const gatheringMembership = await prisma.gatheringMembership.findFirstOrThrow({
      where: { groupId: group.id, userId: localAdmin.id },
    });
    await prisma.gatheringMembership.update({
      where: { id: gatheringMembership.id },
      data: { status: 'WITHDRAWN' },
    });

    const gatheringDenied = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}`,
      headers: localAdmin.headers,
    });
    expect(gatheringDenied.statusCode).toBe(404);
    expect(gatheringDenied.json().error.code).toBe('GROUP_NOT_FOUND');

    const adminPing = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/admin-ping?role=LOCAL_ADMIN`,
      headers: localAdmin.headers,
    });
    expect(adminPing.statusCode).toBe(200);
    expect(adminPing.json()).toMatchObject({ ok: true, localId, role: 'LOCAL_ADMIN' });
    expect(localMembership.role).toBe('LOCAL_ADMIN');
  });
});