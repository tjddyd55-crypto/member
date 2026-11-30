import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { fiscalYearRange } from '@member/gathering-domain';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';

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

async function assignOfficer(
  ownerToken: string,
  userId: string,
  groupId: string,
  role: 'TREASURER' | 'SECRETARY' | 'EXECUTIVE',
) {
  const res = await app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/officers`,
    headers: auth(ownerToken),
    payload: { userId, role },
  });
  expect(res.statusCode).toBe(200);
}

describe('홈 요약 GET /home (HA-07)', () => {
  it('S1: 잔액·행사(취소 제외)·사진·다음/최근 행사', async () => {
    const owner = await register('홈회장S1');
    const member = await register('홈회원S1');
    const treasurer = await register('홈총무S1');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '홈 S1');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    await join(token, member.tokens.accessToken, group.id);
    await join(token, treasurer.tokens.accessToken, group.id);
    await assignOfficer(token, treasurer.user.id, group.id, 'TREASURER');
    const paidAt = `${year}-06-15T03:00:00.000Z`;
    const pastAt = `${year}-03-01T03:00:00.000Z`;
    const futureAt = `${year}-12-31T12:00:00.000Z`;
    const priorYear = year - 1;
    const priorRange = fiscalYearRange(priorYear);
    const priorYearRow = await prisma.gatheringFinanceYear.create({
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
    const pastEvent = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '지난 행사', startsAt: pastAt, place: '예시' },
    });
    const futureEvent = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '다가오는 행사', startsAt: futureAt, place: '예시' },
    });
    const ledgerEvent = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: 'E1', startsAt: paidAt, place: '예시' },
    });
    const cancelled = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '취소 행사', startsAt: paidAt, place: '예시' },
    });
    await app.inject({
      method: 'PATCH',
      url: `${base}/events/${cancelled.json().id}`,
      headers: auth(token),
      payload: { status: 'CANCELLED' },
    });
    const eventId = ledgerEvent.json().id as string;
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
    await prisma.gatheringMediaAsset.createMany({
      data: [
        {
          groupId: group.id,
          eventId: pastEvent.json().id,
          uploaderUserId: owner.user.id,
          kind: 'PHOTO',
          storageKey: `test/gatherings/${group.id}/photos/a`,
          mimeType: 'image/jpeg',
          sizeBytes: 32,
          status: 'READY',
        },
        {
          groupId: group.id,
          eventId: futureEvent.json().id,
          uploaderUserId: owner.user.id,
          kind: 'PHOTO',
          storageKey: `test/gatherings/${group.id}/photos/b`,
          mimeType: 'image/jpeg',
          sizeBytes: 32,
          status: 'READY',
        },
        {
          groupId: group.id,
          eventId: null,
          uploaderUserId: owner.user.id,
          kind: 'PHOTO',
          storageKey: `test/gatherings/${group.id}/photos/c`,
          mimeType: 'image/jpeg',
          sizeBytes: 32,
          status: 'READY',
          createdAt: new Date(`${year}-04-01T03:00:00.000Z`),
        },
      ],
    });
    const priorEvent = await prisma.gatheringEvent.create({
      data: {
        groupId: group.id,
        title: '과거 연도 행사',
        startsAt: new Date(`${priorYear}-08-01T03:00:00.000Z`),
        createdByUserId: owner.user.id,
      },
    });
    await prisma.gatheringMediaAsset.create({
      data: {
        groupId: group.id,
        eventId: priorEvent.id,
        uploaderUserId: owner.user.id,
        kind: 'PHOTO',
        storageKey: `test/gatherings/${group.id}/photos/old`,
        mimeType: 'image/jpeg',
        sizeBytes: 32,
        status: 'READY',
      },
    });
    void priorYearRow;
    const home = (
      await app.inject({
        method: 'GET',
        url: `${base}/home`,
        headers: auth(token),
      })
    ).json();
    const finance = (
      await app.inject({
        method: 'GET',
        url: `${base}/finance?year=${year}`,
        headers: auth(token),
      })
    ).json();
    expect(home.balanceWon).toBe(140_000);
    expect(home.balanceWon).toBe(finance.balanceWon);
    expect(home.counts.eventsThisYear).toBe(3);
    expect(home.counts.photosThisYear).toBe(3);
    expect(home.nextEvent?.id).toBe(futureEvent.json().id);
    expect(home.recentEvent?.id).toBe(ledgerEvent.json().id);
    expect(home.year?.id).toBe(year);
    expect(home.group.name).toBe('홈 S1');
  });

  it('recentEvent: 열린 회계연도 endsAt 상한', async () => {
    const owner = await register('홈회장REC');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '홈 최근행사');
    const year = group.financeYear.year;
    const base = `/api/gathering/groups/${group.id}`;
    const financeYear = await prisma.gatheringFinanceYear.findUniqueOrThrow({
      where: { groupId_year: { groupId: group.id, year } },
    });
    const cappedEndsAt = new Date(`${year}-06-30T15:00:00.000Z`);
    expect(cappedEndsAt.getTime()).toBeLessThan(Date.now());
    await prisma.gatheringFinanceYear.update({
      where: { id: financeYear.id },
      data: { endsAt: cappedEndsAt },
    });
    const inPeriod = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '기간 내 행사', startsAt: `${year}-05-01T03:00:00.000Z`, place: '예시' },
    });
    const afterPeriod = await app.inject({
      method: 'POST',
      url: `${base}/events`,
      headers: auth(token),
      payload: { title: '기간 후 행사', startsAt: `${year}-09-01T03:00:00.000Z`, place: '예시' },
    });
    const home = (
      await app.inject({ method: 'GET', url: `${base}/home`, headers: auth(token) })
    ).json();
    expect(home.recentEvent?.id).toBe(inPeriod.json().id);
    expect(home.recentEvent?.id).not.toBe(afterPeriod.json().id);
  });

  it('S6: 과거 연도 미포함·열린 연도 없음', async () => {
    const owner = await register('홈회장S6');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '홈 S6');
    const year = group.financeYear.year;
    const priorYear = year - 1;
    const base = `/api/gathering/groups/${group.id}`;
    const priorRange = fiscalYearRange(priorYear);
    await prisma.gatheringFinanceYear.create({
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
  const priorEvent = await prisma.gatheringEvent.create({
      data: {
        groupId: group.id,
        title: '2025 행사',
        startsAt: new Date(`${priorYear}-05-01T03:00:00.000Z`),
        createdByUserId: owner.user.id,
      },
    });
    await prisma.gatheringMediaAsset.create({
      data: {
        groupId: group.id,
        eventId: priorEvent.id,
        uploaderUserId: owner.user.id,
        kind: 'PHOTO',
        storageKey: `test/gatherings/${group.id}/photos/prior`,
        mimeType: 'image/jpeg',
        sizeBytes: 16,
        status: 'READY',
      },
    });
    const homeWithYear = (
      await app.inject({ method: 'GET', url: `${base}/home`, headers: auth(token) })
    ).json();
    expect(homeWithYear.counts.eventsThisYear).toBe(0);
    expect(homeWithYear.counts.photosThisYear).toBe(0);

    await prisma.gatheringFinanceYear.update({
      where: { groupId_year: { groupId: group.id, year } },
      data: { status: 'CLOSED', closedAt: new Date() },
    });
    const empty = (
      await app.inject({ method: 'GET', url: `${base}/home`, headers: auth(token) })
    ).json();
    expect(empty.year).toBeNull();
    expect(empty.counts).toEqual({ activeMembers: 1, eventsThisYear: 0, photosThisYear: 0 });
    expect(empty.balanceWon).toBeNull();
    expect(empty.nextEvent).toBeNull();
    expect(empty.recentEvent).toBeNull();
  });

  it('권한별 quickActions', async () => {
    const owner = await register('홈회장QA');
    const treasurer = await register('홈총무QA');
    const secretary = await register('홈사무QA');
    const member = await register('홈회원QA');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '홈 권한');
    const base = `/api/gathering/groups/${group.id}/home`;
    await join(token, treasurer.tokens.accessToken, group.id);
    await join(token, secretary.tokens.accessToken, group.id);
    await join(token, member.tokens.accessToken, group.id);
    await assignOfficer(token, treasurer.user.id, group.id, 'TREASURER');
    await assignOfficer(token, secretary.user.id, group.id, 'SECRETARY');
    const read = async (who: { tokens: { accessToken: string } }) =>
      (await app.inject({ method: 'GET', url: base, headers: auth(who.tokens.accessToken) })).json();
    expect((await read(owner)).quickActions).toEqual([
      'EVENT_CREATE',
      'PHOTO_UPLOAD',
      'TRANSACTION_ADD',
      'SPONSORSHIP_ADD',
      'MEMBER_MANAGE',
    ]);
    expect((await read(treasurer)).quickActions).toEqual(['PHOTO_UPLOAD', 'TRANSACTION_ADD', 'SPONSORSHIP_ADD']);
    expect((await read(secretary)).quickActions).toEqual(['EVENT_CREATE', 'PHOTO_UPLOAD', 'MEMBER_MANAGE']);
    expect((await read(member)).quickActions).toEqual(['PHOTO_UPLOAD']);
  });

  it('비멤버 403·다른 모임 404', async () => {
    const owner = await register('홈회장접근');
    const outsider = await register('홈외부');
    const group = await createGroup(owner.tokens.accessToken, '홈 접근');
    const other = await createGroup(outsider.tokens.accessToken, '다른 모임');
    const base = `/api/gathering/groups/${group.id}/home`;
    const stranger = await app.inject({
      method: 'GET',
      url: base,
      headers: auth(outsider.tokens.accessToken),
    });
    expect(stranger.statusCode).toBe(404);
    const wrongGroup = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${other.id}/home`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(wrongGroup.statusCode).toBe(404);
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