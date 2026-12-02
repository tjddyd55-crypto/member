import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';
import { GatheringAuditAction } from '../modules/gathering/constants.js';

let app: FastifyInstance;
const userIds: string[] = [];
const groupIds: string[] = [];

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  app = await buildApp();
  await app.ready();
});

beforeEach(() => {
  gatheringAuthLimiter.reset();
});

async function cleanup() {
  if (groupIds.length > 0) {
    await prisma.gatheringAuditLog.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringInvite.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringRoleAssignment.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringExecutiveTerm.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringMembership.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringFinanceYear.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringSubscriptionAudit.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringSubscription.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringTrialClaim.deleteMany({ where: { groupId: { in: groupIds } } });
    await prisma.gatheringGroup.deleteMany({ where: { id: { in: groupIds } } });
  }
  if (userIds.length > 0) {
    await prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
    await prisma.gatheringRoleAssignment.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringMembership.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringSession.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
}

afterAll(async () => {
  await cleanup();
  await app.close();
  await prisma.$disconnect();
});

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

async function register(name: string) {
  const phone = `010${Math.floor(10000000 + Math.random() * 89999999)}`;
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      name,
      phone,
      password: 'Passw0rd!',
      localJcName: '서울테스트',
      directoryConsent: true,
      birthDate: '1990-01-15',
      sex: 'MALE',
    },
  });
  expect(res.statusCode).toBe(200);
  userIds.push(res.json().user.id);
  return res.json() as { tokens: { accessToken: string }; user: { id: string } };
}

async function createGroup(token: string, name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/groups',
    headers: auth(token),
    payload: { name },
  });
  expect(res.statusCode).toBe(200);
  groupIds.push(res.json().id);
  return res.json() as { id: string; name: string };
}

async function joinGroup(ownerToken: string, memberToken: string, groupId: string) {
  const invite = await app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/invites`,
    headers: auth(ownerToken),
    payload: { requiresApproval: false },
  });
  expect(
    (
      await app.inject({
        method: 'POST',
        url: `/api/gathering/invites/${invite.json().token}/accept`,
        headers: auth(memberToken),
        payload: { directoryConsent: true },
      })
    ).statusCode,
  ).toBe(200);
}

async function assignRole(
  ownerToken: string,
  groupId: string,
  userId: string,
  role: 'SECRETARY' | 'TREASURER',
) {
  const res = await app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/officers`,
    headers: auth(ownerToken),
    payload: { userId, role },
  });
  expect(res.statusCode).toBe(200);
}

describe('모임 이름 PATCH', () => {
  it('회장만 이름을 바꾸고 감사 로그에 이름 본문은 남기지 않는다', async () => {
    const president = await register('이름회장');
    const secretary = await register('이름총무');
    const treasurer = await register('이름재무');
    const member = await register('이름회원');
    const outsider = await register('이름외부');
    const group = await createGroup(president.tokens.accessToken, '원래 이름');
    const otherGroup = await createGroup(outsider.tokens.accessToken, '다른 모임');
    await joinGroup(president.tokens.accessToken, secretary.tokens.accessToken, group.id);
    await joinGroup(president.tokens.accessToken, treasurer.tokens.accessToken, group.id);
    await joinGroup(president.tokens.accessToken, member.tokens.accessToken, group.id);
    await assignRole(president.tokens.accessToken, group.id, secretary.user.id, 'SECRETARY');
    await assignRole(president.tokens.accessToken, group.id, treasurer.user.id, 'TREASURER');

    const url = `/api/gathering/groups/${group.id}`;
    const renamed = await app.inject({
      method: 'PATCH',
      url,
      headers: auth(president.tokens.accessToken),
      payload: { name: '  새 모임 이름  ' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().name).toBe('새 모임 이름');
    const detail = await app.inject({ method: 'GET', url, headers: auth(president.tokens.accessToken) });
    expect(detail.json().name).toBe('새 모임 이름');

    const tooLong = await app.inject({
      method: 'PATCH',
      url,
      headers: auth(president.tokens.accessToken),
      payload: { name: '가'.repeat(41) },
    });
    expect(tooLong.statusCode).toBe(400);

    const blank = await app.inject({
      method: 'PATCH',
      url,
      headers: auth(president.tokens.accessToken),
      payload: { name: '   ' },
    });
    expect(blank.statusCode).toBe(400);

    for (const token of [
      secretary.tokens.accessToken,
      treasurer.tokens.accessToken,
      member.tokens.accessToken,
    ]) {
      const denied = await app.inject({
        method: 'PATCH',
        url,
        headers: auth(token),
        payload: { name: '몰래 바꿈' },
      });
      expect(denied.statusCode).toBe(403);
    }

    const cross = await app.inject({
      method: 'PATCH',
      url: `/api/gathering/groups/${otherGroup.id}`,
      headers: auth(president.tokens.accessToken),
      payload: { name: '침범' },
    });
    expect(cross.statusCode).not.toBe(200);
    const otherDetail = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${otherGroup.id}`,
      headers: auth(outsider.tokens.accessToken),
    });
    expect(otherDetail.json().name).toBe('다른 모임');

    const fiscal = await app.inject({
      method: 'PATCH',
      url,
      headers: auth(president.tokens.accessToken),
      payload: { fiscalStartMonth: 4 },
    });
    expect(fiscal.statusCode).toBe(400);

    const logs = await prisma.gatheringAuditLog.findMany({
      where: { groupId: group.id, action: GatheringAuditAction.GROUP_UPDATE },
      orderBy: { createdAt: 'desc' },
    });
    expect(logs.length).toBeGreaterThan(0);
    const meta = logs[0].metaJson ? (JSON.parse(logs[0].metaJson) as Record<string, unknown>) : {};
    expect(meta).toMatchObject({ field: 'name', previousLength: expect.any(Number), newLength: expect.any(Number) });
    expect(JSON.stringify(meta)).not.toContain('새 모임 이름');
    expect(JSON.stringify(meta)).not.toContain('원래 이름');
  });
});