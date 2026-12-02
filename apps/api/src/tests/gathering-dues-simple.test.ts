import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

let app: FastifyInstance;
const userIds: string[] = [];
const groupIds: string[] = [];

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  const group = { groupId: { in: groupIds } };
  await prisma.gatheringMemberDuePayment.deleteMany({ where: group });
  await prisma.gatheringFinanceTransaction.deleteMany({ where: group });
  await prisma.gatheringMemberDue.deleteMany({ where: group });
  await prisma.gatheringExecutiveTerm.deleteMany({ where: group });
  await prisma.gatheringInvite.deleteMany({ where: group });
  await prisma.gatheringRoleAssignment.deleteMany({ where: group });
  await prisma.gatheringMembership.deleteMany({ where: group });
  await prisma.gatheringFinanceYear.deleteMany({ where: group });
  await prisma.gatheringSubscriptionAudit.deleteMany({ where: group });
  await prisma.gatheringSubscription.deleteMany({ where: group });
  await prisma.gatheringGroup.deleteMany({ where: { id: { in: groupIds } } });
  await prisma.gatheringSession.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringRecoveryRequest.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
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
  return res.json() as { id: string; financeYear: { year: number } };
}

async function join(ownerToken: string, memberToken: string, groupId: string) {
  const invite = await app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/invites`,
    headers: auth(ownerToken),
    payload: { requiresApproval: false },
  });
  const accepted = await app.inject({
    method: 'POST',
    url: `/api/gathering/invites/${invite.json().token}/accept`,
    headers: auth(memberToken),
    payload: { directoryConsent: true },
  });
  expect(accepted.statusCode).toBe(200);
  return accepted.json() as { membershipId: string };
}

describe('STEP07b 회비 납부 단순화', () => {
  it('회원 선택 납부는 장부 거래 1건과 회원 납부 표시를 만든다', async () => {
    const owner = await register('회비회장');
    const member = await register('회비회원');
    const group = await createGroup(owner.tokens.accessToken, '회비 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    const paidAt = '2026-05-10T03:00:00.000Z';
    const due = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        paidAmountWon: 30_000,
        paidAt,
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    expect(due.statusCode).toBe(200);
    expect(due.json().transactionId).toBeTruthy();
    const txnCount = await prisma.gatheringFinanceTransaction.count({
      where: { groupId: group.id, label: { contains: '회비' } },
    });
    expect(txnCount).toBe(1);
    const summary = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/finance?year=${year}`,
      headers: auth(member.tokens.accessToken),
    });
    expect(summary.json().dues[0].paidAmountWon).toBe(30_000);
    expect(summary.json().incomeWon).toBe(30_000);
    expect(summary.json().balanceWon).toBe(30_000);
  });

  it('수동 이름 납부는 거래 1건과 manualPayerName으로 표시된다', async () => {
    const owner = await register('외부회장');
    const group = await createGroup(owner.tokens.accessToken, '외부 이름');
    const year = group.financeYear.year;
    const response = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        manualPayerName: '외부인 가',
        year,
        paidAmountWon: 12_000,
        paidAt: '2026-06-01T03:00:00.000Z',
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    expect(response.statusCode).toBe(200);
    const summary = (
      await app.inject({
        method: 'GET',
        url: `/api/gathering/groups/${group.id}/finance?year=${year}`,
        headers: auth(owner.tokens.accessToken),
      })
    ).json();
    expect(summary.dues).toEqual([
      expect.objectContaining({ manualPayerName: '외부인 가', paidAmountWon: 12_000, membershipId: null }),
    ]);
  });

  it('멱등 키 재시도는 거래·납부가 1건으로 유지된다', async () => {
    const owner = await register('멱등회장');
    const member = await register('멱등회원');
    const group = await createGroup(owner.tokens.accessToken, '멱등 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const key = randomUUID();
    const payload = {
      userId: member.user.id,
      year: group.financeYear.year,
      paidAmountWon: 5_000,
      paidAt: '2026-06-02T03:00:00.000Z',
      increment: true,
      idempotencyKey: key,
    };
    const first = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload,
    });
    const second = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload,
    });
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(second.json().transactionId).toBe(first.json().transactionId);
    expect(await prisma.gatheringFinanceTransaction.count({ where: { groupId: group.id } })).toBe(1);
    expect(await prisma.gatheringMemberDuePayment.count({ where: { groupId: group.id } })).toBe(1);
  });

  it('마감 연도는 409이고 재무 권한 없는 회원은 403이다', async () => {
    const owner = await register('권한회장');
    const member = await register('권한회원');
    const group = await createGroup(owner.tokens.accessToken, '권한 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    await prisma.gatheringFinanceYear.update({
      where: { groupId_year: { groupId: group.id, year: group.financeYear.year } },
      data: { status: 'CLOSED' },
    });
    const closed = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year: group.financeYear.year,
        paidAmountWon: 1000,
        paidAt: '2026-06-03T03:00:00.000Z',
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    expect(closed.statusCode).toBe(409);
    const denied = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(member.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year: group.financeYear.year,
        paidAmountWon: 1000,
        paidAt: '2026-06-03T03:00:00.000Z',
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    expect(denied.statusCode).toBe(403);
  });

  it('타 모임 membershipId는 차단한다', async () => {
    const ownerA = await register('A회장');
    const ownerB = await register('B회장');
    const member = await register('공용회원');
    const groupA = await createGroup(ownerA.tokens.accessToken, 'A모임');
    const groupB = await createGroup(ownerB.tokens.accessToken, 'B모임');
    await join(ownerB.tokens.accessToken, member.tokens.accessToken, groupB.id);
    const membershipB = await prisma.gatheringMembership.findFirstOrThrow({
      where: { groupId: groupB.id, userId: member.user.id },
      select: { id: true },
    });
    const denied = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${groupA.id}/finance/dues`,
      headers: auth(ownerA.tokens.accessToken),
      payload: {
        membershipId: membershipB.id,
        year: groupA.financeYear.year,
        paidAmountWon: 1000,
        paidAt: '2026-06-04T03:00:00.000Z',
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    expect(denied.statusCode).toBe(404);
  });

  it('구형(청구·납부) API는 장부 합계를 바꾸지 않는다', async () => {
    const owner = await register('구형회장');
    const member = await register('구형회원');
    const group = await createGroup(owner.tokens.accessToken, '구형 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    const before = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/finance?year=${year}`,
      headers: auth(owner.tokens.accessToken),
    });
    const due = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        amountWon: 20_000,
        paidAmountWon: 10_000,
      },
    });
    expect(due.statusCode).toBe(200);
    const after = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/finance?year=${year}`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(await prisma.gatheringFinanceTransaction.count({ where: { groupId: group.id } })).toBe(0);
    expect(after.json().duesWon).toBe(before.json().duesWon + 10_000);
    expect(after.json().incomeWon).toBe(before.json().incomeWon + 10_000);
  });
});