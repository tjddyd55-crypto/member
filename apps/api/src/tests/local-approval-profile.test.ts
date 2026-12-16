
import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../services/auth-service.js';

const fixture = randomUUID();
const password = 'LocalProfileFixturePw0rd!';
const displayName = '가상 승인 프로필 회원';
const userIds: string[] = [];
const adminIds: string[] = [];
const localIds: string[] = [];
let app: FastifyInstance;
let districtId: string;
let localId: string;
let admin: Awaited<ReturnType<typeof signup>>;
let root: { headers: Record<string, string> };

async function signup(target = localId) {
  const phone = '010003' + String(randomInt(10000, 100000));
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone, name: displayName, localId: target, password,
      directoryConsent: true, birthDate: '1980-03-02', sex: 'MALE',
    },
  });
  expect(response.statusCode, response.body).toBe(200);
  const { user, tokens } = response.json();
  userIds.push(user.id);
  return { id: user.id as string, phone, headers: { authorization: 'Bearer ' + tokens.accessToken } };
}

async function apply(target = localId) {
  const account = await signup(target);
  const response = await app.inject({
    method: 'POST', url: '/api/local/' + target + '/join-request', headers: account.headers,
  });
  expect(response.statusCode, response.body).toBe(201);
  const membership = await prisma.localMembership.findUniqueOrThrow({
    where: { userId_localId: { userId: account.id, localId: target } },
  });
  return { account, membershipId: membership.id };
}

const approve = (membershipId: string, memberClass = 'YB') =>
  app.inject({
    method: 'POST',
    url: '/api/local/' + localId + '/admin/join-requests/' + membershipId + '/approve',
    headers: admin.headers,
    payload: { memberClass },
  });

const myProfile = (account: { headers: Record<string, string> }, target = localId) =>
  app.inject({ method: 'GET', url: '/api/local/' + target + '/me/profile', headers: account.headers });

const memberBook = (account: { headers: Record<string, string> }) =>
  app.inject({ method: 'GET', url: '/api/local/' + localId + '/members', headers: account.headers });

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 승인 프로필 지구' } })).id;
  for (const suffix of ['a']) {
    const code = fixture + '-' + suffix;
    const row = await prisma.local.create({
      data: { districtId, code, slug: code, name: '가상 승인 프로필 ' + suffix, serviceEnabled: true, verificationState: 'CONFIRMED' },
    });
    localIds.push(row.id);
  }
  [localId] = localIds as [string];
  admin = await signup();
  await prisma.localMembership.create({ data: { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' } });
  const loginId = 'profile.root.' + fixture.slice(0, 8);
  const created = await prisma.gatheringAdminAccount.create({
    data: { loginId, role: 'SUPER_ADMIN', passwordHash: await hashPassword(password) },
  });
  adminIds.push(created.id);
  const login = await app.inject({
    method: 'POST', url: '/api/gathering-admin/auth/login', payload: { loginId, password },
  });
  expect(login.statusCode, login.body).toBe(200);
  const cookie = login.cookies.find((item) => item.name === 'gathering_admin_session');
  root = { headers: { cookie: 'gathering_admin_session=' + cookie!.value, 'x-gathering-admin-csrf': login.json().csrfToken as string } };
});

afterAll(async () => {
  try {
    await app?.close();
    const localIdIn = { in: localIds };
    const userId = { in: userIds };
    await prisma.$transaction([
      prisma.localOwnerAssignment.deleteMany({ where: { localId: localIdIn } }),
      prisma.localMemberProfileLink.deleteMany({ where: { localId: localIdIn } }),
      prisma.localMemberClassChange.deleteMany({ where: { localId: localIdIn } }),
      prisma.auditLog.deleteMany({ where: { localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { localId: localIdIn } }),
      prisma.privacySetting.deleteMany({ where: { localId: localIdIn } }),
      prisma.memberProfile.deleteMany({ where: { localId: localIdIn } }),
      prisma.gatheringSession.deleteMany({ where: { userId } }),
      prisma.gatheringRecoveryCode.deleteMany({ where: { userId } }),
      prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: userId } }),
      prisma.gatheringLocalAffiliation.deleteMany({ where: { userId } }),
      prisma.gatheringProfile.deleteMany({ where: { userId } }),
      prisma.user.deleteMany({ where: { id: userId } }),
      prisma.local.deleteMany({ where: { id: localIdIn } }),
      prisma.district.deleteMany({ where: { id: districtId } }),
      prisma.gatheringAdminSession.deleteMany({ where: { adminId: { in: adminIds } } }),
      prisma.gatheringAdminAudit.deleteMany({ where: { actorAdminId: { in: adminIds } } }),
      prisma.gatheringAdminAccount.deleteMany({ where: { id: { in: adminIds } } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
});

describe('가입 승인 시 회원수첩 프로필 연결', () => {
  it('로컬 관리자 승인 시 본인 입력 정보로 프로필을 만들어 연결하고 회원수첩에 표시한다', async () => {
    const { account, membershipId } = await apply();
    const roster = await prisma.memberProfile.create({
      data: { localId, name: displayName, phone: account.phone },
    });
    const response = await approve(membershipId, 'OB');
    expect(response.statusCode, response.body).toBe(200);
    const membership = await prisma.localMembership.findUniqueOrThrow({ where: { id: membershipId } });
    expect(membership.memberProfileId).toBeTruthy();
    expect(membership.memberProfileId).not.toBe(roster.id);
    const profile = await prisma.memberProfile.findUniqueOrThrow({ where: { id: membership.memberProfileId! } });
    expect(profile).toMatchObject({
      localId, userId: account.id, name: displayName, phone: account.phone,
      memberClass: 'OB', status: 'ACTIVE', weddingAnniversary: null, spouseName: null,
    });
    expect(profile.birthDate?.toISOString().slice(0, 10)).toBe('1980-03-02');
    expect(await prisma.memberProfile.findUniqueOrThrow({ where: { id: roster.id } })).toEqual(roster);
    expect(await prisma.auditLog.count({
      where: { localId, targetId: membershipId, action: 'LOCAL_PROFILE_AUTO_LINKED' },
    })).toBe(1);

    const mine = await myProfile(account);
    expect(mine.statusCode, mine.body).toBe(200);
    const book = await memberBook(admin);
    expect(book.statusCode, book.body).toBe(200);
    expect(book.body).toContain(profile.id);
  });

  it('같은 사용자 소유의 기존 프로필이 있으면 새로 만들지 않고 연결한다', async () => {
    const { account, membershipId } = await apply();
    const own = await prisma.memberProfile.create({ data: { localId, userId: account.id, name: '가상 기존 본인 프로필' } });
    expect((await approve(membershipId)).statusCode).toBe(200);
    const membership = await prisma.localMembership.findUniqueOrThrow({ where: { id: membershipId } });
    expect(membership.memberProfileId).toBe(own.id);
    expect(await prisma.memberProfile.count({ where: { localId, userId: account.id } })).toBe(1);
    expect((await prisma.memberProfile.findUniqueOrThrow({ where: { id: own.id } })).memberClass).toBe('YB');
  });

  it('최초 관리자 지정으로 승인된 대기 회원도 프로필이 연결된다', async () => {
    const code = fixture + '-owner';
    const ownerLocal = await prisma.local.create({
      data: { districtId, code, slug: code, name: '가상 승인 프로필 owner', serviceEnabled: true, verificationState: 'CONFIRMED' },
    });
    localIds.push(ownerLocal.id);
    const { account, membershipId } = await apply(ownerLocal.id);
    const appointed = await app.inject({
      method: 'POST',
      url: '/api/gathering-admin/jc-orgs/locals/' + ownerLocal.id + '/owner',
      headers: root.headers,
      payload: { membershipId, identityVerified: true, memberClass: 'YB', note: '가상 지정' },
    });
    expect(appointed.statusCode, appointed.body).toBe(200);
    const membership = await prisma.localMembership.findUniqueOrThrow({ where: { id: membershipId } });
    expect(membership).toMatchObject({ status: 'ACTIVE', role: 'LOCAL_OWNER', memberProfileId: expect.any(String) });
    expect(await prisma.memberProfile.findUniqueOrThrow({ where: { id: membership.memberProfileId! } }))
      .toMatchObject({ userId: account.id, memberClass: 'YB', status: 'ACTIVE' });
    expect((await myProfile(account, ownerLocal.id)).statusCode).toBe(200);
  });

  it('이미 승인됐지만 프로필이 없는 기존 회원은 내 정보를 열 때 연결된다', async () => {
    const { account, membershipId } = await apply();
    const at = new Date('2026-01-01T00:00:00Z');
    await prisma.localMembership.update({
      where: { id: membershipId },
      data: { status: 'ACTIVE', memberClass: 'YB', joinedAt: at, approvedAt: at },
    });
    expect((await prisma.localMembership.findUniqueOrThrow({ where: { id: membershipId } })).memberProfileId).toBeNull();
    const first = await myProfile(account);
    expect(first.statusCode, first.body).toBe(200);
    const linked = await prisma.localMembership.findUniqueOrThrow({ where: { id: membershipId } });
    expect(linked.memberProfileId).toBeTruthy();
    expect((await myProfile(account)).statusCode).toBe(200);
    expect(await prisma.memberProfile.count({ where: { localId, userId: account.id } })).toBe(1);
  });
});
