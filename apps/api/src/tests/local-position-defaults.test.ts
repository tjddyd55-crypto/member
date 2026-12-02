import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import {
  ALL_DEFAULT_POSITIONS,
  DEFAULT_POSITIONS_ACTIVE,
  DEFAULT_POSITIONS_OB,
} from '../modules/local/position-defaults.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let admin: Account;
let otherAdmin: Account;
let member: Account;
let pendingMember: Account;
type Account = Awaited<ReturnType<typeof signup>>;

async function signup(target = localId) {
  const phone = `010003${randomInt(10000, 100000)}`;
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '가상 기본직책 회원',
      localId: target,
      password: 'LocalFixturePassw0rd!',
      directoryConsent: true,
      birthDate: '1980-01-15',
      sex: 'MALE',
    },
  });
  expect(response.statusCode).toBe(200);
  const { user, tokens } = response.json();
  const id = user.id as string;
  userIds.push(id);
  return { id, phone, headers: { authorization: `Bearer ${tokens.accessToken}` } };
}

function defaultsUrl(target = localId) {
  return `/api/local/${target}/positions/defaults`;
}

function call(
  method: 'POST' | 'PATCH' | 'PUT',
  path: string,
  payload?: object,
  actor: Account | null = admin,
  target = localId,
) {
  const base = `/api/local/${target}/positions`;
  const url = path === '/defaults' ? `${base}/defaults` : `${base}${path}`;
  return app.inject({ method, url, payload, headers: actor?.headers });
}

function expectError(response: Awaited<ReturnType<typeof call>>, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json().error.code).toBe(code);
}

describe('기본 직책 상수(P4-02)', () => {
  it('현역 8·특우 6이며 (organization,name) 중복이 없고 정원·분류 규칙을 만족한다', () => {
    expect(DEFAULT_POSITIONS_ACTIVE).toHaveLength(8);
    expect(DEFAULT_POSITIONS_OB).toHaveLength(6);

    const keys = new Set<string>();
    for (const def of ALL_DEFAULT_POSITIONS) {
      const key = `${def.organization}:${def.name}`;
      expect(keys.has(key)).toBe(false);
      keys.add(key);
      expect(def.defaultCapacity).toBeGreaterThanOrEqual(1);
      expect(def.defaultCapacity).toBeLessThanOrEqual(20);
    }

    const secretariat = ALL_DEFAULT_POSITIONS.filter((d) => d.category === 'SECRETARIAT');
    expect(secretariat).toHaveLength(2);
    expect(secretariat.every((d) => d.name === '사무국장')).toBe(true);

    const obVp = DEFAULT_POSITIONS_OB.find((d) => d.name === '부회장');
    expect(obVp?.defaultCapacity).toBe(2);
  });
});

describe('로컬 기본 직책 자동 생성(P4-02)', () => {
  beforeAll(async () => {
    app = await buildApp();
    districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 기본직책 지구' } })).id;
    for (const suffix of ['a', 'b']) {
      const code = `${fixture}-${suffix}`;
      const local = await prisma.local.create({
        data: {
          districtId,
          code,
          slug: code,
          name: `가상 기본직책 ${suffix}`,
          verificationState: 'CONFIRMED',
          serviceEnabled: true,
        },
      });
      localIds.push(local.id);
    }
    [localId, otherLocalId] = localIds;
    admin = await signup();
    otherAdmin = await signup(otherLocalId);
    member = await signup();
    pendingMember = await signup();
    await prisma.localMembership.createMany({
      data: [
        { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
        { userId: otherAdmin.id, localId: otherLocalId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
        { userId: member.id, localId, status: 'ACTIVE' },
        { userId: pendingMember.id, localId, status: 'PENDING' },
      ],
    });
  });

  afterAll(async () => {
    try {
      await app?.close();
      const userId = { in: userIds };
      const localIdIn = { in: localIds };
      await prisma.$transaction([
        prisma.positionYearSlot.deleteMany({ where: { localId: localIdIn } }),
        prisma.positionMaster.deleteMany({ where: { localId: localIdIn } }),
        prisma.auditLog.deleteMany({ where: { actorUserId: userId, localId: localIdIn } }),
        prisma.localMembership.deleteMany({ where: { userId, localId: localIdIn } }),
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

  it('일반 회원·PENDING은 403이고 관리자만 허용한다', async () => {
    expectError(await call('POST', '/defaults', {}, member), 403, 'LOCAL_FORBIDDEN');
    expectError(await call('POST', '/defaults', {}, pendingMember), 403, 'LOCAL_PENDING');
    expectError(await call('POST', '/defaults', {}, null), 401, 'UNAUTHORIZED');
  });

  it('다른 로컬 관리자는 접근할 수 없다', async () => {
    expectError(await call('POST', '/defaults', {}, otherAdmin), 403, 'LOCAL_NOT_MEMBER');
  });

  it('현역·특우 기본 직책 14개를 생성하고 재호출 시 멱등한다', async () => {
    const first = await call('POST', '/defaults', {});
    expect(first.statusCode).toBe(200);
    const body = first.json();
    expect(body.created).toHaveLength(14);
    expect(body.skipped).toHaveLength(0);
    expect(body.slotsCreated).toBe(0);
    expect(body.year).toBeNull();

    const count = await prisma.positionMaster.count({ where: { localId } });
    expect(count).toBe(14);

    const second = await call('POST', '/defaults', {});
    expect(second.statusCode).toBe(200);
    const again = second.json();
    expect(again.created).toHaveLength(0);
    expect(again.skipped).toHaveLength(14);
    expect(again.slotsCreated).toBe(0);
  });

  it('organization 단일 지정·strict body·연도 검증을 처리한다', async () => {
    const onlyObLocal = otherLocalId;
    const onlyOb = await app.inject({
      method: 'POST',
      url: `/api/local/${onlyObLocal}/positions/defaults`,
      payload: { organization: 'OB' },
      headers: otherAdmin.headers,
    });
    expect(onlyOb.statusCode).toBe(200);
    expect(onlyOb.json().created).toHaveLength(6);

    expectError(await call('POST', '/defaults', { organization: 'OB', extra: true }), 400, 'VALIDATION_ERROR');
    expectError(await call('POST', '/defaults', { year: 1899 }), 400, 'VALIDATION_ERROR');
    expectError(await call('POST', '/defaults', { year: 2201 }), 400, 'VALIDATION_ERROR');
  });

  it('관리자가 수정·비활성화한 기본 직책과 슬롯을 덮어쓰지 않는다', async () => {
    const chair = await prisma.positionMaster.findFirst({
      where: { localId, organization: 'ACTIVE', name: '회장' },
    });
    expect(chair).toBeTruthy();

    await call('PATCH', `/${chair!.id}`, { name: '총재', isActive: false });
    const secretary = await prisma.positionMaster.findFirst({
      where: { localId, organization: 'ACTIVE', name: '사무국장' },
    });
    const year = 2028;
    await call('PUT', `/years/${year}/slots`, {
      slots: [{ positionId: secretary!.id, capacity: 3, sortOrder: 99 }],
    });

    const withYear = await call('POST', '/defaults', { year });
    expect(withYear.statusCode).toBe(200);
    const result = withYear.json();
    expect(result.created).toHaveLength(0);
    expect(result.slotsCreated).toBeGreaterThan(0);

    const chairAfter = await prisma.positionMaster.findUnique({ where: { id: chair!.id } });
    expect(chairAfter?.name).toBe('총재');
    expect(chairAfter?.isActive).toBe(false);

    const chairSlot = await prisma.positionYearSlot.findFirst({
      where: { localId, year, positionMasterId: chair!.id },
    });
    expect(chairSlot).toBeNull();

    const secretarySlot = await prisma.positionYearSlot.findFirst({
      where: { localId, year, positionMasterId: secretary!.id },
    });
    expect(secretarySlot?.capacity).toBe(3);
    expect(secretarySlot?.sortOrder).toBe(99);

    const slotsAgain = await call('POST', '/defaults', { year });
    expect(slotsAgain.json().slotsCreated).toBe(0);
  });

  it('동일 이름이 이미 있으면 중복 생성하지 않는다', async () => {
    const conflictName = '회장';
    const before = await prisma.positionMaster.count({
      where: { localId, organization: 'OB', name: conflictName },
    });
    expect(before).toBe(1);
    const resp = await call('POST', '/defaults', { organization: 'OB' });
    expect(resp.json().created).toHaveLength(0);
    const after = await prisma.positionMaster.count({
      where: { localId, organization: 'OB', name: conflictName },
    });
    expect(after).toBe(1);
  });

  it('Promise.all 동시 호출에도 (localId, organization, name) 중복이 없다', async () => {
    const raceLocalCode = `${fixture}-race`;
    const raceLocal = await prisma.local.create({
      data: {
        districtId: districtId!,
        code: raceLocalCode,
        slug: raceLocalCode,
        name: '경합 로컬',
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    });
    localIds.push(raceLocal.id);
    const raceAdmin = await signup(raceLocal.id);
    await prisma.localMembership.create({
      data: { userId: raceAdmin.id, localId: raceLocal.id, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
    });
    const url = defaultsUrl(raceLocal.id);
    const headers = raceAdmin.headers;
    const responses = await Promise.all(
      Array.from({ length: 3 }, () =>
        app.inject({ method: 'POST', url, payload: {}, headers }),
      ),
    );
    for (const r of responses) {
      expect(r.statusCode).toBe(200);
    }
    const totalCreated = responses.reduce((n, r) => n + r.json().created.length, 0);
    expect(totalCreated).toBe(14);
    const masterCount = await prisma.positionMaster.count({ where: { localId: raceLocal.id } });
    expect(masterCount).toBe(14);
    for (const def of ALL_DEFAULT_POSITIONS) {
      const dup = await prisma.positionMaster.count({
        where: { localId: raceLocal.id, organization: def.organization, name: def.name },
      });
      expect(dup).toBe(1);
    }
  });

  it('기본 슬롯 생성과 관리자 슬롯 변경이 경합해도 관리자 설정을 보존한다', async () => {
    const secretary = await prisma.positionMaster.findFirstOrThrow({
      where: { localId, organization: 'ACTIVE', name: '사무국장' },
    });
    const year = 2031;
    expect(await prisma.positionYearSlot.count({ where: { localId, year } })).toBe(0);

    const [defaults, manual] = await Promise.all([
      call('POST', '/defaults', { year }),
      call('PUT', `/years/${year}/slots`, {
        slots: [{ positionId: secretary.id, capacity: 4, sortOrder: 98, isActive: false }],
      }),
    ]);
    expect(defaults.statusCode).toBe(200);
    expect(manual.statusCode).toBe(200);

    const rows = await prisma.positionYearSlot.findMany({
      where: { localId, year, positionMasterId: secretary.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ capacity: 4, sortOrder: 98, isActive: false });
    const activeMasters = await prisma.positionMaster.count({ where: { localId, isActive: true } });
    expect(await prisma.positionYearSlot.count({ where: { localId, year } })).toBe(activeMasters);
    expect((await call('POST', '/defaults', { year })).json().slotsCreated).toBe(0);
  });

  it('감사 로그 메타에 직책 이름 문자열이 없다', async () => {
    const logs = await prisma.auditLog.findMany({
      where: { localId, action: 'LOCAL_POSITION_DEFAULTS_ENSURED' },
    });
    expect(logs.length).toBeGreaterThan(0);
    for (const log of logs) {
      const raw = JSON.stringify(log);
      expect(raw).not.toContain('회장');
      expect(raw).not.toContain('사무국장');
      expect(raw).not.toContain('감사');
      if (log.metaJson) {
        const meta = JSON.parse(log.metaJson) as Record<string, unknown>;
        expect(meta).toHaveProperty('createdCount');
        expect(meta).toHaveProperty('slotsCreatedCount');
        expect(meta).not.toHaveProperty('name');
        expect(meta).not.toHaveProperty('names');
      }
    }
  });
});