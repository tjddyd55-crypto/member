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
  it('전체 회계에서는 하나의 내역 추가 버튼으로 공통 입력 폼을 연다', () => {
    const source = readFileSync(
      new URL('../../../gathering-mobile/src/features/finance/AccountingMainPane.tsx', import.meta.url),
      'utf8',
    );
    expect(source.match(/label="\+ 내역 추가"/g)).toHaveLength(1);
    expect(source.match(/\/finance\/add/g)).toHaveLength(1);
    expect(source).toContain('/finance/add`');
    expect(source).not.toContain('+ 찬조·협찬 추가');
    expect(source).not.toContain('+ 수입·지출 추가');
  });

  it('EntryFormScreen이 summary.events 대신 financeEntryEvents 후보 API를 쓴다', () => {
    expect(entrySource).toContain('api.financeEntryEvents');
    expect(entrySource).not.toContain('summary?.events');
  });

  it('전체 회계(행사 없음) 옵션과 일정 고정 컨텍스트를 지원한다', () => {
    expect(eventsSource).toContain('전체 회계(행사 없음)');
    expect(addSource).toContain('lockEventContext');
    expect(addSource).toContain('eventContext');
    expect(entrySource).toContain('lockEventContext');
    expect(entrySource).toContain('loading={saving}');
  });

  it('저장·삭제는 savingRef in-flight 가드와 saving UI 상태를 함께 쓴다', () => {
    expect(entrySource).toContain('savingRef');
    expect(entrySource).toMatch(/savingRef\.current/);
    expect(entrySource).toMatch(/if\s*\(\s*savingRef\.current\s*\)\s*return/);
    expect(entrySource).toContain('loading={saving}');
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
  it('행사 A 연결 저장은 원장·행사 장부에 1회, 행사 B·행사 없음은 전체 원장만', async () => {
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
    expect(generalOnly.statusCode).toBe(200);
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

    const eventTxnIds = (eventLedger.json().transactions as Array<{ id: string }>).map((row) => row.id);
    const eventBSponsorIds = (eventBLedger.json().sponsorships as Array<{ id: string }>).map((row) => row.id);
    const eventBTxnIds = (eventBLedger.json().transactions as Array<{ id: string }>).map((row) => row.id);
    expect(eventTxnIds).not.toContain(generalId);
    expect(eventBTxnIds).not.toContain(generalId);
    expect(eventBSponsorIds).not.toContain(generalId);
    expect(eventBLedger.json().sponsorships.map((row: { id: string }) => row.id)).not.toContain(sponsorId);

    const body = summary.json();
    expect(body.balanceWon).toBe(body.openingBalanceWon + body.incomeWon - body.expenseWon);
    expect(body.incomeWon).toBeGreaterThanOrEqual(11_000);
    expect(body.expenseWon).toBeGreaterThanOrEqual(3_000);
    expect(body.sponsorshipSummary.count).toBeGreaterThanOrEqual(2);
  });

  it('entry-events는 삭제 일정 제외·타 모임 일정 미포함, FINANCE_WRITE 없으면 403', async () => {
    const owner = await register('entry이벤트회장');
    const treasurer = await register('entry이벤트총무');
    const token = owner.tokens.accessToken;
    const treasurerToken = treasurer.tokens.accessToken;
    const group = await createGroup(token, 'entry-events');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, treasurerToken, group.id);
    await assignTreasurer(token, treasurerToken, group.id, treasurer.user.id);
    const keep = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '유지', startsAt: `${year}-03-01T03:00:00.000Z` },
    });
    const deleted = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '삭제', startsAt: `${year}-02-01T03:00:00.000Z` },
    });
    await prisma.gatheringEvent.update({
      where: { id: deleted.json().id as string },
      data: { deletedAt: new Date() },
    });
    const otherOwner = await register('타모임회장');
    const otherGroup = await createGroup(otherOwner.tokens.accessToken, '타모임');
    const foreignEvent = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${otherGroup.id}/events`,
      headers: auth(otherOwner.tokens.accessToken),
      payload: { title: '타행사', startsAt: `${year}-04-01T03:00:00.000Z` },
    });
    const list = await app.inject({
      method: 'GET',
      url: `${base}/finance/entry-events`,
      headers: auth(treasurerToken),
    });
    expect(list.statusCode).toBe(200);
    const ids = (list.json().items as Array<{ id: string }>).map((item) => item.id);
    expect(ids).toContain(keep.json().id);
    expect(ids).not.toContain(deleted.json().id);
    expect(ids).not.toContain(foreignEvent.json().id);

    const member = await register('entry일반');
    await join(token, member.tokens.accessToken, group.id);
    const deniedList = await app.inject({
      method: 'GET',
      url: `${base}/finance/entry-events`,
      headers: auth(member.tokens.accessToken),
    });
    expect(deniedList.statusCode).toBe(403);
  });

  it('타 단체 eventId·존재하지 않는 eventId 저장은 거부되고 DB에 생기지 않는다', async () => {
    const owner = await register('entry외부회장');
    const treasurer = await register('entry외부총무');
    const token = owner.tokens.accessToken;
    const treasurerToken = treasurer.tokens.accessToken;
    const group = await createGroup(token, '외부event');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, treasurerToken, group.id);
    await assignTreasurer(token, treasurerToken, group.id, treasurer.user.id);
    const paidAt = `${year}-06-01T03:00:00.000Z`;
    const otherOwner = await register('외부타회장');
    const otherGroup = await createGroup(otherOwner.tokens.accessToken, '외부타모임');
    const foreignEvent = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${otherGroup.id}/events`,
      headers: auth(otherOwner.tokens.accessToken),
      payload: { title: '타', startsAt: `${year}-05-01T03:00:00.000Z` },
    });
    const foreignEventId = foreignEvent.json().id as string;
    const txnBefore = await prisma.gatheringFinanceTransaction.count({ where: { groupId: group.id } });
    const sponsorBefore = await prisma.gatheringSponsorship.count({ where: { groupId: group.id } });

    const foreignTxn = await app.inject({
      method: 'POST',
      url: `${base}/events/${foreignEventId}/transactions`,
      headers: auth(treasurerToken),
      payload: { direction: 'EXPENSE', label: 'x', amountWon: 1, paidAt },
    });
    expect([400, 403, 404]).toContain(foreignTxn.statusCode);

    const missingTxn = await app.inject({
      method: 'POST',
      url: `${base}/events/foreign-event-id/transactions`,
      headers: auth(treasurerToken),
      payload: { direction: 'EXPENSE', label: 'x', amountWon: 1, paidAt },
    });
    expect(missingTxn.statusCode).toBe(404);

    const foreignSponsor = await app.inject({
      method: 'POST',
      url: `${base}/finance/years/${year}/sponsorships`,
      headers: auth(treasurerToken),
      payload: {
        kind: 'CHANJO',
        title: '타찬조',
        occurredAt: paidAt,
        eventId: foreignEventId,
        providerName: '외부',
      },
    });
    expect([400, 403, 404]).toContain(foreignSponsor.statusCode);

    expect(await prisma.gatheringFinanceTransaction.count({ where: { groupId: group.id } })).toBe(
      txnBefore,
    );
    expect(await prisma.gatheringSponsorship.count({ where: { groupId: group.id } })).toBe(
      sponsorBefore,
    );
  });

  it('FINANCE_WRITE 없는 회원은 저장 403, 마감 연도 저장 409, 이월+CARRY_OVER eventId 거부', async () => {
    const owner = await register('entry권한회장');
    const treasurer = await register('entry권한총무');
    const token = owner.tokens.accessToken;
    const treasurerToken = treasurer.tokens.accessToken;
    const group = await createGroup(token, '권한검증');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, treasurerToken, group.id);
    await assignTreasurer(token, treasurerToken, group.id, treasurer.user.id);
    const event = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: 'A', startsAt: `${year}-03-01T03:00:00.000Z` },
    });
    const eventId = event.json().id as string;
    const paidAt = `${year}-06-15T03:00:00.000Z`;

    const member = await register('entry권한회원');
    await join(token, member.tokens.accessToken, group.id);
    const deniedGeneral = await app.inject({
      method: 'POST',
      url: `${base}/finance/general-transactions`,
      headers: auth(member.tokens.accessToken),
      payload: { direction: 'INCOME', label: '금지', amountWon: 1, paidAt, year },
    });
    expect(deniedGeneral.statusCode).toBe(403);
    const deniedEventTxn = await app.inject({
      method: 'POST',
      url: `${base}/events/${eventId}/transactions`,
      headers: auth(member.tokens.accessToken),
      payload: { direction: 'EXPENSE', label: '금지', amountWon: 1, paidAt },
    });
    expect(deniedEventTxn.statusCode).toBe(403);
    const deniedSponsor = await app.inject({
      method: 'POST',
      url: `${base}/finance/years/${year}/sponsorships`,
      headers: auth(member.tokens.accessToken),
      payload: { kind: 'CHANJO', title: '금지', occurredAt: paidAt, providerName: 'x' },
    });
    expect(deniedSponsor.statusCode).toBe(403);

    await prisma.gatheringFinanceYear.update({
      where: { groupId_year: { groupId: group.id, year } },
      data: { status: 'CLOSED', closedAt: new Date() },
    });
    const closedTxn = await app.inject({
      method: 'POST',
      url: `${base}/events/${eventId}/transactions`,
      headers: auth(treasurerToken),
      payload: { direction: 'INCOME', label: '마감', amountWon: 1, paidAt },
    });
    expect(closedTxn.statusCode).toBe(409);
    expect(closedTxn.json().error.code).toBe('FINANCE_YEAR_CLOSED');
    const closedSponsor = await app.inject({
      method: 'POST',
      url: `${base}/finance/years/${year}/sponsorships`,
      headers: auth(treasurerToken),
      payload: { kind: 'CHANJO', title: '마감', occurredAt: paidAt, providerName: 'x' },
    });
    expect(closedSponsor.statusCode).toBe(409);
    expect(closedSponsor.json().error.code).toBe('FINANCE_YEAR_CLOSED');

    await prisma.gatheringFinanceYear.update({
      where: { groupId_year: { groupId: group.id, year } },
      data: { status: 'OPEN', closedAt: null },
    });
    const carryOpen = await app.inject({
      method: 'POST',
      url: `${base}/events/${eventId}/transactions`,
      headers: auth(treasurerToken),
      payload: {
        direction: 'INCOME',
        label: '이월',
        amountWon: 1,
        paidAt,
        kind: 'CARRY_OVER',
      },
    });
    expect(carryOpen.statusCode).toBe(400);
    expect(carryOpen.json().error.code).toBe('CARRY_OVER_EVENT_FORBIDDEN');
  });
});
describe('STEP07 Bugbot 보강: 일정 재무 연도·고정 컨텍스트', () => {
  it('일정 재무는 행사 시작일이 속한 회계연도 장부를 열고, 단독 행사 장부도 eventContext로 고정한다', async () => {
    const { readFileSync } = await import('node:fs');
    const pane = readFileSync(
      new URL('../../../gathering-mobile/src/features/finance/EventLedgerDetailPane.tsx', import.meta.url),
      'utf8',
    );
    const panes = readFileSync(
      new URL('../../../gathering-mobile/src/features/finance/FinancePanes.tsx', import.meta.url),
      'utf8',
    );
    expect(panes).toContain('eventStartsAt={props.startsAt}');
    expect(pane).toContain('financeYearOfInstant(eventStartsAt, summary.years)');
    expect(pane).toContain('const eventContext = true;');
    expect(pane).not.toContain('const eventContext = embedded;');
  });

  it('financeYearOfInstant는 서버 회계연도 범위(끝 포함)로 연도를 고른다', async () => {
    const { financeYearOfInstant } = await import(
      '../../../gathering-mobile/src/features/finance/year-of-instant.js'
    );
    const years = [
      { year: 2025, startsAt: '2024-12-31T15:00:00.000Z', endsAt: '2025-12-31T14:59:59.999Z' },
      { year: 2026, startsAt: '2025-12-31T15:00:00.000Z', endsAt: '2026-12-31T14:59:59.999Z' },
    ];
    expect(financeYearOfInstant('2025-06-01T00:00:00.000Z', years)).toBe(2025);
    expect(financeYearOfInstant('2025-12-31T14:59:59.999Z', years)).toBe(2025);
    expect(financeYearOfInstant('2025-12-31T15:00:00.000Z', years)).toBe(2026);
    expect(financeYearOfInstant('2030-01-01T00:00:00.000Z', years)).toBeUndefined();
    expect(financeYearOfInstant(undefined, years)).toBeUndefined();
  });
});
