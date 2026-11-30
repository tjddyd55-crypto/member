import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';
import { loadHandoverFacts } from '../modules/gathering/handover/facts.js';
import { MemoryObjectStorage } from '../modules/gathering/storage/memory.js';
import { useObjectStorage } from '../modules/gathering/storage/r2.js';
import { loadBillableUsage } from '../modules/gathering/storage/usage.js';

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

async function membershipIdFor(groupId: string, userId: string) {
  const row = await prisma.gatheringMembership.findUniqueOrThrow({
    where: { groupId_userId: { groupId, userId } },
    select: { id: true },
  });
  return row.id;
}

describe('찬조·협찬 API', () => {
  it('S5: 찬조·협찬은 회계 합계와 인계 지문에 영향을 주지 않는다', async () => {
    const owner = await register('찬조회장');
    const memberA = await register('회원A');
    const treasurer = await register('찬조총무');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '찬조 S5 모임');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, memberA.tokens.accessToken, group.id);
    await join(token, treasurer.tokens.accessToken, group.id);
    await app.inject({
      method: 'POST',
      url: `${base}/officers`,
      headers: auth(token),
      payload: { userId: treasurer.user.id, role: 'TREASURER' },
    });
    const paidAt = `${year}-06-15T03:00:00.000Z`;
    const event = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: 'E1 행사', startsAt: paidAt },
    });
    const eventId = event.json().id as string;
    const postTxn = async (path: string, payload: object) => {
      const res = await app.inject({ method: 'POST', url: path, headers: auth(treasurer.tokens.accessToken), payload });
      expect(res.statusCode).toBe(200);
    };
    await postTxn(`${base}/finance/general-transactions`, {
      direction: 'INCOME', label: '일반 수입', amountWon: 100_000, paidAt, year,
    });
    await postTxn(`${base}/events/${eventId}/transactions`, {
      direction: 'INCOME', label: 'E1 수입', amountWon: 50_000, paidAt,
    });
    await postTxn(`${base}/finance/general-transactions`, {
      direction: 'EXPENSE', label: '일반 지출', amountWon: 30_000, paidAt, year,
    });
    await postTxn(`${base}/events/${eventId}/transactions`, {
      direction: 'EXPENSE', label: 'E1 지출', amountWon: 20_000, paidAt,
    });
    await postTxn(`${base}/finance/dues`, {
      year,
      userId: memberA.user.id,
      amountWon: 40_000,
      paidAmountWon: 40_000,
      paidAt,
    });
    const summaryBefore = await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${year}`,
      headers: auth(token),
    });
    expect(summaryBefore.statusCode).toBe(200);
    const before = summaryBefore.json();
    expect(before).toMatchObject({
      incomeWon: 190_000,
      expenseWon: 50_000,
      balanceWon: before.openingBalanceWon + 140_000,
    });
    expect(before.events).toEqual([
      expect.objectContaining({ eventId, incomeWon: 50_000, expenseWon: 20_000, netWon: 30_000 }),
    ]);
    const financeYear = await prisma.gatheringFinanceYear.findUniqueOrThrow({
      where: { groupId_year: { groupId: group.id, year } },
    });
    const factsBefore = await loadHandoverFacts(prisma, financeYear);
    const membershipA = await membershipIdFor(group.id, memberA.user.id);
    const sponsorPath = `${base}/finance/years/${year}/sponsorships`;
    const chanjo = await app.inject({
      method: 'POST',
      url: sponsorPath,
      headers: auth(treasurer.tokens.accessToken),
      payload: {
        kind: 'CHANJO',
        title: '회원 A 찬조',
        providerMembershipId: membershipA,
        eventId,
        valueWon: 300_000,
        occurredAt: paidAt,
      },
    });
    expect(chanjo.statusCode).toBe(200);
    const hyeop = await app.inject({
      method: 'POST',
      url: sponsorPath,
      headers: auth(treasurer.tokens.accessToken),
      payload: {
        kind: 'HYEOPCHAN',
        title: '외부 협찬',
        providerName: '외부 업체 가',
        valueWon: null,
        quantity: '2개',
        occurredAt: paidAt,
      },
    });
    expect(hyeop.statusCode).toBe(200);
    const summaryAfter = await app.inject({
      method: 'GET',
      url: `${base}/finance?year=${year}`,
      headers: auth(token),
    });
    expect(summaryAfter.json()).toMatchObject({
      incomeWon: before.incomeWon,
      expenseWon: before.expenseWon,
      balanceWon: before.balanceWon,
      eventIncomeWon: before.eventIncomeWon,
      generalIncomeWon: before.generalIncomeWon,
    });
    const listed = await app.inject({
      method: 'GET',
      url: sponsorPath,
      headers: auth(memberA.tokens.accessToken),
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().summary).toEqual({ count: 2, valuedCount: 1, valueWon: 300_000 });
    const factsAfter = await loadHandoverFacts(prisma, financeYear);
    expect(factsAfter.fingerprint).toEqual(factsBefore.fingerprint);
  });

  it('찬조 삭제 시 첨부 소프트삭제·다운로드 404·쿼터 제외', async () => {
    const owner = await register('찬조고아회장');
    const treasurer = await register('찬조고아재무');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '찬조 고아');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    const paidAt = `${year}-07-15T03:00:00.000Z`;
    await join(token, treasurer.tokens.accessToken, group.id);
    await app.inject({
      method: 'POST',
      url: `${base}/officers`,
      headers: auth(token),
      payload: { userId: treasurer.user.id, role: 'TREASURER' },
    });
    const sponsorPath = `${base}/finance/years/${year}/sponsorships`;
    const created = await app.inject({
      method: 'POST',
      url: sponsorPath,
      headers: auth(treasurer.tokens.accessToken),
      payload: {
        kind: 'CHANJO',
        title: '첨부 찬조',
        providerName: '가상 업체',
        occurredAt: paidAt,
      },
    });
    const sponsorshipId = created.json().id as string;
    const reserved = await app.inject({
      method: 'POST',
      url: `${base}/sponsorships/${sponsorshipId}/attachments/uploads`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { items: [{ mimeType: 'application/pdf', sizeBytes: 48 }] },
    });
    const attId = reserved.json().items[0].id as string;
    const stored = await prisma.gatheringSponsorshipAttachment.findUniqueOrThrow({ where: { id: attId } });
    storage.put(stored.storageKey, pdf(48));
    await app.inject({
      method: 'POST',
      url: `${base}/sponsorships/${sponsorshipId}/attachments/${attId}/complete`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { sizeBytes: 48 },
    });
    expect((await loadBillableUsage(prisma, group.id, new Date())).receiptBytes).toBe(48);
    await app.inject({
      method: 'DELETE',
      url: `${base}/sponsorships/${sponsorshipId}`,
      headers: auth(treasurer.tokens.accessToken),
    });
    const download = await app.inject({
      method: 'GET',
      url: `${base}/sponsorships/${sponsorshipId}/attachments/${attId}/download`,
      headers: auth(token),
    });
    expect(download.statusCode).toBe(404);
    expect((await loadBillableUsage(prisma, group.id, new Date())).receiptBytes).toBe(0);
  });

  it('S8·권한·첨부·격리·소프트삭제·감사로그', async () => {
    const owner = await register('찬조권한회장');
    const secretary = await register('찬조사무');
    const treasurer = await register('찬조재무');
    const executive = await register('찬조임원');
    const member = await register('찬조일반');
    const otherOwner = await register('다른모임회장');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '찬조 권한 모임');
    const otherGroup = await createGroup(otherOwner.tokens.accessToken, '다른 모임');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    const paidAt = `${year}-07-01T03:00:00.000Z`;
    for (const actor of [secretary, treasurer, executive, member]) {
      await join(token, actor.tokens.accessToken, group.id);
    }
    await app.inject({
      method: 'POST',
      url: `${base}/officers`,
      headers: auth(token),
      payload: { userId: secretary.user.id, role: 'SECRETARY' },
    });
    await app.inject({
      method: 'POST',
      url: `${base}/officers`,
      headers: auth(token),
      payload: { userId: treasurer.user.id, role: 'TREASURER' },
    });
    await app.inject({
      method: 'POST',
      url: `${base}/officers`,
      headers: auth(token),
      payload: { userId: executive.user.id, role: 'EXECUTIVE', title: '기획' },
    });
    const otherEvent = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${otherGroup.id}/events`,
      headers: auth(otherOwner.tokens.accessToken),
      payload: { title: '타 모임 행사', startsAt: paidAt },
    });
    const sponsorPath = `${base}/finance/years/${year}/sponsorships`;
    const body = {
      kind: 'CHANJO' as const,
      title: '테스트 찬조',
      providerName: '외부 업체',
      occurredAt: paidAt,
    };
    const createAs = async (who: typeof owner, expected: number) => {
      const res = await app.inject({
        method: 'POST',
        url: sponsorPath,
        headers: auth(who.tokens.accessToken),
        payload: body,
      });
      expect(res.statusCode).toBe(expected);
      return res;
    };
    expect((await createAs(treasurer, 200)).statusCode).toBe(200);
    await createAs(secretary, 403);
    await createAs(executive, 403);
    await createAs(member, 403);
    await createAs(owner, 200);
    const readList = await app.inject({
      method: 'GET',
      url: sponsorPath,
      headers: auth(member.tokens.accessToken),
    });
    expect(readList.statusCode).toBe(200);
    const crossEvent = await app.inject({
      method: 'POST',
      url: sponsorPath,
      headers: auth(treasurer.tokens.accessToken),
      payload: { ...body, title: '격리', eventId: otherEvent.json().id },
    });
    expect(crossEvent.statusCode).toBe(404);
    const created = await app.inject({
      method: 'POST',
      url: sponsorPath,
      headers: auth(treasurer.tokens.accessToken),
      payload: body,
    });
    const sponsorshipId = created.json().id as string;
    const invalidMime = await app.inject({
      method: 'POST',
      url: `${base}/sponsorships/${sponsorshipId}/attachments/uploads`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { items: [{ mimeType: 'application/zip', sizeBytes: 32 }] },
    });
    expect(invalidMime.statusCode).toBe(400);
    const reserved = await app.inject({
      method: 'POST',
      url: `${base}/sponsorships/${sponsorshipId}/attachments/uploads`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { items: [{ mimeType: 'application/pdf', sizeBytes: 24 }] },
    });
    expect(reserved.statusCode).toBe(200);
    const attId = reserved.json().items[0].id as string;
    const stored = await prisma.gatheringSponsorshipAttachment.findUniqueOrThrow({ where: { id: attId } });
    storage.put(stored.storageKey, pdf(24));
    const complete = await app.inject({
      method: 'POST',
      url: `${base}/sponsorships/${sponsorshipId}/attachments/${attId}/complete`,
      headers: auth(treasurer.tokens.accessToken),
      payload: { sizeBytes: 24 },
    });
    expect(complete.statusCode).toBe(200);
    await app.inject({
      method: 'DELETE',
      url: `${base}/sponsorships/${sponsorshipId}`,
      headers: auth(treasurer.tokens.accessToken),
    });
    const afterDelete = await app.inject({
      method: 'GET',
      url: sponsorPath,
      headers: auth(member.tokens.accessToken),
    });
    expect(afterDelete.json().items.some((row: { id: string }) => row.id === sponsorshipId)).toBe(false);
    const audits = await prisma.gatheringAuditLog.findMany({
      where: {
        groupId: group.id,
        action: {
          in: [
            'GATHERING_SPONSORSHIP_CREATED',
            'GATHERING_SPONSORSHIP_DELETED',
            'GATHERING_SPONSORSHIP_ATTACHMENT_ADDED',
          ],
        },
      },
    });
    expect(audits.length).toBeGreaterThanOrEqual(3);

    const closedYear = year - 1;
    const financeYear = await prisma.gatheringFinanceYear.findUniqueOrThrow({
      where: { groupId_year: { groupId: group.id, year } },
    });
    await prisma.gatheringFinanceYear.create({
      data: {
        groupId: group.id,
        year: closedYear,
        status: 'CLOSED',
        startsAt: new Date(`${closedYear}-01-01T00:00:00+09:00`),
        endsAt: new Date(`${closedYear}-12-31T23:59:59.999+09:00`),
        openingBalanceWon: 0,
        closedAt: new Date(),
      },
    });
    const closedPath = `${base}/finance/years/${closedYear}/sponsorships`;
    const closedAt = `${closedYear}-05-01T03:00:00.000Z`;
    const closedDenied = await app.inject({
      method: 'POST',
      url: closedPath,
      headers: auth(treasurer.tokens.accessToken),
      payload: { ...body, occurredAt: closedAt },
    });
    expect(closedDenied.json().error.code).toBe('FINANCE_YEAR_CLOSED');
    const closedSponsorship = await prisma.gatheringSponsorship.create({
      data: {
        groupId: group.id,
        financeYearId: financeYear.id,
        kind: 'CHANJO',
        title: '열려있는 연도 기록',
        providerName: '임시',
        occurredAt: new Date(paidAt),
        createdByUserId: owner.user.id,
      },
    });
    await prisma.gatheringFinanceYear.update({
      where: { id: financeYear.id },
      data: { status: 'CLOSED', closedAt: new Date() },
    });
    for (const [method, url, payload] of [
      ['PATCH', `${base}/sponsorships/${closedSponsorship.id}`, { ...body, title: '수정' }],
      ['DELETE', `${base}/sponsorships/${closedSponsorship.id}`, undefined],
      [
        'POST',
        `${base}/sponsorships/${closedSponsorship.id}/attachments/uploads`,
        { items: [{ mimeType: 'application/pdf', sizeBytes: 8 }] },
      ],
    ] as const) {
      const res = await app.inject({
        method,
        url,
        headers: auth(treasurer.tokens.accessToken),
        payload,
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('FINANCE_YEAR_CLOSED');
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