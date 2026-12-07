import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const positionIds: string[] = [];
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
  const phone = `010002${randomInt(10000, 100000)}`;
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '가상 로컬 직책 회원',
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

function posUrl(path: string, target = localId) {
  return `/api/local/${target}/positions${path}`;
}

function call(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT',
  path: string,
  payload?: object,
  actor: Account | null = admin,
  target = localId,
) {
  return app.inject({ method, url: posUrl(path, target), payload, headers: actor?.headers });
}

function expectError(response: Awaited<ReturnType<typeof call>>, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json().error.code).toBe(code);
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 로컬 직책 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 로컬 직책 ${suffix}`,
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

describe('로컬 직책 구조(P4-01)', () => {
  it('일반 회원은 조회만 가능하고 쓰기는 관리자만 허용한다', async () => {
    const list = await call('GET', '');
    expect(list.statusCode).toBe(200);
    expectError(await call('POST', '', { name: '회장', organization: 'ACTIVE', category: 'PRESIDIUM' }, member), 403, 'LOCAL_FORBIDDEN');
    expectError(
      await call('POST', '', { name: '회장', organization: 'ACTIVE', category: 'PRESIDIUM' }, pendingMember),
      403,
      'LOCAL_PENDING',
    );
    expectError(await call('GET', '', undefined, null), 401, 'UNAUTHORIZED');
  });

  it('다른 로컬 관리자는 접근할 수 없다', async () => {
    expectError(await call('GET', '', undefined, otherAdmin), 403, 'LOCAL_NOT_MEMBER');
    expectError(
      await call('POST', '', { name: '타 로컬 회장', organization: 'ACTIVE', category: 'PRESIDIUM' }, otherAdmin),
      403,
      'LOCAL_NOT_MEMBER',
    );
  });

  it('직책 생성·검증·중복 409를 처리한다', async () => {
    const created = await call('POST', '', {
      name: '회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
      sortOrder: 0,
    });
    expect(created.statusCode).toBe(200);
    const { position } = created.json();
    positionIds.push(position.id);
    expect(position).toMatchObject({
      name: '회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
      isActive: true,
    });

    expectError(
      await call('POST', '', { name: '회장', organization: 'ACTIVE', category: 'OFFICER' }),
      409,
      'POSITION_DUPLICATE',
    );
    expectError(
      await call('POST', '', { name: '', organization: 'ACTIVE', category: 'OFFICER' }),
      400,
      'VALIDATION_ERROR',
    );
    expectError(
      await call('POST', '', { name: '임원', organization: 'ACTIVE', category: 'OFFICER', defaultCapacity: 21 }),
      400,
      'VALIDATION_ERROR',
    );

    const ob = await call('POST', '', { name: '특우회장', organization: 'OB', category: 'PRESIDIUM' });
    expect(ob.statusCode).toBe(200);
    positionIds.push(ob.json().position.id);
  });

  it('목록 필터(organization, includeInactive)와 수정·비활성화를 지원한다', async () => {
    const secretary = await call('POST', '', {
      name: '사무국장',
      organization: 'ACTIVE',
      category: 'SECRETARIAT',
      sortOrder: 5,
    });
    const secretaryId = secretary.json().position.id as string;
    positionIds.push(secretaryId);

    const activeOnly = await call('GET', '?organization=ACTIVE');
    expect(activeOnly.json().items.every((p: { organization: string }) => p.organization === 'ACTIVE')).toBe(true);

    const deactivated = await call('PATCH', `/${secretaryId}`, { isActive: false });
    expect(deactivated.json().position.isActive).toBe(false);

    const hidden = await call('GET', '?organization=ACTIVE');
    expect(hidden.json().items.find((p: { id: string }) => p.id === secretaryId)).toBeUndefined();

    const withInactive = await call('GET', '?organization=ACTIVE&includeInactive=true');
    expect(withInactive.json().items.find((p: { id: string }) => p.id === secretaryId)?.isActive).toBe(false);

    const revived = await call('PATCH', `/${secretaryId}`, { isActive: true, name: '총무', category: 'SECRETARIAT' });
    expect(revived.json().position).toMatchObject({ isActive: true, name: '총무' });

    expectError(await call('PATCH', `/${secretaryId}`, { isActive: false }, member), 403, 'LOCAL_FORBIDDEN');
    expectError(await call('PATCH', '/nonexistent', { name: 'x' }), 404, 'POSITION_NOT_FOUND');
  });

  it('타 로컬 직책 id 수정은 404이다', async () => {
    const foreign = await prisma.positionMaster.create({
      data: { localId: otherLocalId, name: '타지역 회장', organization: 'ACTIVE', category: 'PRESIDIUM' },
    });
    positionIds.push(foreign.id);
    try {
      expectError(await call('PATCH', `/${foreign.id}`, { name: '침범' }), 404, 'POSITION_NOT_FOUND');
    } finally {
      await prisma.positionYearSlot.deleteMany({ where: { positionMasterId: foreign.id } });
      await prisma.positionMaster.delete({ where: { id: foreign.id } });
    }
  });

  it('연도 슬롯 조회·upsert·검증을 수행한다', async () => {
    const masterIds = positionIds.filter(Boolean);
    const year = 2026;
    const put = await call('PUT', `/years/${year}/slots`, {
      slots: [
        { positionId: masterIds[0], capacity: 2, sortOrder: 1 },
        { positionId: masterIds[1], capacity: 1, sortOrder: 2 },
      ],
    });
    expect(put.statusCode).toBe(200);
    const { items } = put.json();
    expect(items).toHaveLength(2);
    expect(items[0].position.organization).toBe('ACTIVE');

    const read = await call('GET', `/years/${year}`);
    expect(read.statusCode).toBe(200);
    expect(read.json().items).toHaveLength(2);

    expectError(
      await call('PUT', `/years/${year}/slots`, {
        slots: [{ positionId: masterIds[0] }, { positionId: masterIds[0] }],
      }),
      400,
      'POSITION_SLOT_DUPLICATE',
    );

    expectError(
      await call('PUT', `/years/${year}/slots`, {
        slots: [{ positionId: masterIds[0], capacity: 0 }],
      }),
      400,
      'VALIDATION_ERROR',
    );

    const foreign = await prisma.positionMaster.create({
      data: { localId: otherLocalId, name: '타 슬롯', organization: 'OB', category: 'OFFICER' },
    });
    try {
      expectError(
        await call('PUT', `/years/${year}/slots`, { slots: [{ positionId: foreign.id }] }),
        404,
        'POSITION_NOT_FOUND',
      );
    } finally {
      await prisma.positionYearSlot.deleteMany({ where: { positionMasterId: foreign.id } });
      await prisma.positionMaster.delete({ where: { id: foreign.id } });
    }

    expectError(await call('PUT', '/years/1899/slots', { slots: [{ positionId: masterIds[0] }] }), 400, 'POSITION_YEAR_INVALID');
    expectError(await call('GET', '/years/3000'), 400, 'POSITION_YEAR_INVALID');
  });

  it('동일 직책명 동시 생성 시 하나만 성공하고 나머지는 409이다', async () => {
    const raceName = `경합${randomUUID().slice(0, 8)}`;
    const payload = { name: raceName, organization: 'ACTIVE' as const, category: 'OFFICER' as const };
    const responses = await Promise.all(
      Array.from({ length: 4 }, () => call('POST', '', payload)),
    );
    const success = responses.filter((r) => r.statusCode === 200);
    const conflicts = responses.filter((r) => r.statusCode === 409);
    expect(success).toHaveLength(1);
    expect(conflicts).toHaveLength(3);
    for (const r of conflicts) {
      expect(r.json().error.code).toBe('POSITION_DUPLICATE');
    }
    positionIds.push(success[0]!.json().position.id as string);
    const count = await prisma.positionMaster.count({
      where: { localId, organization: 'ACTIVE', name: raceName },
    });
    expect(count).toBe(1);
  });

  it('seed 정리 시 PositionYearSlot을 PositionMaster보다 먼저 삭제한다', () => {
    const seedPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../prisma/seed.ts');
    const src = readFileSync(seedPath, 'utf8');
    const slotIdx = src.indexOf('positionYearSlot.deleteMany');
    const masterIdx = src.indexOf('positionMaster.deleteMany');
    expect(slotIdx).toBeGreaterThan(-1);
    expect(masterIdx).toBeGreaterThan(-1);
    expect(slotIdx).toBeLessThan(masterIdx);
  });

  it('슬롯이 있는 직책은 슬롯 선삭제 후 마스터를 삭제할 수 있다', async () => {
    const created = await call('POST', '', {
      name: `슬롯${randomUUID().slice(0, 8)}`,
      organization: 'ACTIVE',
      category: 'OFFICER',
    });
    const positionId = created.json().position.id as string;
    const year = 2027;
    await prisma.positionYearSlot.create({
      data: { localId, year, positionMasterId: positionId, capacity: 1, sortOrder: 0 },
    });
    await prisma.positionYearSlot.deleteMany({ where: { localId, positionMasterId: positionId } });
    await prisma.positionMaster.delete({ where: { id: positionId } });
    const remaining = await prisma.positionMaster.findUnique({ where: { id: positionId } });
    expect(remaining).toBeNull();
  });

  it('감사 로그에 직책명·전화번호 등 값이 없다', async () => {
    const logs = await prisma.auditLog.findMany({
      where: { localId, actorUserId: admin.id, action: { startsWith: 'LOCAL_POSITION_' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs.length).toBeGreaterThan(0);
    for (const log of logs) {
      const body = JSON.stringify(log);
      expect(body).not.toMatch(/010002\d{5}/); // test phone pattern; plain "010" can occur in random cuids
      expect(body).not.toContain('회장');
      expect(body).not.toContain('총무');
      if (log.metaJson) {
        const meta = JSON.parse(log.metaJson) as Record<string, unknown>;
        expect(meta).not.toHaveProperty('name');
        expect(meta).not.toHaveProperty('phone');
      }
    }
  });
});