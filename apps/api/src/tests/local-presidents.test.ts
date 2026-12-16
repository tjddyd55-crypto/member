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
let member: Account;
let pendingMember: Account;
let admin: Account;
type Account = Awaited<ReturnType<typeof signup>>;

const PRIVATE_KEYS = ['phone', 'email', 'birthDate', 'homeAddress', 'hanjaName', 'englishName', 'photoUrl'] as const;

async function signup(target = localId, memberName = '가상 역대회장 회원') {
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

function presidentsUrl(kind: string, target = localId) {
  return `/api/local/${target}/presidents?kind=${kind}`;
}

function posUrl(path: string, target = localId) {
  return `/api/local/${target}/positions${path}`;
}

function expectError(response: Awaited<ReturnType<typeof app.inject>>, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json().error.code).toBe(code);
}

async function ensureProfile(account: Account, name: string, targetLocal = localId, status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE') {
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

async function callPos(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  payload?: object,
  actor: Account = admin,
) {
  return app.inject({ method, url: posUrl(path), payload, headers: actor.headers });
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 역대회장 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 역대회장 ${suffix}`,
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    });
    localIds.push(local.id);
  }
  [localId, otherLocalId] = localIds;
  admin = await signup();
  member = await signup();
  pendingMember = await signup();
  await prisma.localMembership.createMany({
    data: [
      { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
      { userId: member.id, localId, status: 'ACTIVE' },
      { userId: pendingMember.id, localId, status: 'PENDING' },
    ],
  });
  await ensureProfile(admin, '역대회장관리자');
  await ensureProfile(member, '역대회장조회회원');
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

describe('로컬 역대회장 조회(P4-05)', () => {
  let activeChairId: string;
  let obChairId: string;
  let auditorId: string;
  let presidentProfileId: string;
  let presidentBProfileId: string;
  let inactiveProfileId: string;
  let deletedProfileId: string;
  beforeAll(async () => {
    const chair = await callPos('POST', '', {
      name: '회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
      sortOrder: 10,
    });
    activeChairId = chair.json().position.id as string;
    positionIds.push(activeChairId);

    const obChair = await callPos('POST', '', {
      name: '회장',
      organization: 'OB',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
      sortOrder: 10,
    });
    obChairId = obChair.json().position.id as string;
    positionIds.push(obChairId);

    const auditor = await callPos('POST', '', {
      name: '감사 1',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
      sortOrder: 60,
    });
    auditorId = auditor.json().position.id as string;
    positionIds.push(auditorId);

    const presA = await signup(localId, '현역회장A');
    await prisma.localMembership.create({ data: { userId: presA.id, localId, status: 'ACTIVE' } });
    presidentProfileId = (await ensureProfile(presA, '현역회장A')).id;

    const presB = await signup(localId, '현역회장B');
    await prisma.localMembership.create({ data: { userId: presB.id, localId, status: 'ACTIVE' } });
    presidentBProfileId = (await ensureProfile(presB, '현역회장B')).id;

    const inactive = await signup(localId, '비활성감사');
    await prisma.localMembership.create({ data: { userId: inactive.id, localId, status: 'ACTIVE' } });
    inactiveProfileId = (await ensureProfile(inactive, '비활성감사', localId, 'SUSPENDED')).id;

    deletedProfileId = (
      await prisma.memberProfile.create({
        data: {
          localId,
          name: '삭제회장',
          status: 'ACTIVE',
          deletedAt: new Date(),
        },
      })
    ).id;
    profileIds.push(deletedProfileId);
  });

  it('권한·쿼리 검증', async () => {
    expectError(
      await app.inject({ url: presidentsUrl('active'), headers: pendingMember.headers }),
      403,
      'LOCAL_PENDING',
    );
    expectError(
      await app.inject({ url: presidentsUrl('active', otherLocalId), headers: member.headers }),
      403,
      'LOCAL_NOT_MEMBER',
    );
    expectError(
      await app.inject({ url: `/api/local/${localId}/presidents`, headers: member.headers }),
      400,
      'VALIDATION_ERROR',
    );
    expectError(
      await app.inject({
        url: `/api/local/${localId}/presidents?kind=unknown`,
        headers: member.headers,
      }),
      400,
      'VALIDATION_ERROR',
    );
  });

  it('데이터 없으면 빈 목록', async () => {
    const freshLocal = await prisma.local.create({
      data: {
        districtId: districtId!,
        code: `${fixture}-empty`,
        slug: `${fixture}-empty`,
        name: '가상 빈 로컬',
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    });
    localIds.push(freshLocal.id);
    const emptyMember = await signup(freshLocal.id);
    await prisma.localMembership.create({
      data: { userId: emptyMember.id, localId: freshLocal.id, status: 'ACTIVE' },
    });
    await ensureProfile(emptyMember, '빈로컬회원', freshLocal.id);

    const res = await app.inject({
      url: `/api/local/${freshLocal.id}/presidents?kind=active`,
      headers: emptyMember.headers,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ kind: 'active', items: [] });
  });

  it('단년 회장·대수 없음(termStart null)·개인정보 키 없음', async () => {
    const year = 2040;
    await prisma.memberPositionHistory.create({
      data: {
        localId,
        year,
        positionMasterId: activeChairId,
        memberProfileId: presidentProfileId,
      },
    });

    const res = await app.inject({ url: presidentsUrl('active'), headers: member.headers });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    const row = body.items.find((i: { yearStart: number }) => i.yearStart === year);
    expect(row).toMatchObject({
      termStart: null,
      name: '현역회장A',
      yearStart: year,
      memberProfileId: presidentProfileId,
    });
    expect(row).not.toHaveProperty('yearEnd');
    const serialized = JSON.stringify(body);
    for (const key of PRIVATE_KEYS) {
      expect(serialized).not.toContain(`"${key}"`);
    }
  });

  it('연임 병합·termStart/termEnd·officers', async () => {
    const y1 = 2041;
    const y2 = 2042;
    await prisma.memberPositionHistory.createMany({
      data: [
        {
          localId,
          year: y1,
          positionMasterId: activeChairId,
          memberProfileId: presidentBProfileId,
          termNumber: 7,
        },
        {
          localId,
          year: y2,
          positionMasterId: activeChairId,
          memberProfileId: presidentBProfileId,
          termNumber: 8,
        },
        {
          localId,
          year: y1,
          positionMasterId: auditorId,
          memberProfileId: presidentProfileId,
        },
        {
          localId,
          year: y1,
          positionMasterId: auditorId,
          memberProfileId: inactiveProfileId,
        },
      ],
    });

    const res = await app.inject({ url: presidentsUrl('active'), headers: member.headers });
    const merged = res.json().items.find(
      (i: { memberProfileId: string; yearStart: number }) =>
        i.memberProfileId === presidentBProfileId && i.yearStart === y1,
    );
    expect(merged).toMatchObject({
      termStart: 7,
      termEnd: 8,
      yearStart: y1,
      yearEnd: y2,
      name: '현역회장B',
    });
    expect(merged.officers).toEqual(
      expect.arrayContaining([{ roleLabel: '감사 1', names: ['현역회장A'] }]),
    );
    const auditorBlock = merged.officers.find((o: { roleLabel: string }) => o.roleLabel === '감사 1');
    expect(auditorBlock.names).not.toContain('비활성감사');
  });

  it('비연속 재임은 별도 항목', async () => {
    const yA = 2050;
    const yB = 2052;
    await prisma.memberPositionHistory.createMany({
      data: [
        {
          localId,
          year: yA,
          positionMasterId: activeChairId,
          memberProfileId: presidentProfileId,
          termNumber: 20,
        },
        {
          localId,
          year: yB,
          positionMasterId: activeChairId,
          memberProfileId: presidentProfileId,
          termNumber: 22,
        },
      ],
    });

    const items = (await app.inject({ url: presidentsUrl('active'), headers: member.headers })).json().items.filter(
      (i: { memberProfileId: string }) => i.memberProfileId === presidentProfileId,
    );
    const gaps = items.filter((i: { yearStart: number }) => i.yearStart === yA || i.yearStart === yB);
    expect(gaps).toHaveLength(2);
  });

  it('삭제 회원 회장 배정은 목록에서 제외', async () => {
    await prisma.memberPositionHistory.create({
      data: {
        localId,
        year: 2060,
        positionMasterId: activeChairId,
        memberProfileId: deletedProfileId,
        termNumber: 99,
      },
    });
    const items = (await app.inject({ url: presidentsUrl('active'), headers: member.headers })).json().items;
    expect(items.some((i: { memberProfileId: string }) => i.memberProfileId === deletedProfileId)).toBe(false);
  });

  it('현역·특우 분리', async () => {
    const obPresident = await signup(localId, '특우회장');
    await prisma.localMembership.create({ data: { userId: obPresident.id, localId, status: 'ACTIVE' } });
    const obProfileId = (await ensureProfile(obPresident, '특우회장')).id;
    await prisma.memberPositionHistory.create({
      data: {
        localId,
        year: 2070,
        positionMasterId: obChairId,
        memberProfileId: obProfileId,
        termNumber: 1,
      },
    });

    const activeItems = (await app.inject({ url: presidentsUrl('active'), headers: member.headers })).json().items;
    const obItems = (await app.inject({ url: presidentsUrl('ob'), headers: member.headers })).json().items;
    expect(obItems.some((i: { memberProfileId: string }) => i.memberProfileId === obProfileId)).toBe(true);
    expect(activeItems.some((i: { memberProfileId: string }) => i.memberProfileId === obProfileId)).toBe(false);
  });

  it('개명된 회장 마스터(기본 모양) 인식', async () => {
    const year = 2080;
    const originalName = '회장';
    await callPos('PATCH', `/${activeChairId}`, { name: '대표회장(개명)' });
    try {
      await prisma.memberPositionHistory.create({
        data: {
          localId,
          year,
          positionMasterId: activeChairId,
          memberProfileId: presidentBProfileId,
          termNumber: 3,
        },
      });
      const item = (await app.inject({ url: presidentsUrl('active'), headers: member.headers })).json().items.find(
        (i: { yearStart: number }) => i.yearStart === year,
      );
      expect(item).toMatchObject({ termStart: 3, name: '현역회장B', yearStart: year });
    } finally {
      await callPos('PATCH', `/${activeChairId}`, { name: originalName });
    }
  });

  it('비회장 직책 termNumber 저장 거부·회장 저장·PATCH null 해제', async () => {
    const year = 2090;
    await callPos('PUT', `/years/${year}/slots`, {
      slots: [{ positionId: activeChairId, capacity: 1 }, { positionId: auditorId, capacity: 2 }],
    });

    const bad = await callPos('POST', `/years/${year}/assignments`, {
      positionId: auditorId,
      memberProfileId: presidentProfileId,
      termNumber: 1,
    });
    expectError(bad, 400, 'POSITION_TERM_NUMBER_NOT_ALLOWED');

    const good = await callPos('POST', `/years/${year}/assignments`, {
      positionId: activeChairId,
      memberProfileId: presidentProfileId,
      termNumber: 15,
    });
    expect(good.statusCode).toBe(201);
    expect(good.json().assignment.termNumber).toBe(15);

    const assignmentId = good.json().assignment.assignmentId as string;
    const cleared = await callPos('PATCH', `/years/${year}/assignments/${assignmentId}`, { termNumber: null });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().assignment.termNumber).toBeNull();

    const list = await callPos('GET', `/years/${year}/assignments`);
    const chairSlot = list.json().items.find((i: { slot: { positionId: string } }) => i.slot.positionId === activeChairId);
    expect(chairSlot.assignees[0].termNumber).toBeNull();
  });
});