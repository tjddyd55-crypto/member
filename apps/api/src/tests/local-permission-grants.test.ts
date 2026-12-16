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
const grantIds: string[] = [];
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let owner: Account;
let otherOwner: Account;
let localAdmin: Account;
let member: Account;
type Account = Awaited<ReturnType<typeof signup>>;

const PRIVATE_KEYS = ['phone', 'email', 'birthDate', 'homeAddress', 'hanjaName', 'englishName'] as const;

async function signup(target = localId, memberName = '가상 권한부여 회원') {
  const phone = `010004${randomInt(10000, 100000)}`;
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

function grantsUrl(path = '', target = localId) {
  return `/api/local/${target}/permission-grants${path}`;
}

function call(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  payload?: object,
  actor: Account | null = owner,
  target = localId,
) {
  return app.inject({ method, url: grantsUrl(path, target), payload, headers: actor?.headers });
}

function posUrl(path: string, target = localId) {
  return `/api/local/${target}/positions${path}`;
}

function posCall(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT',
  path: string,
  payload?: object,
  actor: Account | null = member,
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

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 권한부여 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 권한부여 ${suffix}`,
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    });
    localIds.push(local.id);
  }
  [localId, otherLocalId] = localIds;
  owner = await signup(localId, '가상 로컬 소유자');
  otherOwner = await signup(otherLocalId, '가상 타로컬 소유자');
  localAdmin = await signup(localId, '가상 로컬 관리자');
  member = await signup(localId, '가상 권한 대상');
  await prisma.localMembership.createMany({
    data: [
      { userId: owner.id, localId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
      { userId: otherOwner.id, localId: otherLocalId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
      { userId: localAdmin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
      { userId: member.id, localId, status: 'ACTIVE' },
    ],
  });
  await ensureProfile(member, '가상 권한 대상');
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: localIds };
    const memberProfileId = { in: profileIds };
    await prisma.$transaction([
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

describe('로컬 권한 부여 기록(P5-01)', () => {
  let memberMembership: string;
  let year: number;
  let chairId: string;
  let memberProfileId: string;

  beforeAll(async () => {
    memberMembership = await memberMembershipId(member);
    memberProfileId = (await prisma.memberProfile.findFirstOrThrow({
      where: { userId: member.id, localId },
      select: { id: true },
    })).id;
    year = 2029;

    const chair = await posCall('POST', '', {
      name: '권한테스트회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
    }, owner);
    chairId = chair.json().position.id as string;
    positionIds.push(chairId);
    await posCall('PUT', `/years/${year}/slots`, { slots: [{ positionId: chairId, capacity: 1 }] }, owner);
  });

  it('소유자만 부여·해지·조회할 수 있고 MEMBER·LOCAL_ADMIN·타 로컬 소유자는 403', async () => {
    expectError(await call('POST', '', { membershipId: memberMembership, permissionKey: 'positions.manage' }, member), 403, 'LOCAL_FORBIDDEN');
    expectError(await call('POST', '', { membershipId: memberMembership, permissionKey: 'positions.manage' }, localAdmin), 403, 'LOCAL_FORBIDDEN');
    expectError(
      await call('POST', '', { membershipId: memberMembership, permissionKey: 'positions.manage' }, otherOwner, localId),
      403,
      'LOCAL_NOT_MEMBER',
    );
    expectError(await call('GET', '', undefined, member), 403, 'LOCAL_FORBIDDEN');
    expectError(await call('GET', '', undefined, localAdmin), 403, 'LOCAL_FORBIDDEN');
  });

  it('admin.grant 키는 부여할 수 없다', async () => {
    expectError(
      await call('POST', '', { membershipId: memberMembership, permissionKey: 'admin.grant' }),
      400,
      'PERMISSION_KEY_NOT_GRANTABLE',
    );
  });

  it('유효 기간 동안 MEMBER 가 positions.manage 쓰기를 할 수 있고 직책만으로는 불가', async () => {
    expectError(
      await posCall('POST', `/years/${year}/assignments`, { positionId: chairId, memberProfileId }, member),
      403,
      'LOCAL_FORBIDDEN',
    );

    await posCall('POST', `/years/${year}/assignments`, { positionId: chairId, memberProfileId }, owner);
    expectError(
      await posCall('POST', '', { name: '부회장권한', organization: 'ACTIVE', category: 'PRESIDIUM' }, member),
      403,
      'LOCAL_FORBIDDEN',
    );

    const grant = await call('POST', '', { membershipId: memberMembership, permissionKey: 'positions.manage' });
    expect(grant.statusCode).toBe(200);
    const grantId = grant.json().grant.id as string;
    grantIds.push(grantId);

    const created = await posCall('POST', '', { name: '부회장권한', organization: 'ACTIVE', category: 'PRESIDIUM' }, member);
    expect(created.statusCode).toBe(200);
  });

  it('중복 유효 그랜트는 409', async () => {
    expectError(
      await call('POST', '', { membershipId: memberMembership, permissionKey: 'positions.manage' }),
      409,
      'PERMISSION_GRANT_EXISTS',
    );
  });

  it('기간이 겹치는 미래 그랜트는 409이고, 연속 기간·만료 후 신규 부여는 허용한다', async () => {
    const overlapMember = await signup(localId, '가상 기간겹침');
    await prisma.localMembership.create({
      data: { userId: overlapMember.id, localId, status: 'ACTIVE' },
    });
    const overlapMembershipId = await memberMembershipId(overlapMember);
    const t0 = Date.now();
    const start1 = new Date(t0 + 10 * 86_400_000);
    const end1 = new Date(t0 + 20 * 86_400_000);
    const start2 = new Date(t0 + 15 * 86_400_000);
    const end2 = new Date(t0 + 25 * 86_400_000);

    const first = await call('POST', '', {
      membershipId: overlapMembershipId,
      permissionKey: 'notices.manage',
      startsAt: start1.toISOString(),
      endsAt: end1.toISOString(),
    });
    expect(first.statusCode).toBe(200);
    grantIds.push(first.json().grant.id as string);

    expectError(
      await call('POST', '', {
        membershipId: overlapMembershipId,
        permissionKey: 'notices.manage',
        startsAt: start2.toISOString(),
        endsAt: end2.toISOString(),
      }),
      409,
      'PERMISSION_GRANT_EXISTS',
    );

    const start3 = new Date(t0 + 20 * 86_400_000);
    const end3 = new Date(t0 + 30 * 86_400_000);
    const consecutive = await call('POST', '', {
      membershipId: overlapMembershipId,
      permissionKey: 'notices.manage',
      startsAt: start3.toISOString(),
      endsAt: end3.toISOString(),
    });
    expect(consecutive.statusCode).toBe(200);
    grantIds.push(consecutive.json().grant.id as string);

    const afterExpiredMember = await signup(localId, '가상 만료후재부여');
    await prisma.localMembership.create({
      data: { userId: afterExpiredMember.id, localId, status: 'ACTIVE' },
    });
    const afterExpiredMembershipId = await memberMembershipId(afterExpiredMember);
    const pastGrant = await prisma.localPermissionGrant.create({
      data: {
        localId,
        membershipId: afterExpiredMembershipId,
        permissionKey: 'documents.manage',
        grantedByUserId: owner.id,
        startsAt: new Date(t0 - 172_800_000),
        endsAt: new Date(t0 - 86_400_000),
      },
    });
    grantIds.push(pastGrant.id);

    const renewed = await call('POST', '', {
      membershipId: afterExpiredMembershipId,
      permissionKey: 'documents.manage',
    });
    expect(renewed.statusCode).toBe(200);
    grantIds.push(renewed.json().grant.id as string);
  });

  it('시작 전·만료·해지 후에는 positions.manage 가 403', async () => {
    const scheduledMember = await signup(localId, '가상 예약권한');
    await prisma.localMembership.create({
      data: { userId: scheduledMember.id, localId, status: 'ACTIVE' },
    });
    const scheduledMembershipId = await memberMembershipId(scheduledMember);
    const futureStart = new Date(Date.now() + 86_400_000);
    const scheduled = await call('POST', '', {
      membershipId: scheduledMembershipId,
      permissionKey: 'notices.manage',
      startsAt: futureStart.toISOString(),
    });
    expect(scheduled.statusCode).toBe(200);
    grantIds.push(scheduled.json().grant.id as string);
    expectError(await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/admin-ping`,
      headers: scheduledMember.headers,
    }), 403, 'LOCAL_FORBIDDEN');

    const expiredMember = await signup(localId, '가상 만료권한');
    await prisma.localMembership.create({
      data: { userId: expiredMember.id, localId, status: 'ACTIVE' },
    });
    const expiredMembershipId = await memberMembershipId(expiredMember);
    const pastStart = new Date(Date.now() - 172_800_000);
    const pastEnd = new Date(Date.now() - 86_400_000);
    const expiredGrant = await prisma.localPermissionGrant.create({
      data: {
        localId,
        membershipId: expiredMembershipId,
        permissionKey: 'documents.manage',
        grantedByUserId: owner.id,
        startsAt: pastStart,
        endsAt: pastEnd,
      },
    });
    grantIds.push(expiredGrant.id);
    expectError(await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/admin-ping`,
      headers: expiredMember.headers,
    }), 403, 'LOCAL_FORBIDDEN');

    const revokeTarget = grantIds[0]!;
    const revoked = await call('DELETE', `/${revokeTarget}`);
    expect(revoked.statusCode).toBe(200);
    expectError(
      await posCall('PATCH', `/${chairId}`, { sortOrder: 1 }, member),
      403,
      'LOCAL_FORBIDDEN',
    );
    const again = await call('DELETE', `/${revokeTarget}`);
    expect(again.statusCode).toBe(200);
  });

  it('다른 로컬 그랜트는 효력이 없다', async () => {
    const otherMembership = await prisma.localMembership.create({
      data: { userId: member.id, localId: otherLocalId, status: 'ACTIVE' },
    });
    const otherGrant = await prisma.localPermissionGrant.create({
      data: {
        localId: otherLocalId,
        membershipId: otherMembership.id,
        permissionKey: 'positions.manage',
        grantedByUserId: otherOwner.id,
      },
    });
    grantIds.push(otherGrant.id);
    expectError(
      await posCall('POST', '', { name: '타로컬무효', organization: 'ACTIVE', category: 'OFFICER' }, member),
      403,
      'LOCAL_FORBIDDEN',
    );
    await prisma.localPermissionGrant.delete({ where: { id: otherGrant.id } });
    await prisma.localMembership.delete({ where: { id: otherMembership.id } });
  });

  it('감사 로그를 남기고 목록 응답에 연락처 필드를 포함하지 않는다', async () => {
    const audits = await prisma.auditLog.findMany({
      where: {
        localId,
        action: { in: ['LOCAL_PERMISSION_GRANTED', 'LOCAL_PERMISSION_REVOKED'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.length).toBeGreaterThanOrEqual(2);
    for (const row of audits) {
      expect(row.metaJson).toBeTruthy();
      const meta = JSON.parse(row.metaJson!) as Record<string, unknown>;
      expect(meta).toHaveProperty('permissionKey');
      expect(meta).not.toHaveProperty('phone');
      expect(meta).not.toHaveProperty('memberName');
    }

    const list = await call('GET', '?includeInactive=true');
    expect(list.statusCode).toBe(200);
    const body = list.json();
    expect(body).toHaveProperty('nextCursor');
    expect(body.items.length).toBeGreaterThan(0);
    for (const item of body.items) {
      for (const key of PRIVATE_KEYS) {
        expect(item).not.toHaveProperty(key);
      }
      expect(['ACTIVE', 'SCHEDULED', 'EXPIRED', 'REVOKED']).toContain(item.status);
    }
    expect(JSON.stringify(body)).not.toContain(member.phone);
  });

  it('기본 목록은 DB에서 활성·예약만 조회하고 cursor 페이지네이션을 지원한다', async () => {
    const pageMember = await signup(localId, '가상 목록페이지');
    await prisma.localMembership.create({
      data: { userId: pageMember.id, localId, status: 'ACTIVE' },
    });
    const pageMembershipId = await memberMembershipId(pageMember);
    const now = Date.now();
    const farFuture = new Date(now + 365 * 86_400_000);

    const oldActive = await prisma.localPermissionGrant.create({
      data: {
        localId,
        membershipId: pageMembershipId,
        permissionKey: 'sms.manage',
        grantedByUserId: owner.id,
        startsAt: new Date(now - 86_400_000),
        endsAt: farFuture,
        createdAt: new Date(now - 30 * 86_400_000),
      },
    });
    grantIds.push(oldActive.id);

    for (let i = 0; i < 8; i++) {
      const inactive = await prisma.localPermissionGrant.create({
        data: {
          localId,
          membershipId: pageMembershipId,
          permissionKey: 'members.approve',
          grantedByUserId: owner.id,
          startsAt: new Date(now - (40 + i) * 86_400_000),
          endsAt: new Date(now - (20 + i) * 86_400_000),
        },
      });
      grantIds.push(inactive.id);
    }

    const midActive = await prisma.localPermissionGrant.create({
      data: {
        localId,
        membershipId: pageMembershipId,
        permissionKey: 'documents.manage',
        grantedByUserId: owner.id,
        startsAt: new Date(now - 86_400_000),
        endsAt: farFuture,
        createdAt: new Date(now - 2 * 86_400_000),
      },
    });
    grantIds.push(midActive.id);

    const newestActive = await prisma.localPermissionGrant.create({
      data: {
        localId,
        membershipId: pageMembershipId,
        permissionKey: 'notices.manage',
        grantedByUserId: owner.id,
        startsAt: new Date(now - 86_400_000),
        endsAt: farFuture,
        createdAt: new Date(now - 1 * 86_400_000),
      },
    });
    grantIds.push(newestActive.id);

    const scoped = `?membershipId=${pageMembershipId}`;
    const defaultList = await call('GET', scoped);
    expect(defaultList.statusCode).toBe(200);
    const defaultBody = defaultList.json();
    expect(defaultBody.items).toHaveLength(3);
    expect(defaultBody.items.map((item: { id: string }) => item.id)).toContain(oldActive.id);
    for (const item of defaultBody.items) {
      expect(['ACTIVE', 'SCHEDULED']).toContain(item.status);
    }

    const page1 = await call('GET', `${scoped}&limit=2`);
    expect(page1.statusCode).toBe(200);
    const page1Body = page1.json();
    expect(page1Body.items).toHaveLength(2);
    expect(page1Body.nextCursor).toBe(page1Body.items[1]!.id);

    const page2 = await call('GET', `${scoped}&limit=2&cursor=${page1Body.nextCursor}`);
    expect(page2.statusCode).toBe(200);
    const page2Body = page2.json();
    expect(page2Body.items).toHaveLength(1);
    expect(page2Body.items[0]!.id).toBe(oldActive.id);
    expect(page2Body.nextCursor).toBeNull();
  });
});