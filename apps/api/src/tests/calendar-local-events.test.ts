import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const userIds: string[] = [];

let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let admin: Account;
let member: Account;
let outsider: Account;
let pending: Account;
let groupId: string;

type Account = { id: string; headers: { authorization: string } };

async function signup(target: string): Promise<Account> {
  const phone = '010007' + String(randomInt(10000, 100000));
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '가상 일정 회원',
      localId: target,
      password: 'LocalFixturePassw0rd!',
      directoryConsent: true,
      birthDate: '1985-06-01',
      sex: 'MALE',
    },
  });
  expect(response.statusCode).toBe(200);
  const { user, tokens } = response.json();
  userIds.push(user.id as string);
  return { id: user.id as string, headers: { authorization: 'Bearer ' + tokens.accessToken } };
}

function call(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  actor: Account,
  payload?: object,
  target = localId,
) {
  return app.inject({ method, url: '/api/local/' + target + path, payload, headers: actor.headers });
}

const FROM = '2031-03-01T00:00:00.000Z';
const TO = '2031-04-01T00:00:00.000Z';
const range = '?from=' + FROM + '&to=' + TO;

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 일정 지구' } })).id;
  const mk = async (suffix: string) => {
    const code = fixture + suffix;
    return (
      await prisma.local.create({
        data: { districtId: districtId!, code, slug: code, name: '가상 일정 로컬', verificationState: 'CONFIRMED', serviceEnabled: true },
      })
    ).id;
  };
  localId = await mk('-a');
  otherLocalId = await mk('-b');
  admin = await signup(localId);
  member = await signup(localId);
  outsider = await signup(otherLocalId);
  pending = await signup(localId);
  await prisma.localMembership.createMany({
    data: [
      { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
      { userId: member.id, localId, status: 'ACTIVE' },
      { userId: outsider.id, localId: otherLocalId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
      { userId: pending.id, localId, status: 'PENDING' },
    ],
  });
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: [localId, otherLocalId] };
    await prisma.$transaction([
      prisma.gatheringEvent.deleteMany({ where: { groupId } }),
      prisma.gatheringRoleAssignment.deleteMany({ where: { groupId } }),
      prisma.gatheringAuditLog.deleteMany({ where: { groupId } }),
      prisma.gatheringMembership.deleteMany({ where: { groupId } }),
      prisma.gatheringNotification.deleteMany({ where: { groupId } }),
      prisma.gatheringEventAttendance.deleteMany({ where: { groupId } }),
      prisma.gatheringExecutiveTerm.deleteMany({ where: { groupId } }),
      prisma.gatheringInvite.deleteMany({ where: { groupId } }),
      prisma.gatheringFinanceYear.deleteMany({ where: { groupId } }),
      prisma.gatheringSubscriptionAudit.deleteMany({ where: { groupId } }),
      prisma.gatheringSubscription.deleteMany({ where: { groupId } }),
      prisma.gatheringTrialClaim.deleteMany({ where: { groupId } }),
      prisma.gatheringGroup.deleteMany({ where: { id: groupId } }),
      prisma.event.deleteMany({ where: { localId: localIdIn } }),
      prisma.auditLog.deleteMany({ where: { localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { userId } }),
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


type Row = { id: string; title: string; source?: string; localId?: string | null; localName?: string | null; groupName: string; startsAt: string };

async function timeline(actor: Account, direction: 'upcoming' | 'past', extra = '') {
  const res = await app.inject({
    method: 'GET',
    url: '/api/gathering/calendar/timeline?includeLocal=1&direction=' + direction + extra,
    headers: actor.headers,
  });
  expect(res.statusCode).toBe(200);
  return res.json() as { items: Row[]; nextCursor: string | null };
}

describe('전체 일정에 승인된 로컬의 로컬 일정 포함', () => {
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const mkLocal = async (title: string, startsAt: string, extra: object = {}) =>
      (await prisma.event.create({ data: { localId, title, startsAt: new Date(startsAt), ...extra } })).id;
    ids.l1 = await mkLocal('가상 로컬 일정 1', '2031-03-05T01:00:00.000Z');
    ids.l2 = await mkLocal('가상 로컬 일정 2', '2031-03-10T01:00:00.000Z');
    ids.lc = await mkLocal('가상 취소 로컬 일정', '2031-03-12T01:00:00.000Z', { status: 'CANCELLED' });
    ids.ld = await mkLocal('가상 삭제 로컬 일정', '2031-03-13T01:00:00.000Z', { deletedAt: new Date() });
    ids.lp = await mkLocal('가상 지난 로컬 일정', '2020-03-05T01:00:00.000Z');
    ids.other = (await prisma.event.create({ data: { localId: otherLocalId, title: '가상 다른 로컬 일정', startsAt: new Date('2031-03-06T01:00:00.000Z') } })).id;
    const g = await app.inject({ method: 'POST', url: '/api/gathering/groups', headers: member.headers, payload: { name: '가상 일정 모임' } });
    expect(g.statusCode).toBe(200);
    groupId = g.json().id ?? g.json().group?.id;
    for (const [key, title, startsAt] of [
      ['g1', '가상 모임 일정 1', '2031-03-05T01:00:00.000Z'],
      ['g2', '가상 모임 일정 2', '2031-03-20T01:00:00.000Z'],
    ]) {
      const e = await app.inject({ method: 'POST', url: '/api/gathering/groups/' + groupId + '/events', headers: member.headers, payload: { title, startsAt } });
      expect(e.statusCode).toBe(200);
      ids[key] = e.json().id;
    }
  });

  it('승인 회원: 다가오는 일정에 로컬 일정과 모임 일정이 기존 정렬(시작 오름차순, id)로 함께 나온다', async () => {
    const { items } = await timeline(member, 'upcoming');
    const mine = items.filter((r) => Object.values(ids).includes(r.id));
    const expected = [ids.l1, ids.g1].sort();
    expect(mine.map((r) => r.id)).toEqual([...expected, ids.l2, ids.g2]);
    const local = mine.find((r) => r.id === ids.l1)!;
    expect(local.source).toBe('LOCAL');
    expect(local.localId).toBe(localId);
    expect(local.localName).toBe('가상 일정 로컬');
    expect(mine.find((r) => r.id === ids.g1)!.source).toBe('GATHERING');
    expect(mine.find((r) => r.id === ids.g1)!.groupName).toBe('가상 일정 모임');
    // 일반 회원에게는 취소 일정이 보이지 않고, 삭제·다른 로컬 일정은 제외
    expect(items.some((r) => [ids.lc, ids.ld, ids.other].includes(r.id))).toBe(false);
  });

  it('지난 일정은 기존처럼 시작 내림차순', async () => {
    const { items } = await timeline(member, 'past');
    expect(items.some((r) => r.id === ids.lp && r.source === 'LOCAL')).toBe(true);
    const times = items.map((r) => new Date(r.startsAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it('관리자에게는 취소된 로컬 일정도 로컬 일정 목록과 같이 보인다', async () => {
    const { items } = await timeline(admin, 'upcoming');
    expect(items.some((r) => r.id === ids.lc)).toBe(true);
  });

  it('승인 대기 회원과 다른 로컬 회원에게는 이 로컬 일정이 나오지 않는다', async () => {
    for (const actor of [pending, outsider]) {
      const { items } = await timeline(actor, 'upcoming');
      expect(items.some((r) => r.id === ids.l1 || r.id === ids.l2)).toBe(false);
    }
    const other = await timeline(outsider, 'upcoming');
    expect(other.items.some((r) => r.id === ids.other && r.source === 'LOCAL')).toBe(true);
  });

  it('커서로 이어서 불러와도 중복·누락 없이 같은 순서', async () => {
    const all = (await timeline(member, 'upcoming', '&limit=100')).items;
    const paged: Row[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 50; i++) {
      const page = await timeline(member, 'upcoming', '&limit=1' + (cursor ? '&cursor=' + cursor : ''));
      paged.push(...page.items);
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    expect(paged.map((r) => r.id)).toEqual(all.map((r) => r.id));
  });

  it('includeLocal 없이 호출하면 기존처럼 모임 일정만 반환한다', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/gathering/calendar/timeline?limit=100', headers: member.headers });
    expect(res.statusCode).toBe(200);
    expect(res.json().items.some((r: Row) => r.id === ids.l1)).toBe(false);
    expect(res.json().items.some((r: Row) => r.id === ids.g1)).toBe(true);
  });

  it('로컬 일정 상세는 승인 회원만 볼 수 있다', async () => {
    expect((await call('GET', '/events/' + ids.l1, member)).statusCode).toBe(200);
    expect((await call('GET', '/events/' + ids.l1, pending)).statusCode).toBe(403);
    expect((await call('GET', '/events/' + ids.l1, outsider)).statusCode).toBe(403);
  });
});
