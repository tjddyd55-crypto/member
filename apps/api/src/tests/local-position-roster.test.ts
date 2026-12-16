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

async function signup(target = localId, memberName = '가상 명부 회원') {
  const phone = `010005${randomInt(10000, 100000)}`;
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

function historyUrl(memberProfileId: string, target = localId) {
  return `/api/local/${target}/members/${memberProfileId}/position-history`;
}

function rosterUrl(query: string, target = localId) {
  return `/api/local/${target}/position-roster?${query}`;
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
  target = localId,
) {
  return app.inject({
    method,
    url: `/api/local/${target}/positions${path}`,
    payload,
    headers: actor.headers,
  });
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 명부 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 명부 ${suffix}`,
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
  await ensureProfile(admin, '명부관리자');
  await ensureProfile(member, '명부조회회원');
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

describe('로컬 직책 이력·연도별 명부(P4-06)', () => {
  let chairId: string;
  let secretaryId: string;
  let officerId: string;
  let obChairId: string;
  let subjectProfileId: string;
  let inactiveProfileId: string;
  let deletedProfileId: string;
  let foreignProfileId: string;

  beforeAll(async () => {
    const chair = await callPos('POST', '', {
      name: '회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
      sortOrder: 10,
    });
    chairId = chair.json().position.id as string;
    positionIds.push(chairId);

    const secretary = await callPos('POST', '', {
      name: '사무국장',
      organization: 'ACTIVE',
      category: 'SECRETARIAT',
      defaultCapacity: 1,
      sortOrder: 20,
    });
    secretaryId = secretary.json().position.id as string;
    positionIds.push(secretaryId);

    const officer = await callPos('POST', '', {
      name: '체육부장',
      organization: 'ACTIVE',
      category: 'OFFICER',
      defaultCapacity: 2,
      sortOrder: 100,
    });
    officerId = officer.json().position.id as string;
    positionIds.push(officerId);

    const obChair = await callPos('POST', '', {
      name: '회장',
      organization: 'OB',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
      sortOrder: 10,
    });
    obChairId = obChair.json().position.id as string;
    positionIds.push(obChairId);

    const subject = await signup(localId, '이력대상');
    await prisma.localMembership.create({ data: { userId: subject.id, localId, status: 'ACTIVE' } });
    subjectProfileId = (await ensureProfile(subject, '이력대상')).id;

    const inactive = await signup(localId, '비활성임원');
    await prisma.localMembership.create({ data: { userId: inactive.id, localId, status: 'ACTIVE' } });
    inactiveProfileId = (await ensureProfile(inactive, '비활성임원', localId, 'SUSPENDED')).id;

    deletedProfileId = (
      await prisma.memberProfile.create({
        data: { localId, name: '삭제회원', status: 'ACTIVE', deletedAt: new Date() },
      })
    ).id;
    profileIds.push(deletedProfileId);

    const foreign = await signup(otherLocalId, '타로컬회원');
    await prisma.localMembership.create({ data: { userId: foreign.id, localId: otherLocalId, status: 'ACTIVE' } });
    foreignProfileId = (
      await prisma.memberProfile.create({
        data: {
          localId: otherLocalId,
          userId: foreign.id,
          name: '타로컬회원',
          phone: foreign.phone,
          status: 'ACTIVE',
        },
      })
    ).id;
    profileIds.push(foreignProfileId);

  });

  it('권한 — 비회원·PENDING·타 로컬 403, 타 로컬 프로필 404', async () => {
    expectError(
      await app.inject({ url: rosterUrl('organization=ACTIVE'), headers: pendingMember.headers }),
      403,
      'LOCAL_PENDING',
    );
    expectError(
      await app.inject({ url: rosterUrl('organization=ACTIVE', otherLocalId), headers: member.headers }),
      403,
      'LOCAL_NOT_MEMBER',
    );
    expectError(await app.inject({ url: historyUrl(foreignProfileId), headers: member.headers }), 404, 'LOCAL_PROFILE_NOT_FOUND');
  });

  it('쿼리 검증 400', async () => {
    expectError(await app.inject({ url: rosterUrl('organization=ACTIVE&year=abc'), headers: member.headers }), 400, 'VALIDATION_ERROR');
    expectError(await app.inject({ url: rosterUrl('organization=UNKNOWN'), headers: member.headers }), 400, 'VALIDATION_ERROR');
    expectError(await app.inject({ url: rosterUrl('year=2020'), headers: member.headers }), 400, 'VALIDATION_ERROR');
  });

  it('빈 상태 — 이력·명부', async () => {
    const fresh = await signup(localId, '빈이력회원');
    await prisma.localMembership.create({ data: { userId: fresh.id, localId, status: 'ACTIVE' } });
    const emptyProfile = (await ensureProfile(fresh, '빈이력회원')).id;

    const hist = await app.inject({ url: historyUrl(emptyProfile), headers: member.headers });
    expect(hist.statusCode).toBe(200);
    expect(hist.json()).toEqual({ items: [] });

    const roster = await app.inject({ url: rosterUrl('organization=ACTIVE'), headers: member.headers });
    expect(roster.statusCode).toBe(200);
    const body = roster.json();
    if (body.availableYears.length === 0) {
      expect(body).toMatchObject({ organization: 'ACTIVE', year: null, groups: [] });
    }
  });

  it('직책 이력 — 정렬·year null 제외·비활성 직책·termNumber', async () => {
    const yOld = 2018;
    const yNew = 2025;
    await prisma.memberPositionHistory.createMany({
      data: [
        { localId, year: yOld, positionMasterId: officerId, memberProfileId: subjectProfileId },
        { localId, year: yNew, positionMasterId: chairId, memberProfileId: subjectProfileId, termNumber: 5 },
        { localId, year: yNew, positionMasterId: secretaryId, memberProfileId: subjectProfileId },
        { localId, year: null, positionMasterId: chairId, memberProfileId: subjectProfileId },
        { localId, year: yNew, positionMasterId: obChairId, memberProfileId: subjectProfileId, termNumber: 1 },
      ],
    });

    await callPos('PATCH', `/${chairId}`, { isActive: false });
    const res = await app.inject({ url: historyUrl(subjectProfileId), headers: member.headers });
    await callPos('PATCH', `/${chairId}`, { isActive: true });
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { year: number; organization: string; positionName: string; termNumber: number | null }[];
    expect(items.map((i) => i.year)).toEqual([yNew, yNew, yNew, yOld]);
    expect(items[0]).toMatchObject({ organization: 'ACTIVE', positionName: '회장', termNumber: 5 });
    expect(items.find((i) => i.organization === 'OB')).toMatchObject({ termNumber: 1 });
    const serialized = JSON.stringify(res.json());
    for (const key of PRIVATE_KEYS) {
      expect(serialized).not.toContain(`"${key}"`);
    }
  });

  it('명부 — organization·연도 기본값·availableYears·그룹 순서·공석 제외·비활성 회원 제외', async () => {
    const yearA = 2024;
    const yearB = 2026;
    await prisma.memberPositionHistory.createMany({
      data: [
        { localId, year: yearA, positionMasterId: chairId, memberProfileId: subjectProfileId, termNumber: 4 },
        { localId, year: yearB, positionMasterId: secretaryId, memberProfileId: subjectProfileId },
        { localId, year: yearB, positionMasterId: officerId, memberProfileId: subjectProfileId },
        { localId, year: yearB, positionMasterId: officerId, memberProfileId: inactiveProfileId },
        { localId, year: yearB, positionMasterId: secretaryId, memberProfileId: deletedProfileId },
      ],
    });

    const latest = await app.inject({ url: rosterUrl('organization=ACTIVE'), headers: member.headers });
    expect(latest.statusCode).toBe(200);
    const latestBody = latest.json();
    expect(latestBody.year).toBe(yearB);
    expect(latestBody.availableYears[0]).toBe(yearB);
    expect(latestBody.availableYears).toContain(yearA);
    expect(latestBody.groups.map((g: { category: string }) => g.category)).toEqual(['SECRETARIAT', 'OFFICER']);
    const secGroup = latestBody.groups.find((g: { category: string }) => g.category === 'SECRETARIAT');
    expect(secGroup.positions[0].members).toHaveLength(1);
    expect(secGroup.positions[0].members[0].name).toBe('이력대상');
    const officerGroup = latestBody.groups.find((g: { category: string }) => g.category === 'OFFICER');
    expect(officerGroup.positions[0].members).toHaveLength(1);
    expect(officerGroup.positions[0].members[0].name).toBe('이력대상');

    const yearPick = await app.inject({
      url: rosterUrl(`organization=ACTIVE&year=${yearA}`),
      headers: member.headers,
    });
    const pickBody = yearPick.json();
    expect(pickBody.year).toBe(yearA);
    expect(pickBody.groups[0].positions[0]).toMatchObject({
      name: '회장',
      termNumber: 4,
      members: [{ memberProfileId: subjectProfileId, name: '이력대상' }],
    });

    const obOnly = await app.inject({ url: rosterUrl(`organization=OB&year=${yearB}`), headers: member.headers });
    const obBody = obOnly.json();
    expect(obBody.organization).toBe('OB');
    expect(obBody.groups.some((g: { category: string }) => g.category === 'OFFICER')).toBe(false);

    const emptyYear = await app.inject({
      url: rosterUrl('organization=ACTIVE&year=1999'),
      headers: member.headers,
    });
    expect(emptyYear.json().groups).toEqual([]);
  });

  it('비활성·삭제 프로필 이력 조회 404', async () => {
    expectError(await app.inject({ url: historyUrl(inactiveProfileId), headers: member.headers }), 404, 'LOCAL_PROFILE_NOT_FOUND');
    expectError(await app.inject({ url: historyUrl(deletedProfileId), headers: member.headers }), 404, 'LOCAL_PROFILE_NOT_FOUND');
  });
});