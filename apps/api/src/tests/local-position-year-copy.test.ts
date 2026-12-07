import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const profileIds: string[] = [];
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

const PRIVATE_KEYS = ['phone', 'email', 'birthDate', 'homeAddress', 'hanjaName', 'englishName'] as const;

async function signup(target = localId, memberName = '가상 연도복사 회원') {
  const phone = `010004${randomInt(10000, 100000)}`;
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: memberName,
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
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT',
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

async function ensureProfile(
  account: Account,
  name: string,
  targetLocal = localId,
  status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE',
) {
  const profile = await prisma.memberProfile.create({
    data: {
      localId: targetLocal,
      userId: account.id,
      name,
      phone: account.phone,
      homeAddress: '가상 테스트 주소',
      status,
    },
  });
  profileIds.push(profile.id);
  await prisma.localMembership.updateMany({
    where: { userId: account.id, localId: targetLocal },
    data: { memberProfileId: profile.id },
  });
  return profile;
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 연도복사 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 연도복사 ${suffix}`,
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
    const memberProfileId = { in: profileIds };
    await prisma.$transaction([
      prisma.memberPositionHistory.deleteMany({ where: { localId: localIdIn, memberProfileId } }),
      prisma.memberPositionHistory.deleteMany({ where: { localId: localIdIn } }),
      prisma.positionYearSlot.deleteMany({ where: { localId: localIdIn } }),
      prisma.positionMaster.deleteMany({ where: { localId: localIdIn } }),
      prisma.auditLog.deleteMany({ where: { actorUserId: userId, localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { userId, localId: localIdIn } }),
      prisma.memberProfile.deleteMany({ where: { id: memberProfileId } }),
      prisma.memberProfile.deleteMany({ where: { localId: localIdIn, userId } }),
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

describe('로컬 직책 연도 복사·이력(P4-04)', () => {
  const fromYear = 2040;
  const toYear = 2041;
  let chairId: string;
  let viceId: string;
  let inactiveMasterId: string;
  let memberProfileId: string;
  let memberBProfileId: string;
  let inactiveProfileId: string;
  let deletedProfileId: string;

  beforeAll(async () => {
    const chair = await call('POST', '', {
      name: '연도복사회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
      sortOrder: 10,
    });
    chairId = chair.json().position.id as string;
    positionIds.push(chairId);

    const vice = await call('POST', '', {
      name: '연도복사부회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 2,
      sortOrder: 20,
    });
    viceId = vice.json().position.id as string;
    positionIds.push(viceId);

    const inactiveMaster = await call('POST', '', {
      name: '비활성마스터직책',
      organization: 'ACTIVE',
      category: 'OFFICER',
    });
    inactiveMasterId = inactiveMaster.json().position.id as string;
    positionIds.push(inactiveMasterId);
    await call('PATCH', `/${inactiveMasterId}`, { isActive: false });

    await call('PUT', `/years/${fromYear}/slots`, {
      slots: [
        { positionId: chairId, capacity: 1, sortOrder: 10 },
        { positionId: viceId, capacity: 2, sortOrder: 20 },
        { positionId: inactiveMasterId, capacity: 1 },
      ],
    });

    const memberProfile = await ensureProfile(member, '복사대상A');
    memberProfileId = memberProfile.id;
    const memberB = await signup(localId, '복사대상B');
    await prisma.localMembership.create({ data: { userId: memberB.id, localId, status: 'ACTIVE' } });
    memberBProfileId = (await ensureProfile(memberB, '복사대상B')).id;

    const inactiveAccount = await signup(localId, '복사비활성');
    await prisma.localMembership.create({ data: { userId: inactiveAccount.id, localId, status: 'ACTIVE' } });
    inactiveProfileId = (await ensureProfile(inactiveAccount, '복사비활성', localId, 'SUSPENDED')).id;

    const deleted = await prisma.memberProfile.create({
      data: {
        localId,
        name: '복사삭제',
        phone: '01077776666',
        status: 'ACTIVE',
        deletedAt: new Date(),
      },
    });
    deletedProfileId = deleted.id;
    profileIds.push(deleted.id);

    await prisma.memberPositionHistory.createMany({
      data: [
        { localId, year: fromYear, positionMasterId: chairId, memberProfileId },
        { localId, year: fromYear, positionMasterId: viceId, memberProfileId },
        { localId, year: fromYear, positionMasterId: viceId, memberProfileId: memberBProfileId },
        { localId, year: fromYear, positionMasterId: chairId, memberProfileId: inactiveProfileId },
        { localId, year: fromYear, positionMasterId: viceId, memberProfileId: deletedProfileId },
      ],
    });
  });

  it('일반 회원·PENDING·타 로컬 관리자는 복사·이력 조회가 거부된다', async () => {
    expectError(await call('POST', `/years/${toYear}/copy-from/${fromYear}`, {}, member), 403, 'LOCAL_FORBIDDEN');
    expectError(
      await call('POST', `/years/${toYear}/copy-from/${fromYear}`, {}, pendingMember),
      403,
      'LOCAL_PENDING',
    );
    expectError(await call('GET', '/history', undefined, member), 403, 'LOCAL_FORBIDDEN');
    expectError(
      await call('POST', `/years/${toYear}/copy-from/${fromYear}`, {}, otherAdmin),
      403,
      'LOCAL_NOT_MEMBER',
    );
  });

  it('동일 연도·범위 밖 연도·strict body·빈 원본은 오류다', async () => {
    expectError(await call('POST', `/years/${fromYear}/copy-from/${fromYear}`), 400, 'POSITION_YEAR_INVALID');
    expectError(await call('POST', '/years/1899/copy-from/1900'), 400, 'POSITION_YEAR_INVALID');
    expectError(
      await call('POST', `/years/${toYear}/copy-from/${fromYear}`, { includeAssignments: false, extra: 1 }),
      400,
      'VALIDATION_ERROR',
    );

    const emptyYear = 2035;
    expectError(await call('POST', `/years/${emptyYear + 1}/copy-from/${emptyYear}`), 409, 'POSITION_COPY_SOURCE_EMPTY');
  });

  it('슬롯만 복사하고 배정은 기본적으로 복사하지 않는다', async () => {
    const targetYear = 2042;
    const res = await call('POST', `/years/${targetYear}/copy-from/${fromYear}`, {});
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      fromYear,
      toYear: targetYear,
      slotsCreated: 2,
      slotsSkipped: 0,
      assignmentsCreated: 0,
    });

    const assignCount = await prisma.memberPositionHistory.count({
      where: { localId, year: targetYear },
    });
    expect(assignCount).toBe(0);
  });

  it('멱등 재호출 시 slotsCreated 는 0 이고 기존 toYear 슬롯 capacity 는 유지된다', async () => {
    const capYear = 2043;
    await call('PUT', `/years/${capYear}/slots`, {
      slots: [{ positionId: viceId, capacity: 9 }],
    });
    const first = await call('POST', `/years/${capYear}/copy-from/${fromYear}`);
    expect(first.json().slotsSkipped).toBeGreaterThanOrEqual(1);
    expect(first.json().slotsCreated).toBeGreaterThanOrEqual(1);

    const slot = await prisma.positionYearSlot.findFirstOrThrow({
      where: { localId, year: capYear, positionMasterId: viceId },
    });
    expect(slot.capacity).toBe(9);

    const second = await call('POST', `/years/${capYear}/copy-from/${fromYear}`);
    expect(second.json()).toMatchObject({ slotsCreated: 0, slotsSkipped: 2 });
  });

  it('toYear 비활성 슬롯 직책은 includeAssignments 복사 시 배정 없이 slotsSkipped 되고 다른 직책은 복사된다', async () => {
    const inactiveSlotYear = 2055;
    const preservedCapacity = 7;
    await call('PUT', `/years/${inactiveSlotYear}/slots`, {
      slots: [{ positionId: chairId, capacity: preservedCapacity, sortOrder: 10, isActive: false }],
    });

    const res = await call('POST', `/years/${inactiveSlotYear}/copy-from/${fromYear}`, { includeAssignments: true });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body).toMatchObject({
      fromYear,
      toYear: inactiveSlotYear,
      slotsSkipped: 1,
      slotsCreated: 1,
      assignmentsCreated: 2,
    });

    const chairSlot = await prisma.positionYearSlot.findFirstOrThrow({
      where: { localId, year: inactiveSlotYear, positionMasterId: chairId },
    });
    expect(chairSlot).toMatchObject({ isActive: false, capacity: preservedCapacity });

    expect(
      await prisma.memberPositionHistory.count({
        where: { localId, year: inactiveSlotYear, positionMasterId: chairId },
      }),
    ).toBe(0);
    expect(
      await prisma.memberPositionHistory.count({
        where: { localId, year: inactiveSlotYear, positionMasterId: viceId },
      }),
    ).toBe(2);
  });

  it('includeAssignments 시 활성 회원만 복사하고 정원·중복·비활성·삭제는 건너뛴다', async () => {
    const assignYear = 2044;
    const res = await call('POST', `/years/${assignYear}/copy-from/${fromYear}`, { includeAssignments: true });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.assignmentsCreated).toBe(3);
    expect(body.skippedMemberInactive).toBeGreaterThanOrEqual(1);
    expect(body.skippedDuplicate).toBe(0);
    expect(body.skippedCapacityFull).toBe(0);

    const rows = await prisma.memberPositionHistory.findMany({
      where: { localId, year: assignYear },
    });
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.positionMasterId === viceId)).toHaveLength(2);

    const dupRes = await call('POST', `/years/${assignYear}/copy-from/${fromYear}`, { includeAssignments: true });
    expect(dupRes.json().assignmentsCreated).toBe(0);
    expect(dupRes.json().skippedDuplicate).toBe(3);
  });

  it('Promise.all 동시 복사에서 슬롯·배정 중복이 없다', async () => {
    const raceFrom = 2050;
    const raceTo = 2051;
    const only = await call('POST', '', {
      name: `동시복사${randomUUID().slice(0, 6)}`,
      organization: 'ACTIVE',
      category: 'OFFICER',
    });
    const onlyId = only.json().position.id as string;
    positionIds.push(onlyId);
    await call('PUT', `/years/${raceFrom}/slots`, { slots: [{ positionId: onlyId, capacity: 1 }] });

    const results = await Promise.all([
      call('POST', `/years/${raceTo}/copy-from/${raceFrom}`),
      call('POST', `/years/${raceTo}/copy-from/${raceFrom}`),
      call('POST', `/years/${raceTo}/copy-from/${raceFrom}`),
    ]);
    for (const r of results) expect(r.statusCode).toBe(201);
    const createdSum = results.reduce((n, r) => n + (r.json().slotsCreated as number), 0);
    expect(createdSum).toBe(1);

    const slotCount = await prisma.positionYearSlot.count({
      where: { localId, year: raceTo, positionMasterId: onlyId },
    });
    expect(slotCount).toBe(1);
  });

  it('복사와 수동 배정이 동시에 실행돼도 정원을 넘지 않는다', async () => {
    const capFrom = 2052;
    const capTo = 2053;
    const pos = await call('POST', '', {
      name: `정원경합${randomUUID().slice(0, 6)}`,
      organization: 'ACTIVE',
      category: 'OFFICER',
    });
    const posId = pos.json().position.id as string;
    positionIds.push(posId);
    await call('PUT', `/years/${capFrom}/slots`, { slots: [{ positionId: posId, capacity: 1 }] });

    const racers: string[] = [];
    for (const label of ['정원1', '정원2']) {
      const acc = await signup(localId, label);
      await prisma.localMembership.create({ data: { userId: acc.id, localId, status: 'ACTIVE' } });
      racers.push((await ensureProfile(acc, label)).id);
      await prisma.memberPositionHistory.create({
        data: { localId, year: capFrom, positionMasterId: posId, memberProfileId: racers[racers.length - 1]! },
      });
    }

    const copyPromise = call('POST', `/years/${capTo}/copy-from/${capFrom}`, { includeAssignments: true });
    const assignPromise = call('POST', `/years/${capTo}/assignments`, {
      positionId: posId,
      memberProfileId: racers[1]!,
    });
    await Promise.all([copyPromise, assignPromise]);

    const count = await prisma.memberPositionHistory.count({
      where: { localId, year: capTo, positionMasterId: posId },
    });
    expect(count).toBeLessThanOrEqual(1);
  });

  it('이력 조회: 필터·페이지네이션·copy source·타 로컬 비노출', async () => {
    const historyYear = 2044;
    const all = await call('GET', '/history');
    expect(all.statusCode).toBe(200);
    const items = all.json().items as Array<{ action: string; source: string | null; memberProfileId: string | null }>;
    expect(items.some((i) => i.action === 'LOCAL_POSITION_YEAR_COPIED')).toBe(true);
    expect(items.some((i) => i.source === 'copy')).toBe(true);

    const byYear = await call('GET', `/history?year=${historyYear}`);
    expect(byYear.json().items.every((i: { year: number | null; fromYear: number | null; toYear: number | null }) =>
      i.year === historyYear || i.fromYear === historyYear || i.toYear === historyYear,
    )).toBe(true);

    const byMember = await call('GET', `/history?memberProfileId=${memberProfileId}`);
    expect(byMember.json().items.length).toBeGreaterThan(0);
    expect(
      byMember.json().items.every(
        (i: { memberProfileId: string | null }) =>
          i.memberProfileId === memberProfileId,
      ),
    ).toBe(true);

    const byPosition = await call('GET', `/history?positionId=${chairId}`);
    expect(byPosition.json().items.every((i: { positionId: string | null }) => i.positionId === chairId)).toBe(true);

    const page1 = await call('GET', '/history?limit=2');
    expect(page1.json().items).toHaveLength(2);
    const cursor = page1.json().nextCursor as string | null;
    expect(cursor).toBeTruthy();
    const page2 = await call('GET', `/history?limit=2&cursor=${cursor}`);
    expect(page2.json().items).toHaveLength(2);
    const ids = [...page1.json().items, ...page2.json().items].map((i: { id: string }) => i.id);
    expect(new Set(ids).size).toBe(4);

    await prisma.auditLog.create({
      data: {
        action: 'LOCAL_POSITION_ASSIGNED',
        localId: otherLocalId,
        actorUserId: otherAdmin.id,
        metaJson: JSON.stringify({
          assignmentId: 'other',
          positionId: 'other-pos',
          memberProfileId: 'other-member',
          year: 2099,
        }),
      },
    });
    try {
      const leaked = await call('GET', '/history');
      const serialized = JSON.stringify(leaked.json());
      expect(serialized).not.toContain('other-member');
      expect(serialized).not.toContain('other-pos');
    } finally {
      await prisma.auditLog.deleteMany({ where: { localId: otherLocalId, actorUserId: otherAdmin.id } });
    }
  });

  it('응답·감사 메타에 이름·전화번호 문자열이 없다', async () => {
    const res = await call('GET', '/history');
    const serialized = JSON.stringify(res.json());
    for (const key of PRIVATE_KEYS) {
      expect(serialized).not.toContain(`"${key}"`);
    }
    expect(serialized).not.toContain('복사대상');
    expect(serialized).not.toContain('연도복사');

    const logs = await prisma.auditLog.findMany({
      where: {
        localId,
        action: { in: ['LOCAL_POSITION_YEAR_COPIED', 'LOCAL_POSITION_ASSIGNED'] },
        actorUserId: admin.id,
      },
    });
    expect(logs.length).toBeGreaterThan(0);
    for (const log of logs) {
      expect(JSON.stringify(log)).not.toContain('복사대상');
      if (log.metaJson) {
        const meta = JSON.parse(log.metaJson) as Record<string, unknown>;
        expect(meta).not.toHaveProperty('name');
        expect(meta).not.toHaveProperty('phone');
      }
    }
  });

  it('배정 교체(회원 A→B) 이력은 memberProfileId=A 필터로 조회되고 previousMemberProfileId 는 A 이다', async () => {
    const swapYear = 2066;
    await call('PUT', `/years/${swapYear}/slots`, {
      slots: [{ positionId: viceId, capacity: 3, sortOrder: 20 }],
    });
    const assigned = await call('POST', `/years/${swapYear}/assignments`, {
      positionId: viceId,
      memberProfileId,
      note: 'A회원 가상 배정',
    });
    expect(assigned.statusCode).toBe(201);
    const assignmentId = assigned.json().assignment.assignmentId as string;

    const replaced = await call('PATCH', `/years/${swapYear}/assignments/${assignmentId}`, {
      memberProfileId: memberBProfileId,
    });
    expect(replaced.statusCode).toBe(200);

    const history = await call('GET', `/history?memberProfileId=${memberProfileId}`);
    expect(history.statusCode).toBe(200);
    const updated = (history.json().items as Array<{
      action: string;
      assignmentId: string | null;
      previousMemberProfileId: string | null;
    }>).find(
      (item) =>
        item.action === 'LOCAL_POSITION_ASSIGNMENT_UPDATED' && item.assignmentId === assignmentId,
    );
    expect(updated).toBeDefined();
    expect(updated!.previousMemberProfileId).toBe(memberProfileId);
  });

  it('메타 필터 스캔 상한: 비매칭 감사 로그 100건 이상 뒤 매칭 1건은 cursor·scanLimited 로 이어서 조회된다', async () => {
    const SCAN_NOISE_COUNT = 110;
    const decoyPositionId = randomUUID();
    const noiseMarker = `${fixture}-history-scan-noise`;
    const matchMarker = `${fixture}-history-scan-match`;
    const scanYear = 2092;
    const anchorMs = Date.now() + 86_400_000;
    const matchingCreatedAt = new Date(anchorMs - 60_000);
    let matchingLogId: string | undefined;

    try {
      const matching = await prisma.auditLog.create({
        data: {
          action: 'LOCAL_POSITION_ASSIGNED',
          localId,
          actorUserId: admin.id,
          createdAt: matchingCreatedAt,
          metaJson: JSON.stringify({
            assignmentId: randomUUID(),
            positionId: chairId,
            memberProfileId,
            year: scanYear,
            _testMarker: matchMarker,
          }),
        },
      });
      matchingLogId = matching.id;

      await prisma.auditLog.createMany({
        data: Array.from({ length: SCAN_NOISE_COUNT }, (_, index) => ({
          action: 'LOCAL_POSITION_ASSIGNED',
          localId,
          actorUserId: admin.id,
          createdAt: new Date(anchorMs + index * 1000),
          metaJson: JSON.stringify({
            assignmentId: randomUUID(),
            positionId: decoyPositionId,
            memberProfileId: randomUUID(),
            year: scanYear + 1,
            _testMarker: noiseMarker,
          }),
        })),
      });

      let cursor: string | undefined;
      let found: { id: string; positionId: string | null } | undefined;
      const maxPages = 15;

      for (let page = 0; page < maxPages; page += 1) {
        const path =
          cursor === undefined
            ? `/history?positionId=${chairId}&limit=1`
            : `/history?positionId=${chairId}&limit=1&cursor=${cursor}`;
        const res = await call('GET', path);
        expect(res.statusCode).toBe(200);
        const body = res.json() as {
          items: Array<{ id: string; positionId: string | null }>;
          nextCursor: string | null;
          scanLimited?: boolean;
        };

        if (page === 0) {
          expect(body.items).toHaveLength(0);
          expect(body.scanLimited).toBe(true);
          expect(body.nextCursor).toBeTruthy();
        }

        const hit = body.items.find((item) => item.id === matchingLogId);
        if (hit) {
          found = hit;
          break;
        }

        expect(body.nextCursor).toBeTruthy();
        cursor = body.nextCursor!;
        if (body.scanLimited !== true && body.items.length === 0) {
          break;
        }
      }

      expect(found).toBeDefined();
      expect(found!.positionId).toBe(chairId);
    } finally {
      await prisma.auditLog.deleteMany({
        where: { localId, metaJson: { contains: noiseMarker } },
      });
      if (matchingLogId) {
        await prisma.auditLog.deleteMany({ where: { id: matchingLogId } });
      }
    }
  });
});