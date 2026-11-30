import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { fiscalYearRange, presentYearTotals, summarizeFinance } from '@member/gathering-domain';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { loadHandoverFacts } from '../modules/gathering/handover/facts.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';
import { MemoryObjectStorage } from '../modules/gathering/storage/memory.js';
import { useObjectStorage } from '../modules/gathering/storage/r2.js';

let app: FastifyInstance;
let storage: MemoryObjectStorage;
const userIds: string[] = [];
const groupIds: string[] = [];

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  app = await buildApp();
  await app.ready();
});

beforeEach(() => {
  gatheringAuthLimiter.reset();
  storage = new MemoryObjectStorage();
  useObjectStorage(storage);
});

afterAll(async () => {
  useObjectStorage('default');
  await cleanup();
  await app.close();
  await prisma.$disconnect();
});

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

function pdf(size: number) {
  const body = Buffer.alloc(size, 0x20);
  body.write('%PDF-1.4', 0);
  return body;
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
}

async function assignTreasurer(ownerToken: string, treasurerToken: string, groupId: string, treasurerId: string) {
  await app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/officers`,
    headers: auth(ownerToken),
    payload: { userId: treasurerId, role: 'TREASURER' },
  });
}

describe('통합 장부·표시용 합계 (HA-06)', () => {
  it('S1: 기본 연도 합계와 행사 장부 부분집합', async () => {
    const owner = await register('장부회장S1');
    const member = await register('회원S1');
    const treasurer = await register('총무S1');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '장부 S1');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, member.tokens.accessToken, group.id);
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignTreasurer(token, treasurer.tokens.accessToken, group.id, treasurer.user.id);
    const paidAt = `${year}-06-15T03:00:00.000Z`;
    const event = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: 'E1', startsAt: paidAt, place: '예시 장소' },
    });
    const eventId = event.json().id as string;
    const post = (path: string, payload: object) =>
      app.inject({ method: 'POST', url: path, headers: auth(treasurer.tokens.accessToken), payload });
    await post(`${base}/finance/general-transactions`, {
      direction: 'INCOME', label: '일반 수입', amountWon: 100_000, paidAt, year,
    });
    await post(`${base}/events/${eventId}/transactions`, {
      direction: 'INCOME', label: 'E1 수입', amountWon: 50_000, paidAt,
    });
    await post(`${base}/finance/general-transactions`, {
      direction: 'EXPENSE', label: '일반 지출', amountWon: 30_000, paidAt, year,
    });
    await post(`${base}/events/${eventId}/transactions`, {
      direction: 'EXPENSE', label: 'E1 지출', amountWon: 20_000, paidAt,
    });
    await post(`${base}/finance/dues`, {
      year, userId: member.user.id, amountWon: 40_000, paidAmountWon: 40_000, paidAt,
    });
    const summary = await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${year}`,
      headers: auth(token),
    });
    const body = summary.json();
    expect(body).toMatchObject({
      incomeWon: 190_000,
      expenseWon: 50_000,
      balanceWon: body.openingBalanceWon + 140_000,
    });
    expect(body.presentTotals.balanceWon).toBe(body.balanceWon);
    const eventLedger = await app.inject({
      method: 'GET',
      url: `${base}/finance/years/${year}/events/${eventId}/ledger`,
      headers: auth(token),
    });
    expect(eventLedger.json()).toMatchObject({
      incomeWon: 50_000,
      expenseWon: 20_000,
      balanceWon: 30_000,
    });
    const eventIncomeSum = body.events.reduce((sum: number, row: { incomeWon: number }) => sum + row.incomeWon, 0);
    expect(eventIncomeSum).toBeLessThanOrEqual(body.presentTotals.incomeWon);
  });

  it('S2: 인계 이월 표시와 수동 이월 차단', async () => {
    const owner = await register('장부회장S2');
    const next = await register('차기S2');
    const treasurer = await register('총무S2');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '장부 S2');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, next.tokens.accessToken, group.id);
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignTreasurer(token, treasurer.tokens.accessToken, group.id, treasurer.user.id);
    const paidAt = `${year}-08-01T03:00:00.000Z`;
    const post = (payload: object) =>
      app.inject({
        method: 'POST',
        url: `${base}/finance/general-transactions`,
        headers: auth(treasurer.tokens.accessToken),
        payload,
      });
    await post({ direction: 'INCOME', label: '수입', amountWon: 500_000, paidAt, year });
    await post({ direction: 'EXPENSE', label: '지출', amountWon: 200_000, paidAt, year });
    const financeYear = await prisma.gatheringFinanceYear.findUniqueOrThrow({
      where: { groupId_year: { groupId: group.id, year } },
    });
    const factsBefore = await loadHandoverFacts(prisma, financeYear);
    const handover = await app.inject({
      method: 'POST',
      url: `${base}/handover`,
      headers: auth(token),
      payload: { toUserId: next.user.id, idempotencyKey: `s2-${group.id}` },
    });
    const handoverId = handover.json().id as string;
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/accept`,
      headers: auth(next.tokens.accessToken),
    });
    const preview = await app.inject({ method: 'GET', url: `${base}/handover`, headers: auth(token) });
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/confirm`,
      headers: auth(token),
      payload: preview.json().preview,
    });
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/finalize`,
      headers: auth(token),
    });
    const factsAfter = await loadHandoverFacts(prisma, financeYear);
    expect(factsAfter.fingerprint).toBe(factsBefore.fingerprint);
    const nextYear = year + 1;
    const nextPaidAt = `${nextYear}-03-01T03:00:00.000Z`;
    const presidentPost = (payload: object) =>
      app.inject({
        method: 'POST',
        url: `${base}/finance/general-transactions`,
        headers: auth(next.tokens.accessToken),
        payload,
      });
    await presidentPost({ direction: 'INCOME', label: '올해 수입', amountWon: 100_000, paidAt: nextPaidAt, year: nextYear });
    await presidentPost({ direction: 'EXPENSE', label: '올해 지출', amountWon: 50_000, paidAt: nextPaidAt, year: nextYear });
    const summary = await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${nextYear}`,
      headers: auth(token),
    }).then((res) => res.json());
    expect(summary.presentTotals).toMatchObject({
      totalIncomeWon: 400_000,
      totalExpenseWon: 50_000,
      balanceWon: 350_000,
      carryOverIncomeWon: 300_000,
    });
    expect(summary.presentTotals.balanceWon).toBe(summary.balanceWon);
    const denied = await presidentPost({
      direction: 'INCOME',
      label: '수동 이월',
      amountWon: 1,
      paidAt: nextPaidAt,
      year: nextYear,
      kind: 'CARRY_OVER',
    });
    expect(denied.statusCode).toBe(409);
    expect(denied.json().error.code).toBe('CARRY_OVER_USE_HANDOVER');
  });

  it('S3: 결손 이월 표시', async () => {
    const owner = await register('장부회장S3');
    const next = await register('차기S3');
    const treasurer = await register('총무S3');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '장부 S3');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, next.tokens.accessToken, group.id);
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignTreasurer(token, treasurer.tokens.accessToken, group.id, treasurer.user.id);
    const paidAt = `${year}-04-01T03:00:00.000Z`;
    const post = (payload: object) =>
      app.inject({
        method: 'POST',
        url: `${base}/finance/general-transactions`,
        headers: auth(treasurer.tokens.accessToken),
        payload,
      });
    await post({ direction: 'INCOME', label: '수입', amountWon: 100_000, paidAt, year });
    await post({ direction: 'EXPENSE', label: '지출', amountWon: 150_000, paidAt, year });
    const handover = await app.inject({
      method: 'POST',
      url: `${base}/handover`,
      headers: auth(token),
      payload: { toUserId: next.user.id, idempotencyKey: `s3-${group.id}` },
    });
    const handoverId = handover.json().id as string;
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/accept`,
      headers: auth(next.tokens.accessToken),
    });
    const preview = await app.inject({ method: 'GET', url: `${base}/handover`, headers: auth(token) });
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/confirm`,
      headers: auth(token),
      payload: preview.json().preview,
    });
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/finalize`,
      headers: auth(token),
    });
    const nextYear = year + 1;
    const summary = await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${nextYear}`,
      headers: auth(token),
    }).then((res) => res.json());
    expect(summary.openingBalanceWon).toBe(-50_000);
    expect(summary.presentTotals).toMatchObject({
      totalIncomeWon: 0,
      totalExpenseWon: 50_000,
      balanceWon: -50_000,
      deficitCarryOverWon: 50_000,
    });
    expect(summary.presentTotals.balanceWon).toBe(summary.balanceWon);
    const ledger = await app.inject({
      method: 'GET',
      url: `${base}/finance/years/${nextYear}/ledger`,
      headers: auth(token),
    }).then((res) => res.json());
    expect(ledger.items.some((row: { entryType: string }) => row.entryType === 'DEFICIT_CARRY_OVER')).toBe(true);
  });

  it('S4: 첫 해 수동 이월 검증', async () => {
    const owner = await register('장부회장S4');
    const treasurer = await register('총무S4');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '장부 S4');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignTreasurer(token, treasurer.tokens.accessToken, group.id, treasurer.user.id);
    const paidAt = `${year}-02-01T03:00:00.000Z`;
    const general = `${base}/finance/general-transactions`;
    const ok = await app.inject({
      method: 'POST',
      url: general,
      headers: auth(treasurer.tokens.accessToken),
      payload: {
        direction: 'INCOME',
        label: '앱 도입 이월',
        amountWon: 500_000,
        paidAt,
        year,
        kind: 'CARRY_OVER',
        carryOverSourceYear: year - 1,
      },
    });
    expect(ok.statusCode).toBe(200);
    const carryOverId = ok.json().id as string;
    expect((await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${year}`,
      headers: auth(token),
    })).json().balanceWon).toBe(500_000);
    const patched = await app.inject({
      method: 'PUT',
      url: `${base}/transactions/${carryOverId}`,
      headers: auth(treasurer.tokens.accessToken),
      payload: {
        direction: 'INCOME',
        label: '라벨만 수정',
        amountWon: 500_000,
        paidAt,
        year,
      },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().kind).toBe('CARRY_OVER');
    expect(patched.json().carryOverSourceYear).toBe(year - 1);
    const kindChange = await app.inject({
      method: 'PUT',
      url: `${base}/transactions/${carryOverId}`,
      headers: auth(treasurer.tokens.accessToken),
      payload: {
        direction: 'INCOME',
        label: '일반으로 바꾸기',
        amountWon: 500_000,
        paidAt,
        year,
        kind: 'GENERAL',
      },
    });
    expect(kindChange.statusCode).toBe(400);
    expect(kindChange.json().error.code).toBe('TRANSACTION_KIND_IMMUTABLE');
    const dup = await app.inject({
      method: 'POST',
      url: general,
      headers: auth(treasurer.tokens.accessToken),
      payload: {
        direction: 'INCOME', label: '두 번째', amountWon: 1, paidAt, year, kind: 'CARRY_OVER',
      },
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('CARRY_OVER_DUPLICATE');
    const expense = await app.inject({
      method: 'POST',
      url: general,
      headers: auth(treasurer.tokens.accessToken),
      payload: {
        direction: 'EXPENSE', label: '이월 지출', amountWon: 1, paidAt, year, kind: 'CARRY_OVER',
      },
    });
    expect(expense.statusCode).toBe(400);
    const owner2 = await register('장부회장S4b');
    const treasurer2 = await register('총무S4b');
    const group2 = await createGroup(owner2.tokens.accessToken, '장부 S4b');
    const year2 = group2.financeYear.year;
    const base2 = `/api/gathering/groups/${group2.id}`;
    await join(owner2.tokens.accessToken, treasurer2.tokens.accessToken, group2.id);
    await assignTreasurer(owner2.tokens.accessToken, treasurer2.tokens.accessToken, group2.id, treasurer2.user.id);
    const priorYear = year2 - 1;
    const { startsAt, endsAt } = fiscalYearRange(priorYear);
    await prisma.gatheringFinanceYear.create({
      data: {
        groupId: group2.id,
        year: priorYear,
        status: 'CLOSED',
        startsAt,
        endsAt,
        openingBalanceWon: 0,
        closedAt: new Date(),
      },
    });
    const blocked = await app.inject({
      method: 'POST',
      url: `${base2}/finance/general-transactions`,
      headers: auth(treasurer2.tokens.accessToken),
      payload: {
        direction: 'INCOME',
        label: '이전 연도 있음',
        amountWon: 1,
        paidAt: `${year2}-05-01T03:00:00.000Z`,
        year: year2,
        kind: 'CARRY_OVER',
      },
    });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.code).toBe('CARRY_OVER_ALREADY_APPLIED');
  });

  it('S5: 찬조 요약과 합계 불변', async () => {
    const owner = await register('장부회장S5');
    const member = await register('회원AS5');
    const treasurer = await register('총무S5');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '장부 S5');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, member.tokens.accessToken, group.id);
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignTreasurer(token, treasurer.tokens.accessToken, group.id, treasurer.user.id);
    const paidAt = `${year}-06-15T03:00:00.000Z`;
    const event = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: 'E1', startsAt: paidAt },
    });
    const eventId = event.json().id as string;
    const postTxn = (payload: object) =>
      app.inject({
        method: 'POST',
        url: `${base}/finance/general-transactions`,
        headers: auth(treasurer.tokens.accessToken),
        payload,
      });
    await postTxn({ direction: 'INCOME', label: '일반', amountWon: 100_000, paidAt, year });
    await app.inject({
      method: 'POST',
      url: `${base}/events/${eventId}/transactions`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { direction: 'INCOME', label: 'E1', amountWon: 50_000, paidAt },
    });
    await postTxn({ direction: 'EXPENSE', label: '일반 지출', amountWon: 30_000, paidAt, year });
    await app.inject({
      method: 'POST',
      url: `${base}/events/${eventId}/transactions`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { direction: 'EXPENSE', label: 'E1 지출', amountWon: 20_000, paidAt },
    });
    await app.inject({
      method: 'POST',
      url: `${base}/finance/dues`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { year, userId: member.user.id, amountWon: 40_000, paidAmountWon: 40_000, paidAt },
    });
    const before = (await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${year}`,
      headers: auth(token),
    })).json();
    const financeYear = await prisma.gatheringFinanceYear.findUniqueOrThrow({
      where: { groupId_year: { groupId: group.id, year } },
    });
    const factsBefore = await loadHandoverFacts(prisma, financeYear);
    const membership = await prisma.gatheringMembership.findUniqueOrThrow({
      where: { groupId_userId: { groupId: group.id, userId: member.user.id } },
    });
    const sponsorPath = `${base}/finance/years/${year}/sponsorships`;
    await app.inject({
      method: 'POST',
      url: sponsorPath,
      headers: auth(treasurer.tokens.accessToken),
      payload: {
        kind: 'CHANJO',
        title: '회원 A 찬조',
        providerMembershipId: membership.id,
        eventId,
        valueWon: 300_000,
        occurredAt: paidAt,
      },
    });
    await app.inject({
      method: 'POST',
      url: sponsorPath,
      headers: auth(treasurer.tokens.accessToken),
      payload: {
        kind: 'HYEOPCHAN',
        title: '외부 협찬',
        providerName: '외부 업체 가',
        quantity: '2개',
        occurredAt: paidAt,
      },
    });
    const after = (await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${year}`,
      headers: auth(token),
    })).json();
    expect(after.incomeWon).toBe(before.incomeWon);
    expect(after.sponsorshipSummary).toEqual({ count: 2, valuedCount: 1, valuedSumWon: 300_000 });
    const factsAfter = await loadHandoverFacts(prisma, financeYear);
    expect(factsAfter.fingerprint).toBe(factsBefore.fingerprint);
  });

  it('S6: 과거 연도 격리', async () => {
    const owner = await register('장부회장S6');
    const treasurer = await register('총무S6');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '장부 S6');
    const year = group.financeYear.year;
    const priorYear = year - 1;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignTreasurer(token, treasurer.tokens.accessToken, group.id, treasurer.user.id);
    const priorRange = fiscalYearRange(priorYear);
    const prior = await prisma.gatheringFinanceYear.create({
      data: {
        groupId: group.id,
        year: priorYear,
        status: 'CLOSED',
        startsAt: priorRange.startsAt,
        endsAt: priorRange.endsAt,
        openingBalanceWon: 0,
        closedAt: new Date(),
      },
    });
    await prisma.gatheringFinanceTransaction.create({
      data: {
        groupId: group.id,
        financeYearId: prior.id,
        direction: 'INCOME',
        label: '2025 거래',
        amountWon: 77_000,
        paidAt: new Date(`${priorYear}-05-01T03:00:00.000Z`),
        createdByUserId: owner.user.id,
      },
    });
    const paidAt = `${year}-05-01T03:00:00.000Z`;
    await app.inject({
      method: 'POST',
      url: `${base}/finance/general-transactions`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { direction: 'INCOME', label: '2026 거래', amountWon: 11_000, paidAt, year },
    });
    const summary = (await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${year}`,
      headers: auth(token),
    })).json();
    expect(summary.incomeWon).toBe(11_000);
    const ledger = (await app.inject({
      method: 'GET',
      url: `${base}/finance/years/${year}/ledger`,
      headers: auth(token),
    })).json();
    expect(ledger.items.every((row: { label: string }) => row.label !== '2025 거래')).toBe(true);
    const past = (await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${priorYear}`,
      headers: auth(token),
    })).json();
    expect(past.general.items).toHaveLength(1);
    expect(past.general.items[0].label).toBe('2025 거래');
  });

  it('S7: 회비 1회 합산과 DUES_TOTAL 줄', async () => {
    const owner = await register('장부회장S7');
    const member = await register('회원S7');
    const treasurer = await register('총무S7');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '장부 S7');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, member.tokens.accessToken, group.id);
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignTreasurer(token, treasurer.tokens.accessToken, group.id, treasurer.user.id);
    const paidAt = `${year}-07-01T03:00:00.000Z`;
    await app.inject({
      method: 'POST',
      url: `${base}/finance/dues`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { year, userId: member.user.id, amountWon: 40_000, paidAmountWon: 40_000, paidAt },
    });
    const summary = (await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${year}`,
      headers: auth(token),
    })).json();
    expect(summary.duesWon).toBe(40_000);
    expect(summary.incomeWon).toBe(40_000);
    const ledger = (await app.inject({
      method: 'GET',
      url: `${base}/finance/years/${year}/ledger`,
      headers: auth(token),
    })).json();
    const duesLine = ledger.items.find((row: { entryType: string }) => row.entryType === 'DUES_TOTAL');
    expect(duesLine?.amountWon).toBe(40_000);
    const signed = ledger.items.reduce((total: number, row: { affectsBalance: boolean; direction: string; amountWon: number }) => {
      if (!row.affectsBalance) return total;
      return row.direction === 'INCOME' ? total + row.amountWon : total - row.amountWon;
    }, 0);
    expect(signed).toBe(summary.incomeWon - summary.expenseWon);
  });

  it('S8: 마감 연도 쓰기 409', async () => {
    const owner = await register('장부회장S8');
    const next = await register('차기S8');
    const treasurer = await register('총무S8');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '장부 S8');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, next.tokens.accessToken, group.id);
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignTreasurer(token, treasurer.tokens.accessToken, group.id, treasurer.user.id);
    const handover = await app.inject({
      method: 'POST',
      url: `${base}/handover`,
      headers: auth(token),
      payload: { toUserId: next.user.id, idempotencyKey: `s8-${group.id}` },
    });
    const handoverId = handover.json().id as string;
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/accept`,
      headers: auth(next.tokens.accessToken),
    });
    const preview = await app.inject({ method: 'GET', url: `${base}/handover`, headers: auth(token) });
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/confirm`,
      headers: auth(token),
      payload: preview.json().preview,
    });
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/finalize`,
      headers: auth(token),
    });
    const closedYear = year;
    const paidAt = `${closedYear}-05-01T03:00:00.000Z`;
    const deniedTxn = await app.inject({
      method: 'POST',
      url: `${base}/finance/general-transactions`,
      headers: auth(next.tokens.accessToken),
      payload: { direction: 'INCOME', label: '금지', amountWon: 1, paidAt, year: closedYear },
    });
    expect(deniedTxn.json().error.code).toBe('FINANCE_YEAR_CLOSED');
    const deniedSponsor = await app.inject({
      method: 'POST',
      url: `${base}/finance/years/${closedYear}/sponsorships`,
      headers: auth(next.tokens.accessToken),
      payload: { kind: 'CHANJO', title: '찬조', providerName: '가상', occurredAt: paidAt },
    });
    expect(deniedSponsor.json().error.code).toBe('FINANCE_YEAR_CLOSED');
  });

  it('아카이브: 인계 완료 연도와 다음 연도 기초잔액 일치', async () => {
    const owner = await register('장부회장ARC');
    const next = await register('차기ARC');
    const treasurer = await register('총무ARC');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '장부 ARC');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, next.tokens.accessToken, group.id);
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignTreasurer(token, treasurer.tokens.accessToken, group.id, treasurer.user.id);
    const paidAt = `${year}-09-01T03:00:00.000Z`;
    await app.inject({
      method: 'POST',
      url: `${base}/finance/general-transactions`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { direction: 'INCOME', label: '수입', amountWon: 120_000, paidAt, year },
    });
    const handover = await app.inject({
      method: 'POST',
      url: `${base}/handover`,
      headers: auth(token),
      payload: { toUserId: next.user.id, idempotencyKey: `arc-${group.id}` },
    });
    const handoverId = handover.json().id as string;
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/accept`,
      headers: auth(next.tokens.accessToken),
    });
    const preview = await app.inject({ method: 'GET', url: `${base}/handover`, headers: auth(token) });
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/confirm`,
      headers: auth(token),
      payload: preview.json().preview,
    });
    await app.inject({
      method: 'POST',
      url: `${base}/handover/${handoverId}/finalize`,
      headers: auth(token),
    });
    const archive = (await app.inject({
      method: 'GET',
      url: `${base}/finance/archive`,
      headers: auth(token),
    })).json();
    expect(archive.items[0]?.yearId).toBe(year);
    expect(archive.items[0]?.finalBalanceWon).toBe(120_000);
    const openNext = await prisma.gatheringFinanceYear.findFirst({
      where: { groupId: group.id, status: 'OPEN' },
    });
    expect(openNext?.openingBalanceWon).toBe(archive.items[0]?.finalBalanceWon);
  });

  it('행사 장부 receiptCount: eventId·거래 링크 중복 없음', async () => {
    const owner = await register('장부회장RCT');
    const treasurer = await register('총무RCT');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '장부 영수증');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignTreasurer(token, treasurer.tokens.accessToken, group.id, treasurer.user.id);
    const paidAt = `${year}-06-15T03:00:00.000Z`;
    const eventA = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '행사A', startsAt: paidAt, place: '예시' },
    });
    const eventB = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '행사B', startsAt: paidAt, place: '예시' },
    });
    const eventAId = eventA.json().id as string;
    const eventBId = eventB.json().id as string;
    const txnA = await app.inject({
      method: 'POST',
      url: `${base}/events/${eventAId}/transactions`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { direction: 'EXPENSE', label: 'A 지출', amountWon: 10_000, paidAt },
    });
    const txnAId = txnA.json().id as string;
    const uploadEventReceipt = async (eventId: string, size: number) => {
      const uploaded = await app.inject({
        method: 'POST',
        url: `${base}/events/${eventId}/receipts/uploads`,
        headers: auth(treasurer.tokens.accessToken),
        payload: { items: [{ mimeType: 'application/pdf', sizeBytes: size }] },
      });
      expect(uploaded.statusCode).toBe(200);
      const receiptId = uploaded.json().items[0].id as string;
      const row = await prisma.gatheringReceiptAsset.findUniqueOrThrow({ where: { id: receiptId } });
      storage.put(row.storageKey, pdf(size));
      const complete = await app.inject({
        method: 'POST',
        url: `${base}/events/${eventId}/receipts/${receiptId}/complete`,
        headers: auth(treasurer.tokens.accessToken),
        payload: { sizeBytes: size },
      });
      expect(complete.statusCode).toBe(200);
      return receiptId;
    };
    const txnB = await app.inject({
      method: 'POST',
      url: `${base}/events/${eventBId}/transactions`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { direction: 'EXPENSE', label: 'B 지출', amountWon: 5_000, paidAt },
    });
    const txnBId = txnB.json().id as string;
    const linkedReceiptId = await uploadEventReceipt(eventAId, 32);
    const mismatch = await app.inject({
      method: 'PATCH',
      url: `${base}/receipts/${linkedReceiptId}`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { transactionId: txnBId },
    });
    expect(mismatch.statusCode).toBe(400);
    expect(mismatch.json().error.code).toBe('RECEIPT_EVENT_MISMATCH');
    await app.inject({
      method: 'PATCH',
      url: `${base}/receipts/${linkedReceiptId}`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { transactionId: txnAId },
    });
    const ledgerLinked = await app.inject({
      method: 'GET',
      url: `${base}/finance/years/${year}/events/${eventAId}/ledger`,
      headers: auth(token),
    });
    expect(ledgerLinked.json().receiptCount).toBe(1);
    const yearReceiptUpload = await app.inject({
      method: 'POST',
      url: `${base}/finance/years/${year}/receipts/uploads`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { items: [{ mimeType: 'application/pdf', sizeBytes: 40 }] },
    });
    const yearReceiptId = yearReceiptUpload.json().items[0].id as string;
    const yearRow = await prisma.gatheringReceiptAsset.findUniqueOrThrow({ where: { id: yearReceiptId } });
    storage.put(yearRow.storageKey, pdf(40));
    await app.inject({
      method: 'POST',
      url: `${base}/finance/years/${year}/receipts/${yearReceiptId}/complete`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { sizeBytes: 40 },
    });
    await app.inject({
      method: 'PATCH',
      url: `${base}/receipts/${yearReceiptId}`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { transactionId: txnAId },
    });
    const ledgerBoth = await app.inject({
      method: 'GET',
      url: `${base}/finance/years/${year}/events/${eventAId}/ledger`,
      headers: auth(token),
    });
    expect(ledgerBoth.json().receiptCount).toBe(2);
    await uploadEventReceipt(eventBId, 24);
    const ledgerB = await app.inject({
      method: 'GET',
      url: `${base}/finance/years/${year}/events/${eventBId}/ledger`,
      headers: auth(token),
    });
    expect(ledgerB.json().receiptCount).toBe(1);
    expect(ledgerBoth.json().receiptCount).toBe(2);
  });

  it('P: presentYearTotals 잔액과 summarizeFinance 잔액 일치 (200케이스)', () => {
    let seed = 0x6d2b79f5;
    const rand = () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 200; i += 1) {
      const opening = Math.floor(rand() * 400_000) - 200_000;
      const entryCount = Math.floor(rand() * 6);
      const entries = Array.from({ length: entryCount }, () => ({
        direction: rand() < 0.55 ? ('INCOME' as const) : ('EXPENSE' as const),
        amountWon: Math.floor(rand() * 200_000),
        eventId: rand() < 0.3 ? 'e1' : null,
        kind: 'GENERAL' as const,
      }));
      const duesPaidWon = Math.floor(rand() * 80_000);
      const sponsorships = Array.from({ length: Math.floor(rand() * 3) }, () => ({
        valueWon: rand() < 0.5 ? Math.floor(rand() * 100_000) : null,
      }));
      const input = { openingBalanceWon: opening, entries, duesPaidWon, sponsorships };
      const presented = presentYearTotals(input);
      const classic = summarizeFinance({
        openingBalanceWon: opening,
        entries,
        duesPaidWon,
      });
      expect(presented.balanceWon).toBe(classic.balanceWon);
    }
  });
});

async function cleanup() {
  if (groupIds.length === 0) return;
  await prisma.gatheringSponsorshipAttachment.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringSponsorship.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringReceiptAsset.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringFinanceTransaction.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringMemberDue.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringMediaReport.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringMediaAsset.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringSubscriptionAudit.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringSubscription.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringNotification.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringEventAttendance.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringFinanceCloseSnapshot.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringHandover.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringFinanceYear.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringEvent.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringAuditLog.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringRoleAssignment.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringExecutiveTerm.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringInvite.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringMembership.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringGroup.deleteMany({ where: { id: { in: groupIds } } });
  await prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.gatheringSession.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}