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

async function signup(target = localId, memberName = '가상 직책배정 회원') {
  const phone = `010003${randomInt(10000, 100000)}`;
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
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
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
  extra?: { phone?: string; homeAddress?: string },
) {
  const profile = await prisma.memberProfile.create({
    data: {
      localId: targetLocal,
      userId: account.id,
      name,
      phone: extra?.phone ?? account.phone,
      homeAddress: extra?.homeAddress ?? '가상 테스트 주소',
      status: 'ACTIVE',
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
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 직책배정 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 직책배정 ${suffix}`,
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

describe('로컬 직책 배정(P4-03)', () => {
  let year: number;
  let chairId: string;
  let viceId: string;
  let prevChairId: string;
  let adminProfileId: string;
  let memberProfileId: string;
  let memberBProfileId: string;

  beforeAll(async () => {
    year = 2028;
    const chair = await call('POST', '', {
      name: '회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
      sortOrder: 10,
    });
    chairId = chair.json().position.id as string;
    positionIds.push(chairId);

    const vice = await call('POST', '', {
      name: '부회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 2,
    });
    viceId = vice.json().position.id as string;
    positionIds.push(viceId);

    const prev = await call('POST', '', {
      name: '직전회장',
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 1,
    });
    prevChairId = prev.json().position.id as string;
    positionIds.push(prevChairId);

    await call('PUT', `/years/${year}/slots`, {
      slots: [
        { positionId: chairId, capacity: 1 },
        { positionId: viceId, capacity: 2 },
        { positionId: prevChairId, capacity: 1 },
      ],
    });

    const adminProfile = await ensureProfile(admin, '배정관리자');
    const memberProfile = await ensureProfile(member, '배정대상A', localId, { phone: '01099998888' });
    const memberB = await signup(localId, '배정대상B');
    await prisma.localMembership.create({
      data: { userId: memberB.id, localId, status: 'ACTIVE' },
    });
    const memberBProfile = await ensureProfile(memberB, '배정대상B');
    adminProfileId = adminProfile.id;
    memberProfileId = memberProfile.id;
    memberBProfileId = memberBProfile.id;
  });

  it('일반 회원은 조회만 가능하고 쓰기·제안은 관리자만 허용한다', async () => {
    const list = await call('GET', `/years/${year}/assignments`, undefined, member);
    expect(list.statusCode).toBe(200);
    expectError(
      await call('POST', `/years/${year}/assignments`, { positionId: chairId, memberProfileId }, member),
      403,
      'LOCAL_FORBIDDEN',
    );
    expectError(
      await call('GET', `/years/${year}/previous-president-suggestion`, undefined, member),
      403,
      'LOCAL_FORBIDDEN',
    );
    expectError(
      await call('POST', `/years/${year}/assignments`, { positionId: chairId, memberProfileId }, pendingMember),
      403,
      'LOCAL_PENDING',
    );
    expectError(await call('GET', `/years/${year}/assignments`, undefined, null), 401, 'UNAUTHORIZED');
  });

  it('다른 로컬 관리자는 접근할 수 없다', async () => {
    expectError(await call('GET', `/years/${year}/assignments`, undefined, otherAdmin), 403, 'LOCAL_NOT_MEMBER');
    expectError(
      await call('POST', `/years/${year}/assignments`, { positionId: chairId, memberProfileId }, otherAdmin),
      403,
      'LOCAL_NOT_MEMBER',
    );
  });

  it('배정 성공·조회 vacant·개인정보 키 미포함', async () => {
    const created = await call('POST', `/years/${year}/assignments`, {
      positionId: chairId,
      memberProfileId,
      note: '가상 회장 배정',
    });
    expect(created.statusCode).toBe(201);
    const { assignment } = created.json();
    expect(assignment).toMatchObject({
      positionId: chairId,
      memberProfileId,
      name: '배정대상A',
      year,
      note: '가상 회장 배정',
    });

    const list = await call('GET', `/years/${year}/assignments`);
    expect(list.statusCode).toBe(200);
    const chairRow = list.json().items.find((i: { slot: { positionId: string } }) => i.slot.positionId === chairId);
    expect(chairRow.vacant).toBe(0);
    expect(chairRow.assignees).toHaveLength(1);
    expect(chairRow.assignees[0].name).toBe('배정대상A');
    expect(chairRow.assignees[0]).not.toHaveProperty('phone');

    const serialized = JSON.stringify(list.json());
    for (const key of PRIVATE_KEYS) {
      expect(serialized).not.toContain(`"${key}"`);
    }
  });

  it('슬롯 없음·정원 초과·중복·복수 직책·타 로컬 회원 404', async () => {
    const noSlotYear = 2029;
    const orphan = await call('POST', '', {
      name: '슬롯없음직책',
      organization: 'ACTIVE',
      category: 'OFFICER',
    });
    const orphanId = orphan.json().position.id as string;
    positionIds.push(orphanId);
    expectError(
      await call('POST', `/years/${noSlotYear}/assignments`, { positionId: orphanId, memberProfileId: memberBProfileId }),
      409,
      'POSITION_SLOT_MISSING',
    );

    expectError(
      await call('POST', `/years/${year}/assignments`, { positionId: chairId, memberProfileId: memberBProfileId }),
      409,
      'POSITION_CAPACITY_FULL',
    );

    expectError(
      await call('POST', `/years/${year}/assignments`, { positionId: chairId, memberProfileId }),
      409,
      'POSITION_ASSIGNMENT_DUPLICATE',
    );

    const multi = await call('POST', `/years/${year}/assignments`, {
      positionId: viceId,
      memberProfileId,
    });
    expect(multi.statusCode).toBe(201);
    const multi2 = await call('POST', `/years/${year}/assignments`, {
      positionId: viceId,
      memberProfileId: memberBProfileId,
    });
    expect(multi2.statusCode).toBe(201);

    const foreignProfile = await prisma.memberProfile.create({
      data: { localId: otherLocalId, name: '타지역 회원', status: 'ACTIVE' },
    });
    profileIds.push(foreignProfile.id);
    try {
      expectError(
        await call('POST', `/years/${year}/assignments`, { positionId: viceId, memberProfileId: foreignProfile.id }),
        404,
        'MEMBER_PROFILE_NOT_FOUND',
      );
    } finally {
      await prisma.memberProfile.delete({ where: { id: foreignProfile.id } });
    }
  });

  it('변경·삭제·잘못된 연도·strict body', async () => {
    const viceAssign = await prisma.memberPositionHistory.findFirstOrThrow({
      where: { localId, year, positionMasterId: viceId, memberProfileId },
    });
    const patched = await call('PATCH', `/years/${year}/assignments/${viceAssign.id}`, {
      memberProfileId: adminProfileId,
      note: '교체',
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().assignment.memberProfileId).toBe(adminProfileId);

    expectError(
      await call('PATCH', `/years/${year}/assignments/${viceAssign.id}`, { memberProfileId: memberBProfileId }),
      409,
      'POSITION_ASSIGNMENT_DUPLICATE',
    );

    const removed = await call('DELETE', `/years/${year}/assignments/${viceAssign.id}`);
    expect(removed.statusCode).toBe(200);

    const after = await call('GET', `/years/${year}/assignments`);
    const viceRow = after.json().items.find((i: { slot: { positionId: string } }) => i.slot.positionId === viceId);
    expect(viceRow.vacant).toBeGreaterThanOrEqual(1);

    expectError(await call('GET', '/years/1899/assignments'), 400, 'POSITION_YEAR_INVALID');
    expectError(
      await call('POST', `/years/${year}/assignments`, { positionId: chairId, memberProfileId, extra: true }),
      400,
      'VALIDATION_ERROR',
    );

    const foreignAssign = await prisma.memberPositionHistory.create({
      data: {
        localId: otherLocalId,
        memberProfileId: (await prisma.memberProfile.create({
          data: { localId: otherLocalId, name: '타지역', status: 'ACTIVE' },
        })).id,
        positionMasterId: (
          await prisma.positionMaster.create({
            data: { localId: otherLocalId, name: '타회장', organization: 'ACTIVE', category: 'PRESIDIUM' },
          })
        ).id,
        year,
      },
    });
    try {
      expectError(
        await call('PATCH', `/years/${year}/assignments/${foreignAssign.id}`, { note: 'x' }),
        404,
        'POSITION_ASSIGNMENT_NOT_FOUND',
      );
    } finally {
      await prisma.memberPositionHistory.delete({ where: { id: foreignAssign.id } });
      await prisma.positionMaster.deleteMany({ where: { localId: otherLocalId, name: '타회장' } });
      await prisma.memberProfile.deleteMany({ where: { localId: otherLocalId, name: '타지역' } });
    }
  });

  it('동시 배정 경합(정원 1)에서 하나만 성공한다', async () => {
    const raceYear = 2030;
    const single = await call('POST', '', {
      name: `경합직책${randomUUID().slice(0, 6)}`,
      organization: 'ACTIVE',
      category: 'OFFICER',
    });
    const racePositionId = single.json().position.id as string;
    positionIds.push(racePositionId);
    await call('PUT', `/years/${raceYear}/slots`, {
      slots: [{ positionId: racePositionId, capacity: 1 }],
    });

    const raceProfiles: string[] = [];
    for (const label of ['경합1', '경합2', '경합3']) {
      const account = await signup(localId, label);
      await prisma.localMembership.create({ data: { userId: account.id, localId, status: 'ACTIVE' } });
      const profile = await ensureProfile(account, label);
      raceProfiles.push(profile.id);
    }
    const [p1, p2, p3] = raceProfiles;

    const responses = await Promise.all([
      call('POST', `/years/${raceYear}/assignments`, { positionId: racePositionId, memberProfileId: p1! }),
      call('POST', `/years/${raceYear}/assignments`, { positionId: racePositionId, memberProfileId: p2! }),
      call('POST', `/years/${raceYear}/assignments`, { positionId: racePositionId, memberProfileId: p3! }),
    ]);
    const success = responses.filter((r) => r.statusCode === 201);
    const full = responses.filter((r) => r.statusCode === 409);
    expect(success).toHaveLength(1);
    expect(full).toHaveLength(2);
    for (const r of full) {
      expect(r.json().error.code).toBe('POSITION_CAPACITY_FULL');
    }
    const count = await prisma.memberPositionHistory.count({
      where: { localId, year: raceYear, positionMasterId: racePositionId },
    });
    expect(count).toBe(1);
  });

  it('직전회장 마스터 개명 후 배정 시 previous-president-suggestion alreadyAssigned=true', async () => {
    const suggestYear = 2032;
    const originalName = '직전회장';

    const patchName = await call('PATCH', `/${prevChairId}`, {
      name: '전임회장(개명)',
      sortOrder: 20,
    });
    expect(patchName.statusCode).toBe(200);

    await call('PUT', `/years/${suggestYear}/slots`, {
      slots: [{ positionId: prevChairId, capacity: 1 }],
    });

    try {
      const assigned = await call('POST', `/years/${suggestYear}/assignments`, {
        positionId: prevChairId,
        memberProfileId: adminProfileId,
      });
      expect(assigned.statusCode).toBe(201);

      const suggestion = await call('GET', `/years/${suggestYear}/previous-president-suggestion`);
      expect(suggestion.statusCode).toBe(200);
      expect(suggestion.json().alreadyAssigned).toBe(true);
    } finally {
      await prisma.memberPositionHistory.deleteMany({
        where: { localId, year: suggestYear, positionMasterId: prevChairId },
      });
      await prisma.positionYearSlot.deleteMany({
        where: { localId, year: suggestYear, positionMasterId: prevChairId },
      });
      await call('PATCH', `/${prevChairId}`, { name: originalName });
    }
  });

  it('동시 PATCH로 동일 회원·직책·연도 배정이 최대 1행만 유지된다', async () => {
    const raceYear = 2033;
    const racePos = await call('POST', '', {
      name: `경합부회장${randomUUID().slice(0, 6)}`,
      organization: 'ACTIVE',
      category: 'PRESIDIUM',
      defaultCapacity: 2,
    });
    expect(racePos.statusCode).toBe(200);
    const racePositionId = racePos.json().position.id as string;
    positionIds.push(racePositionId);
    await call('PUT', `/years/${raceYear}/slots`, {
      slots: [{ positionId: racePositionId, capacity: 2 }],
    });

    const row1Res = await call('POST', `/years/${raceYear}/assignments`, {
      positionId: racePositionId,
      memberProfileId,
    });
    const row2Res = await call('POST', `/years/${raceYear}/assignments`, {
      positionId: racePositionId,
      memberProfileId: memberBProfileId,
    });
    expect(row1Res.statusCode).toBe(201);
    expect(row2Res.statusCode).toBe(201);
    const row1Id = row1Res.json().assignment.assignmentId as string;
    const row2Id = row2Res.json().assignment.assignmentId as string;

    const [patchNote, patchDup] = await Promise.all([
      call('PATCH', `/years/${raceYear}/assignments/${row1Id}`, { note: '경합 동시 note' }),
      call('PATCH', `/years/${raceYear}/assignments/${row2Id}`, { memberProfileId }),
    ]);

    const statusCodes = [patchNote.statusCode, patchDup.statusCode];
    expect(statusCodes).toContain(200);
    const dupResponse = patchDup.statusCode === 409 ? patchDup : patchNote;
    if (dupResponse.statusCode === 409) {
      expect(dupResponse.json().error.code).toBe('POSITION_ASSIGNMENT_DUPLICATE');
    }

    const aCount = await prisma.memberPositionHistory.count({
      where: { localId, year: raceYear, positionMasterId: racePositionId, memberProfileId },
    });
    expect(aCount).toBeLessThanOrEqual(1);
    expect(aCount).toBeGreaterThanOrEqual(1);

    await prisma.memberPositionHistory.deleteMany({
      where: { localId, year: raceYear, positionMasterId: racePositionId },
    });
    await prisma.positionYearSlot.deleteMany({
      where: { localId, year: raceYear, positionMasterId: racePositionId },
    });
  });

  it('존재하지 않거나 이미 삭제된 배정 DELETE는 404이며 중복 삭제는 200·404', async () => {
    const deleteYear = 2034;
    const slotPos = await call('POST', '', {
      name: `삭제검증${randomUUID().slice(0, 6)}`,
      organization: 'ACTIVE',
      category: 'OFFICER',
      defaultCapacity: 1,
    });
    const slotPositionId = slotPos.json().position.id as string;
    positionIds.push(slotPositionId);
    await call('PUT', `/years/${deleteYear}/slots`, {
      slots: [{ positionId: slotPositionId, capacity: 1 }],
    });

    const missingId = randomUUID();
    expectError(
      await call('DELETE', `/years/${deleteYear}/assignments/${missingId}`),
      404,
      'POSITION_ASSIGNMENT_NOT_FOUND',
    );

    const created = await call('POST', `/years/${deleteYear}/assignments`, {
      positionId: slotPositionId,
      memberProfileId: adminProfileId,
    });
    expect(created.statusCode).toBe(201);
    const assignmentId = created.json().assignment.assignmentId as string;

    const [first, second] = await Promise.all([
      call('DELETE', `/years/${deleteYear}/assignments/${assignmentId}`),
      call('DELETE', `/years/${deleteYear}/assignments/${assignmentId}`),
    ]);
    const deleteStatuses = [first.statusCode, second.statusCode].sort((a, b) => a - b);
    expect(deleteStatuses).toEqual([200, 404]);
    const notFound = first.statusCode === 404 ? first : second;
    expect(notFound.json().error.code).toBe('POSITION_ASSIGNMENT_NOT_FOUND');

    expectError(
      await call('DELETE', `/years/${deleteYear}/assignments/${assignmentId}`),
      404,
      'POSITION_ASSIGNMENT_NOT_FOUND',
    );

    await prisma.positionYearSlot.deleteMany({
      where: { localId, year: deleteYear, positionMasterId: slotPositionId },
    });
  });

  it('직전회장 후보 제안(전년 회장 배정·자동 배정 없음)', async () => {
    const prevYear = year - 1;
    await prisma.memberPositionHistory.create({
      data: {
        localId,
        year: prevYear,
        positionMasterId: chairId,
        memberProfileId,
        note: '가상 전년 회장',
      },
    });

    const suggestion = await call('GET', `/years/${year}/previous-president-suggestion`);
    expect(suggestion.statusCode).toBe(200);
    const body = suggestion.json();
    expect(body.previousYear).toBe(prevYear);
    expect(body.candidates).toEqual([{ memberProfileId, name: '배정대상A' }]);
    expect(body.alreadyAssigned).toBe(false);

    const autoCountBefore = await prisma.memberPositionHistory.count({
      where: { localId, year, positionMasterId: prevChairId },
    });
    expect(autoCountBefore).toBe(0);

    await call('POST', `/years/${year}/assignments`, {
      positionId: prevChairId,
      memberProfileId: memberBProfileId,
    });
    const after = await call('GET', `/years/${year}/previous-president-suggestion`);
    expect(after.json().alreadyAssigned).toBe(true);
  });

  it('회장 배정에만 termNumber 저장·조회 반영', async () => {
    const termYear = 2035;
    await call('PUT', `/years/${termYear}/slots`, {
      slots: [
        { positionId: chairId, capacity: 1 },
        { positionId: viceId, capacity: 2 },
      ],
    });
    const withTerm = await call('POST', `/years/${termYear}/assignments`, {
      positionId: chairId,
      memberProfileId: adminProfileId,
      termNumber: 42,
    });
    expect(withTerm.statusCode).toBe(201);
    expect(withTerm.json().assignment.termNumber).toBe(42);

    const list = await call('GET', `/years/${termYear}/assignments`);
    const chairRow = list.json().items.find((i: { slot: { positionId: string } }) => i.slot.positionId === chairId);
    expect(chairRow.assignees[0].termNumber).toBe(42);

    expectError(
      await call('POST', `/years/${termYear}/assignments`, {
        positionId: viceId,
        memberProfileId: memberBProfileId,
        termNumber: 1,
      }),
      400,
      'POSITION_TERM_NUMBER_NOT_ALLOWED',
    );
  });

  it('대수가 있는 회장 배정에서 회원 교체 시 termNumber 미지정이면 null로 초기화하고 함께 보내면 그 값 유지', async () => {
    const swapYear = 2036;
    await call('PUT', `/years/${swapYear}/slots`, {
      slots: [{ positionId: chairId, capacity: 1 }],
    });
    const created = await call('POST', `/years/${swapYear}/assignments`, {
      positionId: chairId,
      memberProfileId,
      termNumber: 5,
    });
    expect(created.statusCode).toBe(201);
    const assignmentId = created.json().assignment.assignmentId as string;

    const swapped = await call('PATCH', `/years/${swapYear}/assignments/${assignmentId}`, {
      memberProfileId: memberBProfileId,
    });
    expect(swapped.statusCode).toBe(200);
    expect(swapped.json().assignment.memberProfileId).toBe(memberBProfileId);
    expect(swapped.json().assignment.termNumber).toBeNull();

    const resetLog = await prisma.auditLog.findFirst({
      where: {
        localId,
        action: 'LOCAL_POSITION_ASSIGNMENT_UPDATED',
        targetId: assignmentId,
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(resetLog?.metaJson).toBeTruthy();
    const resetMeta = JSON.parse(resetLog!.metaJson!) as { termNumber: number | null };
    expect(resetMeta.termNumber).toBeNull();

    const withExplicitTerm = await call('PATCH', `/years/${swapYear}/assignments/${assignmentId}`, {
      memberProfileId: adminProfileId,
      termNumber: 9,
    });
    expect(withExplicitTerm.statusCode).toBe(200);
    expect(withExplicitTerm.json().assignment.memberProfileId).toBe(adminProfileId);
    expect(withExplicitTerm.json().assignment.termNumber).toBe(9);
  });

  it('감사 로그 메타에 이름 문자열이 없다', async () => {
    const logs = await prisma.auditLog.findMany({
      where: {
        localId,
        actorUserId: admin.id,
        action: {
          in: ['LOCAL_POSITION_ASSIGNED', 'LOCAL_POSITION_ASSIGNMENT_UPDATED', 'LOCAL_POSITION_ASSIGNMENT_REMOVED'],
        },
      },
    });
    expect(logs.length).toBeGreaterThan(0);
    for (const log of logs) {
      const body = JSON.stringify(log);
      expect(body).not.toContain('배정대상');
      expect(body).not.toContain('회장');
      if (log.metaJson) {
        const meta = JSON.parse(log.metaJson) as Record<string, unknown>;
        expect(meta).not.toHaveProperty('name');
        expect(meta.memberProfileId).toEqual(expect.any(String));
      }
    }
  });
});