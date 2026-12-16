import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';

let app: FastifyInstance;
const userIds: string[] = [];
const groupIds: string[] = [];

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

beforeEach(() => {
  gatheringAuthLimiter.reset();
});

afterAll(async () => {
  const group = { groupId: { in: groupIds } };
  await prisma.gatheringFinanceCloseSnapshot.deleteMany({ where: group });
  await prisma.gatheringHandover.deleteMany({ where: group });
  await prisma.gatheringAuditLog.deleteMany({ where: group });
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
  await prisma.gatheringNotification.deleteMany({ where: { groupId: { in: groupIds } } });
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
  return accepted.json() as { membershipId: string; userId: string };
}

describe('STEP07b 회비 납부 단순화', () => {
  it('회원 선택 납부는 장부 거래 1건과 회원 납부 표시를 만든다', async () => {
    const owner = await register('회비회장');
    const member = await register('회비회원');
    const group = await createGroup(owner.tokens.accessToken, '회비 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    const paidAt = `${year}-05-10T03:00:00.000Z`;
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
        paidAt: `${year}-06-01T03:00:00.000Z`,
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
      paidAt: `${group.financeYear.year}-06-02T03:00:00.000Z`,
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
        paidAt: `${group.financeYear.year}-06-03T03:00:00.000Z`,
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
        paidAt: `${group.financeYear.year}-06-03T03:00:00.000Z`,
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
        paidAt: `${groupA.financeYear.year}-06-04T03:00:00.000Z`,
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

  it('동시 멱등 요청은 거래·결제 1건과 같은 transactionId를 반환한다', async () => {
    const owner = await register('경합회장');
    const member = await register('경합회원');
    const group = await createGroup(owner.tokens.accessToken, '경합 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const key = randomUUID();
    const payload = {
      userId: member.user.id,
      year: group.financeYear.year,
      paidAmountWon: 7_000,
      paidAt: `${group.financeYear.year}-06-05T03:00:00.000Z`,
      increment: true,
      idempotencyKey: key,
    };
    const url = `/api/gathering/groups/${group.id}/finance/dues`;
    const headers = auth(owner.tokens.accessToken);
    const [first, second] = await Promise.all([
      app.inject({ method: 'POST', url, headers, payload }),
      app.inject({ method: 'POST', url, headers, payload }),
    ]);
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(first.json().transactionId).toBeTruthy();
    expect(second.json().transactionId).toBe(first.json().transactionId);
    expect(await prisma.gatheringFinanceTransaction.count({ where: { groupId: group.id } })).toBe(1);
    expect(await prisma.gatheringMemberDuePayment.count({ where: { groupId: group.id } })).toBe(1);
  });

  it('회비 연동 거래 삭제 후 합계·미납 목록이 일관된다', async () => {
    const owner = await register('삭제회장');
    const member = await register('삭제회원');
    const group = await createGroup(owner.tokens.accessToken, '삭제 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    const paid = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        paidAmountWon: 25_000,
        paidAt: `${year}-06-06T03:00:00.000Z`,
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    expect(paid.statusCode).toBe(200);
    const transactionId = paid.json().transactionId as string;
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/gathering/groups/${group.id}/transactions/${transactionId}`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(deleted.statusCode).toBe(200);
    const summary = (
      await app.inject({
        method: 'GET',
        url: `/api/gathering/groups/${group.id}/finance?year=${year}`,
        headers: auth(owner.tokens.accessToken),
      })
    ).json();
    expect(summary.incomeWon).toBe(0);
    expect(summary.balanceWon).toBe(0);
    expect(summary.dues.find((row: { paidAmountWon: number }) => row.paidAmountWon > 0)).toBeUndefined();
  });

  it('구형 납부가 있는 회원의 회비 연동 거래를 삭제·수정해도 구형 납부액은 보존된다', async () => {
    const owner = await register('혼합회장');
    const member = await register('혼합회원');
    const group = await createGroup(owner.tokens.accessToken, '혼합 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    const legacy = await app.inject({
      method: 'POST',
      url: `${base}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: { userId: member.user.id, year, amountWon: 30_000, paidAmountWon: 30_000 },
    });
    expect(legacy.statusCode).toBe(200);
    const summaryOf = async () =>
      (await app.inject({ method: 'GET', url: `${base}/finance?year=${year}`, headers: auth(owner.tokens.accessToken) })).json();
    const before = await summaryOf();
    const paid = await app.inject({
      method: 'POST',
      url: `${base}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        paidAmountWon: 10_000,
        paidAt: `${year}-06-09T03:00:00.000Z`,
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    expect(paid.statusCode).toBe(200);
    const due = await prisma.gatheringMemberDue.findFirstOrThrow({ where: { groupId: group.id, userId: member.user.id } });
    expect(due.paidAmountWon).toBe(40_000);
    expect((await summaryOf()).incomeWon).toBe(before.incomeWon + 10_000);

    const deleted = await app.inject({
      method: 'DELETE',
      url: `${base}/transactions/${paid.json().transactionId}`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(deleted.statusCode).toBe(200);
    const afterDelete = await prisma.gatheringMemberDue.findUniqueOrThrow({ where: { id: due.id } });
    expect(afterDelete.paidAmountWon).toBe(30_000);
    const after = await summaryOf();
    expect(after.incomeWon).toBe(before.incomeWon);
    expect(after.balanceWon).toBe(before.balanceWon);
  });

  it('회비 연동 거래 금액 수정은 결제·Due와 동기화하고 연도·방향 변경은 거절한다', async () => {
    const owner = await register('수정회장');
    const member = await register('수정회원');
    const group = await createGroup(owner.tokens.accessToken, '수정 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    const paid = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        paidAmountWon: 10_000,
        paidAt: `${year}-06-07T03:00:00.000Z`,
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    const transactionId = paid.json().transactionId as string;
    const updated = await app.inject({
      method: 'PUT',
      url: `/api/gathering/groups/${group.id}/transactions/${transactionId}`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        direction: 'INCOME',
        label: '회비 · 수정회원',
        amountWon: 12_000,
        paidAt: `${year}-06-07T03:00:00.000Z`,
      },
    });
    expect(updated.statusCode).toBe(200);
    const summary = (
      await app.inject({
        method: 'GET',
        url: `/api/gathering/groups/${group.id}/finance?year=${year}`,
        headers: auth(owner.tokens.accessToken),
      })
    ).json();
    expect(summary.dues[0].paidAmountWon).toBe(12_000);
    expect(summary.dues[0].amountWon).toBe(12_000);
    expect(summary.dues[0].status).toBe('PAID');
    expect(summary.incomeWon).toBe(12_000);
    const rejectYear = await app.inject({
      method: 'PUT',
      url: `/api/gathering/groups/${group.id}/transactions/${transactionId}`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        direction: 'INCOME',
        label: '회비 · 수정회원',
        amountWon: 12_000,
        paidAt: '2027-01-10T03:00:00.000Z',
        year,
      },
    });
    expect(rejectYear.statusCode).toBe(409);
    expect(rejectYear.json().error.code).toBe('DUE_LINKED_TRANSACTION');
    const rejectDirection = await app.inject({
      method: 'PUT',
      url: `/api/gathering/groups/${group.id}/transactions/${transactionId}`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        direction: 'EXPENSE',
        label: '회비 · 수정회원',
        amountWon: 12_000,
        paidAt: `${year}-06-07T03:00:00.000Z`,
      },
    });
    expect(rejectDirection.statusCode).toBe(409);
    expect(rejectDirection.json().error.code).toBe('DUE_LINKED_TRANSACTION');
  });

  it('연동 거래 금액을 줄이면 청구액·상태가 함께 내려가 가짜 미납이 없다', async () => {
    const owner = await register('감액회장');
    const member = await register('감액회원');
    const group = await createGroup(owner.tokens.accessToken, '감액 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    const paid = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        paidAmountWon: 10_000,
        paidAt: `${year}-06-07T03:00:00.000Z`,
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    const transactionId = paid.json().transactionId as string;
    await app.inject({
      method: 'PUT',
      url: `/api/gathering/groups/${group.id}/transactions/${transactionId}`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        direction: 'INCOME',
        label: '회비 · 감액회원',
        amountWon: 5_000,
        paidAt: `${year}-06-07T03:00:00.000Z`,
      },
    });
    const summary = (
      await app.inject({
        method: 'GET',
        url: `/api/gathering/groups/${group.id}/finance?year=${year}`,
        headers: auth(owner.tokens.accessToken),
      })
    ).json();
    expect(summary.dues[0]).toMatchObject({
      paidAmountWon: 5_000,
      amountWon: 5_000,
      status: 'PAID',
    });
  });

  it('연동만 기록한 Due는 거래 삭제 후 미납 0·paidAt null이다', async () => {
    const owner = await register('신규삭제회장');
    const member = await register('신규삭제회원');
    const group = await createGroup(owner.tokens.accessToken, '신규삭제 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    const paid = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        paidAmountWon: 15_000,
        paidAt: `${year}-06-10T03:00:00.000Z`,
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    await app.inject({
      method: 'DELETE',
      url: `/api/gathering/groups/${group.id}/transactions/${paid.json().transactionId}`,
      headers: auth(owner.tokens.accessToken),
    });
    const due = await prisma.gatheringMemberDue.findFirstOrThrow({
      where: { groupId: group.id, userId: member.user.id },
    });
    expect(due).toMatchObject({
      paidAmountWon: 0,
      amountWon: 0,
      paidAt: null,
      status: 'UNPAID',
    });
  });

  it('구형 부분납·연동 병행 시 연동 삭제·수정 후 구형 paidAt·PARTIAL이 유지된다', async () => {
    const owner = await register('스냅회장');
    const member = await register('스냅회원');
    const group = await createGroup(owner.tokens.accessToken, '스냅 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    const legacyPaidAt = `${year}-09-15T03:00:00.000Z`;
    const linkedPaidAt = `${year}-06-20T03:00:00.000Z`;
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        amountWon: 30_000,
        paidAmountWon: 10_000,
        paidAt: legacyPaidAt,
      },
    });
    const paid = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        paidAmountWon: 5_000,
        paidAt: linkedPaidAt,
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    const transactionId = paid.json().transactionId as string;
    const dueAfterLink = await prisma.gatheringMemberDue.findFirstOrThrow({
      where: { groupId: group.id, userId: member.user.id },
    });
    expect(dueAfterLink.paidAmountWon).toBe(15_000);
    expect(dueAfterLink.amountWon).toBe(30_000);
    expect(dueAfterLink.paidAt?.toISOString()).toBe(legacyPaidAt);

    await app.inject({
      method: 'PUT',
      url: `/api/gathering/groups/${group.id}/transactions/${transactionId}`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        direction: 'INCOME',
        label: '회비 · 스냅회원',
        amountWon: 4_000,
        paidAt: linkedPaidAt,
      },
    });
    const dueAfterEdit = await prisma.gatheringMemberDue.findUniqueOrThrow({
      where: { id: dueAfterLink.id },
    });
    expect(dueAfterEdit.paidAmountWon).toBe(14_000);
    expect(dueAfterEdit.paidAt?.toISOString()).toBe(legacyPaidAt);

    await app.inject({
      method: 'DELETE',
      url: `/api/gathering/groups/${group.id}/transactions/${transactionId}`,
      headers: auth(owner.tokens.accessToken),
    });
    const restored = await prisma.gatheringMemberDue.findUniqueOrThrow({ where: { id: dueAfterLink.id } });
    expect(restored).toMatchObject({
      amountWon: 30_000,
      paidAmountWon: 10_000,
      status: 'PARTIAL',
    });
    expect(restored.paidAt?.toISOString()).toBe(legacyPaidAt);
  });

  it('장부 연동 Due는 구형 절대값 upsert로 paidAmountWon 변경을 막는다', async () => {
    const owner = await register('보호회장');
    const member = await register('보호회원');
    const group = await createGroup(owner.tokens.accessToken, '보호 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        paidAmountWon: 8_000,
        paidAt: `${year}-06-08T03:00:00.000Z`,
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    const blocked = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: member.user.id,
        year,
        amountWon: 10_000,
        paidAmountWon: 9_000,
        paidAt: `${year}-06-08T03:00:00.000Z`,
      },
    });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.code).toBe('DUE_LEDGER_PROTECTED');
  });

  it('신형 회비 결제 연도 인계 마감 closingBalance는 거래+구형 회비만 1회 집계한다', async () => {
    const owner = await register('마감회장');
    const next = await register('마감차기');
    const memberA = await register('마감회원A');
    const memberB = await register('마감회원B');
    const group = await createGroup(owner.tokens.accessToken, '마감 모임');
    await join(owner.tokens.accessToken, next.tokens.accessToken, group.id);
    await join(owner.tokens.accessToken, memberA.tokens.accessToken, group.id);
    await join(owner.tokens.accessToken, memberB.tokens.accessToken, group.id);
    const year = group.financeYear.year;
    const paidAt = `${year}-06-09T03:00:00.000Z`;
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: memberA.user.id,
        year,
        paidAmountWon: 40_000,
        paidAt,
        increment: true,
        idempotencyKey: randomUUID(),
      },
    });
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/finance/dues`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        userId: memberB.user.id,
        year,
        amountWon: 50_000,
        paidAmountWon: 5_000,
      },
    });
    const nominated = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/handover`,
      headers: auth(owner.tokens.accessToken),
      payload: { toUserId: next.user.id, idempotencyKey: randomUUID() },
    });
    const handoverId = nominated.json().id as string;
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/handover/${handoverId}/accept`,
      headers: auth(next.tokens.accessToken),
    });
    const view = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/handover`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(view.json().preview.balanceWon).toBe(45_000);
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/handover/${handoverId}/confirm`,
      headers: auth(owner.tokens.accessToken),
      payload: view.json().preview,
    });
    const closed = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/handover/${handoverId}/finalize`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(closed.statusCode).toBe(200);
    expect(closed.json().balanceWon).toBe(45_000);
    const nextYear = await prisma.gatheringFinanceYear.findFirst({
      where: { groupId: group.id, status: 'OPEN' },
    });
    expect(nextYear?.openingBalanceWon).toBe(45_000);
  });
});