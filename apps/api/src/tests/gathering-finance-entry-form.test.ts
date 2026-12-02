import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';

const entrySource = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/EntryFormScreen.tsx', import.meta.url),
  'utf8',
);
const eventsSource = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/entry-form-events.ts', import.meta.url),
  'utf8',
);
const addSource = readFileSync(
  new URL('../../../gathering-mobile/app/(app)/groups/[groupId]/finance/add.tsx', import.meta.url),
  'utf8',
);
const eventDetailPane = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/EventLedgerDetailPane.tsx', import.meta.url),
  'utf8',
);
const financePanes = readFileSync(
  new URL('../../../gathering-mobile/src/features/finance/FinancePanes.tsx', import.meta.url),
  'utf8',
);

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

afterAll(async () => {
  await cleanup().catch(() => undefined);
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
}

async function assignTreasurer(ownerToken: string, treasurerToken: string, groupId: string, userId: string) {
  const res = await app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/officers`,
    headers: auth(ownerToken),
    payload: { userId, role: 'TREASURER' },
  });
  expect(res.statusCode).toBe(200);
}

async function cleanup() {
  if (groupIds.length === 0) return;
  await prisma.gatheringReceiptAsset.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringSponsorshipAttachment.deleteMany({
    where: { sponsorship: { groupId: { in: groupIds } } },
  });
  await prisma.gatheringSponsorship.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringFinanceTransaction.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringMemberDue.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringSubscriptionAudit.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringSubscription.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringEventAttendance.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringEvent.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringAuditLog.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringRoleAssignment.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringExecutiveTerm.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringInvite.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringMembership.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringFinanceCloseSnapshot.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringHandover.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringFinanceYear.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringGroup.deleteMany({ where: { id: { in: groupIds } } });
  await prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.gatheringSession.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

describe('STEP07 #115 UI 소스', () => {
  it('EntryFormScreen이 summary.events 대신 financeEntryEvents 후보 API를 쓴다', () => {
    expect(entrySource).toContain('api.financeEntryEvents');
    expect(entrySource).not.toContain('summary?.events');
  });

  it('전체 회계(행사 없음) 옵션과 일정 고정 컨텍스트를 지원한다', () => {
    expect(eventsSource).toContain('전체 회계(행사 없음)');
    expect(addSource).toContain('lockEventContext');
    expect(addSource).toContain('eventContext');
    expect(entrySource).toContain('lockEventContext');
    expect(entrySource).toMatch(/if\s*\(\s*saving\s*\)\s*return/);
  });

  it('일정 상세 재무는 EventLedgerDetailPane과 영수증 패널을 쓰고 공통 폼으로 진입한다', () => {
    expect(financePanes).toContain('EventLedgerDetailPane');
    expect(financePanes).toContain('EventReceiptPane');
    expect(financePanes).not.toContain('수입·지출 추가');
    expect(eventDetailPane).toContain('eventContext');
  });

  it('유형 전환 시 행사 연결을 유지한다', () => {
    expect(entrySource).toContain('[segment, lockEventContext, initialEventId]');
  });
});

describe('STEP07 #115 API', () => {
  it('거래 없는·찬조만·예정 일정이 entry-events 후보에 포함된다', async () => {
    const owner = await register('entry회장');
    const treasurer = await register('entry총무');
    const token = owner.tokens.accessToken;
    const treasurerToken = treasurer.tokens.accessToken;
    const group = await createGroup(token, '공통입력');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, treasurerToken, group.id);
    await assignTreasurer(token, treasurerToken, group.id, treasurer.user.id);
    const eventA = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '행사A', startsAt: `${year}-03-01T03:00:00.000Z` },
    });
    const eventB = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '행사B', startsAt: `${year}-04-01T03:00:00.000Z` },
    });
    const eventC = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '찬조만', startsAt: `${year}-05-01T03:00:00.000Z` },
    });
    const upcoming = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '예정', startsAt: `${year + 1}-01-15T03:00:00.000Z` },
    });
    const deleted = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '삭제됨', startsAt: `${year}-02-01T03:00:00.000Z` },
    });
    await prisma.gatheringEvent.update({
      where: { id: deleted.json().id as string },
      data: { deletedAt: new Date() },
    });
    await app.inject({
      method: 'POST',
      url: `${base}/finance/years/${year}/sponsorships`,
      headers: auth(treasurerToken),
      payload: {
        kind: 'CHANJO',
        title: '찬조',
        occurredAt: `${year}-05-02T03:00:00.000Z`,
        eventId: eventC.json().id,
        providerName: '외부',
      },
    });
    const list = await app.inject({
      method: 'GET',
      url: `${base}/finance/entry-events`,
      headers: auth(treasurerToken),
    });
    expect(list.statusCode).toBe(200);
    const ids = (list.json().items as Array<{ id: string }>).map((item) => item.id);
    expect(ids).toEqual(expect.arrayContaining([eventA.json().id, eventB.json().id, eventC.json().id, upcoming.json().id]));
    expect(ids).not.toContain(deleted.json().id);
    const eventAId = eventA.json().id as string;
    const paidAt = `${year}-06-15T03:00:00.000Z`;
    const income = await app.inject({
      method: 'POST',
      url: `${base}/events/${eventAId}/transactions`,
      headers: auth(treasurerToken),
      payload: { direction: 'INCOME', label: 'A 수입', amountWon: 10_000, paidAt },
    });
    const expense = await app.inject({
      method: 'POST',
      url: `${base}/events/${eventAId}/transactions`,
      headers: auth(treasurerToken),
      payload: { direction: 'EXPENSE', label: 'A 지출', amountWon: 3_000, paidAt },
    });
    const sponsorship = await app.inject({
      method: 'POST',
      url: `${base}/finance/years/${year}/sponsorships`,
      headers: auth(treasurerToken),
      payload: {
        kind: 'HYEOPCHAN',
        title: '협찬',
        occurredAt: paidAt,
        eventId: eventAId,
        valueWon: 5_000,
        providerName: '협찬사',
      },
    });
    expect(sponsorship.statusCode).toBe(200);
  const generalOnly = await app.inject({
      method: 'POST',
      url: `${base}/finance/general-transactions`,
      headers: auth(treasurerToken),
      payload: { direction: 'INCOME', label: '전체', amountWon: 1_000, paidAt, year },
    });
    const incomeId = income.json().id as string;
    const expenseId = expense.json().id as string;
    const sponsorId = sponsorship.json().id as string;
    const generalId = generalOnly.json().id as string;

    const summary = await app.inject({
      method: 'GET',
      url: `${base}/finance`,
      headers: auth(token),
    });
    const ledger = await app.inject({
      method: 'GET',
      url: `${base}/finance/years/${year}/ledger`,
      headers: auth(token),
    });
    const eventLedger = await app.inject({
      method: 'GET',
      url: `${base}/finance/years/${year}/events/${eventAId}/ledger`,
      headers: auth(token),
    });
    const eventBLedger = await app.inject({
      method: 'GET',
      url: `${base}/finance/years/${year}/events/${eventB.json().id}/ledger`,
      headers: auth(token),
    });

    const ledgerIds = (ledger.json().items as Array<{ id: string }>).map((row) => row.id);
    expect(ledgerIds.filter((id) => id === incomeId)).toHaveLength(1);
    expect(ledgerIds.filter((id) => id === expenseId)).toHaveLength(1);
    expect(ledgerIds.filter((id) => id === generalId)).toHaveLength(1);
    const sponsorRows = (ledger.json().items as Array<{ id: string; entryType: string }>).filter(
      (row) => row.id === sponsorId,
    );
    expect(sponsorRows).toHaveLength(1);
    expect(sponsorRows[0]?.entryType).toBe('SPONSORSHIP');

    expect(eventLedger.json().transactions.map((row: { id: string }) => row.id)).toEqual(
      expect.arrayContaining([incomeId, expenseId]),
    );
    expect(eventLedger.json().sponsorships.map((row: { id: string }) => row.id)).toContain(sponsorId);
    expect(eventBLedger.json().transactions).toHaveLength(0);
    expect(eventBLedger.json().sponsorships).toHaveLength(0);

    const body = summary.json();
    expect(body.balanceWon).toBe(body.openingBalanceWon + body.incomeWon - body.expenseWon);
    expect(body.incomeWon).toBeGreaterThanOrEqual(11_000);
    expect(body.expenseWon).toBeGreaterThanOrEqual(3_000);
    expect(body.sponsorshipSummary.count).toBeGreaterThanOrEqual(2);

    const foreignCreate = await app.inject({
      method: 'POST',
      url: `${base}/events/foreign-event-id/transactions`,
      headers: auth(treasurerToken),
      payload: { direction: 'EXPENSE', label: 'x', amountWon: 1, paidAt },
    });
    expect(foreignCreate.statusCode).toBe(404);

    const member = await register('entry회원');
    await join(token, member.tokens.accessToken, group.id);
    const denied = await app.inject({
      method: 'GET',
      url: `${base}/finance/entry-events`,
      headers: auth(member.tokens.accessToken),
    });
    expect(denied.statusCode).toBe(403);

    const carry = await app.inject({
      method: 'POST',
      url: `${base}/events/${eventAId}/transactions`,
      headers: auth(treasurerToken),
      payload: {
        direction: 'INCOME',
        label: '이월',
        amountWon: 1,
        paidAt,
        kind: 'CARRY_OVER',
      },
    });
    expect(carry.statusCode).toBe(400);
    expect(carry.json().error.code).toBe('CARRY_OVER_EVENT_FORBIDDEN');
  });
});