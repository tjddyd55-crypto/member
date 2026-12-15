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
  await prisma.localMembership.createMany({
    data: [
      { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
      { userId: member.id, localId, status: 'ACTIVE' },
      { userId: outsider.id, localId: otherLocalId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
    ],
  });
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: [localId, otherLocalId] };
    await prisma.$transaction([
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

describe('P6-05 로컬 일정·전체 일정', () => {
  let firstId: string;
  let secondId: string;

  it('관리자가 일정을 등록한다', async () => {
    const second = await call('POST', '/events', admin, {
      title: '가상 둘째 일정',
      startsAt: '2031-03-20T09:00:00.000Z',
      place: '가상 장소',
    });
    expect(second.statusCode).toBe(200);
    secondId = second.json().event.id;
    const first = await call('POST', '/events', admin, {
      title: '가상 첫째 일정',
      startsAt: '2031-03-10T09:00:00.000Z',
      endsAt: '2031-03-10T11:00:00.000Z',
      description: '가상 설명',
    });
    expect(first.statusCode).toBe(200);
    firstId = first.json().event.id;
  });

  it('회원은 일정을 등록할 수 없다', async () => {
    const res = await call('POST', '/events', member, { title: '가상 무단 일정', startsAt: '2031-03-11T09:00:00.000Z' });
    expect(res.statusCode).toBe(403);
  });

  it('종료가 시작보다 빠르면 400', async () => {
    const res = await call('POST', '/events', admin, {
      title: '가상 역순 일정',
      startsAt: '2031-03-11T09:00:00.000Z',
      endsAt: '2031-03-11T08:00:00.000Z',
    });
    expect(res.statusCode).toBe(400);
  });

  it('회원은 기간 안 로컬 일정을 시작순으로 본다', async () => {
    const res = await call('GET', '/events' + range, member);
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { id: string }[];
    expect(items.map((e) => e.id)).toEqual([firstId, secondId]);
    expect(res.json().canManage).toBe(false);
  });

  it('전체 일정은 로컬 일정을 LOCAL 출처로 합쳐 준다', async () => {
    const res = await call('GET', '/schedule' + range, member);
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { id: string; source: string }[];
    expect(items.filter((e) => e.source === 'LOCAL').map((e) => e.id)).toEqual([firstId, secondId]);
  });

  it('수정·삭제하면 목록에서 반영된다', async () => {
    const patched = await call('PATCH', '/events/' + secondId, admin, { title: '가상 둘째 수정' });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().event.title).toBe('가상 둘째 수정');
    expect((await call('DELETE', '/events/' + secondId, admin)).statusCode).toBe(200);
    const ids = ((await call('GET', '/events' + range, member)).json().items as { id: string }[]).map((e) => e.id);
    expect(ids).toEqual([firstId]);
    expect((await call('GET', '/events/' + secondId, member)).statusCode).toBe(404);
  });

  it('다른 로컬 회원은 접근할 수 없다', async () => {
    expect((await call('GET', '/events' + range, outsider)).statusCode).toBe(403);
    expect((await call('GET', '/schedule' + range, outsider)).statusCode).toBe(403);
  });
});
