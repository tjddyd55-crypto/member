import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';

// STEP16 P8-01: 전체 회귀 중 권한·개인정보 불변식을 한 파일에서 점검한다. 모든 데이터는 합성 데이터다.
const fixture = randomUUID();
const password = 'LocalFixturePassw0rd!';
const ROOT = resolve(import.meta.dirname, '../../../..');

let app: FastifyInstance;
let districtId: string;
let localId: string;
let otherLocalId: string;
const userIds: string[] = [];
const localIds: string[] = [];

type Account = { id: string; headers: Record<string, string> };

async function register(name: string, targetLocalId: string): Promise<Account> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone: '010008' + randomInt(10000, 100000),
      name,
      localId: targetLocalId,
      password,
      directoryConsent: true,
      birthDate: '1988-03-03',
      sex: 'MALE',
    },
  });
  expect(res.statusCode).toBe(200);
  const { user, tokens } = res.json();
  userIds.push(user.id as string);
  return { id: user.id as string, headers: { authorization: 'Bearer ' + tokens.accessToken } };
}

async function member(name: string, target: string, status: 'ACTIVE' | 'PENDING' | 'SUSPENDED' = 'ACTIVE') {
  const acc = await register(name, target);
  await prisma.localMembership.create({ data: { userId: acc.id, localId: target, status } });
  return acc;
}

const READ_ROUTES = [
  'ping',
  'me/profile',
  'members',
  'position-roster',
  'presidents',
  'schedule',
  'notices',
  'library/folders',
  'bylaws/current',
  'subscription',
];

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  app = await buildApp();
  await app.ready();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 회귀 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = fixture + '-' + suffix;
    const local = await prisma.local.create({
      data: { districtId, code, slug: code, name: '가상 회귀 로컬 ' + suffix, verificationState: 'CONFIRMED', serviceEnabled: true },
    });
    localIds.push(local.id);
    if (suffix === 'a') localId = local.id;
    else otherLocalId = local.id;
  }
});

beforeEach(() => gatheringAuthLimiter.reset());

afterAll(async () => {
  if (userIds.length > 0) {
    const profiles = await prisma.memberProfile.findMany({ where: { OR: [{ userId: { in: userIds } }, { localId: { in: localIds } }] }, select: { id: true } }).catch(() => []);
    const pids = profiles.map((p) => p.id);
    if (pids.length > 0) {
      await prisma.memberFamily.deleteMany({ where: { memberProfileId: { in: pids } } }).catch(() => undefined);
      await prisma.memberProfile.deleteMany({ where: { id: { in: pids } } }).catch(() => undefined);
    }
    await prisma.localMembership.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringSession.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.gatheringProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  await prisma.local.deleteMany({ where: { id: { in: localIds } } });
  await prisma.district.deleteMany({ where: { id: districtId } });
  await app.close();
  await prisma.$disconnect();
});

describe('P8-01 권한 회귀', () => {
  it('비로그인 요청은 로컬 조회 API에서 모두 거부된다', async () => {
    for (const route of READ_ROUTES) {
      const res = await app.inject({ method: 'GET', url: '/api/local/' + localId + '/' + route });
      expect([401, 403], route).toContain(res.statusCode);
    }
  });

  it('다른 로컬의 활성 회원은 이 로컬 자료를 볼 수 없다', async () => {
    const outsider = await member('가상 타로컬', otherLocalId);
    for (const route of READ_ROUTES) {
      const res = await app.inject({ method: 'GET', url: '/api/local/' + localId + '/' + route, headers: outsider.headers });
      expect([403, 404], route).toContain(res.statusCode);
    }
  });

  it('승인 대기·정지 회원은 회원수첩을 볼 수 없다', async () => {
    const pending = await member('가상 대기', localId, 'PENDING');
    const suspended = await member('가상 정지', localId, 'SUSPENDED');
    for (const acc of [pending, suspended]) {
      for (const route of ['members', 'position-roster', 'library/folders']) {
        const res = await app.inject({ method: 'GET', url: '/api/local/' + localId + '/' + route, headers: acc.headers });
        expect(res.statusCode, route).toBe(403);
      }
    }
  });

  it('일반 회원은 로컬 관리자 전용 기능을 쓸 수 없다', async () => {
    const plain = await member('가상 일반', localId);
    const ping = await app.inject({ method: 'GET', url: '/api/local/' + localId + '/admin-ping', headers: plain.headers });
    expect(ping.statusCode).toBe(403);
    const sms = await app.inject({ method: 'GET', url: '/api/local/' + localId + '/sms', headers: plain.headers });
    expect([403, 404]).toContain(sms.statusCode);
    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/local/' + localId + '/local-settings',
      headers: plain.headers,
      payload: {},
    });
    expect(patch.statusCode).toBe(403);
  });

  it('활성 회원은 자기 로컬 회원수첩을 볼 수 있다(회귀 기준선)', async () => {
    const ok = await member('가상 활성', localId);
    const res = await app.inject({ method: 'GET', url: '/api/local/' + localId + '/members', headers: ok.headers });
    expect(res.statusCode).toBe(200);
  });
});

describe('P8-01 개인정보 불변식', () => {
  it('결혼기념일·배우자 생일은 본인 입력으로도 저장되지 않는다', async () => {
    const me = await member('가상 개인정보', localId);
    await prisma.memberProfile.create({
      data: { localId, userId: me.id, name: '가상 개인정보', memberNumber: 'P-' + fixture.slice(0, 8), phone: '01000000000', birthDate: new Date('1988-03-03') },
    });
    const prof0 = await prisma.memberProfile.findFirstOrThrow({ where: { userId: me.id, localId } });
    await prisma.localMembership.updateMany({ where: { userId: me.id, localId }, data: { memberProfileId: prof0.id } });
    const prof = await app.inject({
      method: 'PATCH',
      url: '/api/local/' + localId + '/me/profile',
      headers: me.headers,
      payload: { weddingAnniversary: '2010-05-01', spouseBirthday: '1980-01-01' },
    });
    expect(prof.statusCode).toBe(400);
    const fam = await app.inject({
      method: 'POST',
      url: '/api/local/' + localId + '/me/families',
      headers: me.headers,
      payload: { relationship: 'SPOUSE', name: '가상 배우자', consent: true, spouseBirthday: '1980-01-01', weddingAnniversary: '2010-05-01' },
    });
    expect(fam.statusCode).toBe(400);
    const mine = await app.inject({ method: 'GET', url: '/api/local/' + localId + '/me/profile', headers: me.headers });
    expect(mine.body).not.toMatch(/spouseBirthday|weddingAnniversary/);
  });

  it('스키마·마이그레이션은 배우자 생일 컬럼을 추가하지 않고, 기존 결혼기념일 컬럼은 새로 만들지 않았다', () => {
    const schema = readFileSync(resolve(ROOT, 'prisma/schema.prisma'), 'utf8');
    expect(schema).not.toMatch(/spouseBirthday/i);
    const root = resolve(ROOT, 'prisma/migrations');
    const newer = readdirSync(root).filter((n) => /^2026(11[3-9]|12)/.test(n) && n >= '20261129');
    for (const folder of newer) {
      const sql = readFileSync(resolve(root, folder, 'migration.sql'), 'utf8');
      expect(sql, folder).not.toMatch(/spouse_?birthday|wedding_?anniversary/i);
    }
  });

  it('초대장 참석 응답과 앱 출석은 별도 테이블이며 서로를 참조하지 않는다', () => {
    const schema = readFileSync(resolve(ROOT, 'prisma/schema.prisma'), 'utf8');
    const block = (name: string) => {
      const m = schema.match(new RegExp('model ' + name + ' \\{([\\s\\S]*?)\\n\\}'));
      expect(m, name).not.toBeNull();
      return m![1];
    };
    expect(block('GatheringInvitationRsvp')).not.toMatch(/GatheringEventAttendance|attendanceId/i);
    expect(block('GatheringEventAttendance')).not.toMatch(/Rsvp/i);
  });
});
