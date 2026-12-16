import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter } from '../modules/gathering/rate-limit.js';
import { acceptedDueSuccessorPlanApplyWhere } from '../modules/local/handover-apply.js';

const fixture = randomUUID();
const localIds: string[] = [];
const districtIds: string[] = [];
const userIds: string[] = [];
const profileIds: string[] = [];
const planIds: string[] = [];
let app: FastifyInstance;
let localId: string;
let otherLocalId: string;
let owner: Account;
let otherOwner: Account;
let nominee: Account;
let outsider: Account;
type Account = Awaited<ReturnType<typeof signup>>;

const PRIVATE_KEYS = ['phone', 'email', 'birthDate', 'homeAddress', 'hanjaName', 'englishName'] as const;

async function signup(target = localId, memberName = '가상 인계 회원') {
  const phone = `010006${randomInt(10000, 100000)}`;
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

async function scaffoldLocal(codeSuffix: string) {
  const districtId = (await prisma.district.create({
    data: { code: `${fixture}-${codeSuffix}-d`, name: `가상 인계 지구 ${codeSuffix}` },
  })).id;
  districtIds.push(districtId);
  const code = `${fixture}-${codeSuffix}`;
  const local = await prisma.local.create({
    data: {
      districtId,
      code,
      slug: code,
      name: `가상 인계 로컬 ${codeSuffix}`,
      verificationState: 'CONFIRMED',
      serviceEnabled: true,
    },
  });
  localIds.push(local.id);
  return local.id;
}

function plansUrl(path = '', target = localId) {
  return `/api/local/${target}/successor-plans${path}`;
}

function handoverUrl(path: string, target = localId) {
  return `/api/local/${target}/handovers${path}`;
}

function call(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  payload?: object,
  actor: Account | null = owner,
  target = localId,
) {
  return app.inject({ method, url: plansUrl(path, target), payload, headers: actor?.headers });
}

function applyCall(planId: string, actor: Account, target: string) {
  return app.inject({
    method: 'POST',
    url: plansUrl(`/${planId}/apply`, target),
    headers: actor.headers,
  });
}

function posCall(method: 'GET' | 'POST', path: string, actor: Account, target: string, payload?: object) {
  return app.inject({
    method,
    url: `/api/local/${target}/positions${path}`,
    headers: actor.headers,
    payload,
  });
}

function expectError(response: { statusCode: number; json: () => { error: { code: string } } }, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json().error.code).toBe(code);
}

async function ensureProfile(account: Account, name: string, targetLocal: string) {
  const profile = await prisma.memberProfile.create({
    data: {
      localId: targetLocal,
      userId: account.id,
      name,
      phone: account.phone,
      homeAddress: '가상 테스트 주소',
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

async function memberMembershipId(account: Account, target: string) {
  return (
    await prisma.localMembership.findUniqueOrThrow({
      where: { userId_localId: { userId: account.id, localId: target } },
      select: { id: true },
    })
  ).id;
}

function calendarYear() {
  return new Date().getFullYear();
}

/** successor-plan targetYear: 현재 연도 ~ +5 */
function targetYearSlot(offset: number) {
  return calendarYear() + (offset % 6);
}

function pastEffectiveDate() {
  return new Date(Date.now() - 60_000);
}

function futureEffectiveDate() {
  return new Date(Date.now() + 86_400_000);
}

async function createAcceptedPlan(
  targetLocal: string,
  planOwner: Account,
  planNominee: Account,
  nomineeProfileId: string,
  targetYear: number,
  effectiveDate: Date | null,
  organization: 'ACTIVE' | 'OB' = 'ACTIVE',
) {
  const created = await app.inject({
    method: 'POST',
    url: plansUrl('', targetLocal),
    headers: planOwner.headers,
    payload: {
      targetYear,
      nomineeMemberProfileId: nomineeProfileId,
      ...(effectiveDate ? { effectiveDate } : {}),
      organization,
    },
  });
  expect(created.statusCode).toBe(200);
  const planId = created.json().plan.id as string;
  planIds.push(planId);
  const accepted = await app.inject({
    method: 'POST',
    url: plansUrl(`/${planId}/accept`, targetLocal),
    headers: planNominee.headers,
  });
  expect(accepted.statusCode).toBe(200);
  if (effectiveDate === null) {
    await prisma.localSuccessorPlan.update({ where: { id: planId }, data: { effectiveDate: null } });
  }
  return planId;
}

beforeAll(async () => {
  app = await buildApp();
  localId = await scaffoldLocal('main');
  otherLocalId = await scaffoldLocal('other');
  owner = await signup(localId, '가상 인계 소유자');
  otherOwner = await signup(otherLocalId, '가상 타로컬 소유자');
  nominee = await signup(localId, '가상 차기 후보');
  outsider = await signup(localId, '가상 일반 회원');
  await prisma.localMembership.createMany({
    data: [
      { userId: owner.id, localId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
      { userId: otherOwner.id, localId: otherLocalId, role: 'LOCAL_OWNER', status: 'ACTIVE' },
      { userId: nominee.id, localId, status: 'ACTIVE' },
      { userId: outsider.id, localId, status: 'ACTIVE' },
    ],
  });
  await ensureProfile(nominee, '가상 차기 후보', localId);
  await ensureProfile(outsider, '가상 일반 회원', localId);
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: localIds };
    await prisma.$transaction([
      prisma.localSuccessorPlan.deleteMany({ where: { localId: localIdIn } }),
      prisma.localPermissionGrant.deleteMany({ where: { localId: localIdIn } }),
      prisma.localOwnerAssignment.deleteMany({ where: { localId: localIdIn } }),
      prisma.positionYearSlot.deleteMany({ where: { localId: localIdIn } }),
      prisma.positionMaster.deleteMany({ where: { localId: localIdIn } }),
      prisma.auditLog.deleteMany({ where: { localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { userId, localId: localIdIn } }),
      prisma.memberProfile.deleteMany({ where: { localId: localIdIn } }),
      prisma.gatheringLocalAffiliation.deleteMany({ where: { userId } }),
      prisma.gatheringSession.deleteMany({ where: { userId } }),
      prisma.gatheringRecoveryCode.deleteMany({ where: { userId } }),
      prisma.gatheringProfile.deleteMany({ where: { userId } }),
      prisma.user.deleteMany({ where: { id: userId } }),
      prisma.local.deleteMany({ where: { id: localIdIn } }),
      prisma.district.deleteMany({ where: { id: { in: districtIds } } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
});

describe('로컬 효력일 권한 전환(P5-04)', () => {
  let nomineeProfileId: string;

  beforeEach(() => {
    gatheringAuthLimiter.reset();
  });

  beforeAll(async () => {
    nomineeProfileId = (await prisma.memberProfile.findFirstOrThrow({
      where: { userId: nominee.id, localId },
      select: { id: true },
    })).id;
  });

  it('효력일 전·미설정이면 409이고 역할이 바뀌지 않는다', async () => {
    const ownerMid = await memberMembershipId(owner, localId);
    const futurePlan = await createAcceptedPlan(
      localId,
      owner,
      nominee,
      nomineeProfileId,
      targetYearSlot(0),
      futureEffectiveDate(),
    );
    expectError(await applyCall(futurePlan, owner, localId), 409, 'HANDOVER_NOT_DUE');
    expect(await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).toMatchObject({
      role: 'LOCAL_OWNER',
    });

    const noDatePlan = await createAcceptedPlan(
      localId,
      owner,
      nominee,
      nomineeProfileId,
      targetYearSlot(1),
      null,
    );
    expectError(await applyCall(noDatePlan, owner, localId), 409, 'HANDOVER_EFFECTIVE_DATE_REQUIRED');
    expectError(await applyCall(futurePlan, nominee, localId), 409, 'HANDOVER_NOT_DUE');
  });

  it('ACCEPTED 가 아니면 409이다', async () => {
    const created = await call('POST', '', { targetYear: targetYearSlot(2), nomineeMemberProfileId: nomineeProfileId });
    const planId = created.json().plan.id as string;
    planIds.push(planId);
    expectError(await applyCall(planId, owner, localId), 409, 'SUCCESSOR_PLAN_STATE');
  });

  it('비활성 후보면 409이고 역할이 유지된다', async () => {
    const isolated = await scaffoldLocal('inactive');
    const isoOwner = await signup(isolated, '가상 비활성 소유자');
    const isoNominee = await signup(isolated, '가상 비활성 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 비활성 후보', isolated);
    const nomineeMid = await memberMembershipId(isoNominee, isolated);
    const ownerMid = await memberMembershipId(isoOwner, isolated);
    const planId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(1),
      pastEffectiveDate(),
    );
    await prisma.localMembership.update({ where: { id: nomineeMid }, data: { status: 'SUSPENDED' } });
    try {
      expectError(await applyCall(planId, isoOwner, isolated), 409, 'SUCCESSOR_NOT_ACTIVE');
      expect(await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).toMatchObject({
        role: 'LOCAL_OWNER',
      });
    } finally {
      await prisma.localMembership.update({ where: { id: nomineeMid }, data: { status: 'ACTIVE' } });
    }
  });

  it('후보가 기한 도래 후 apply 하면 소유권이 이전되고 이전 소유자는 admin.grant 가 거부된다', async () => {
    const isolated = await scaffoldLocal('transfer');
    const isoOwner = await signup(isolated, '가상 이전 소유자');
    const isoNominee = await signup(isolated, '가상 이전 후보');
    const isoMember = await signup(isolated, '가상 이전 회원');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
        { userId: isoMember.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 이전 후보', isolated);
    await ensureProfile(isoMember, '가상 이전 회원', isolated);
    const ownerMid = await memberMembershipId(isoOwner, isolated);
    const nomineeMid = await memberMembershipId(isoNominee, isolated);
    const memberMid = await memberMembershipId(isoMember, isolated);

    const planId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(2),
      pastEffectiveDate(),
    );
    expect((await applyCall(planId, isoNominee, isolated)).statusCode).toBe(200);
    expect(await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).toMatchObject({
      role: 'MEMBER',
    });
    expect(await prisma.localMembership.findUniqueOrThrow({ where: { id: nomineeMid } })).toMatchObject({
      role: 'LOCAL_OWNER',
    });

    const formerGrant = await app.inject({
      method: 'POST',
      url: `/api/local/${isolated}/permission-grants`,
      headers: isoOwner.headers,
      payload: { membershipId: memberMid, permissionKey: 'positions.manage' },
    });
    expectError(formerGrant, 403, 'LOCAL_FORBIDDEN');

    const newOwnerGrant = await app.inject({
      method: 'POST',
      url: `/api/local/${isolated}/permission-grants`,
      headers: isoNominee.headers,
      payload: { membershipId: memberMid, permissionKey: 'positions.manage' },
    });
    expect(newOwnerGrant.statusCode).toBe(200);
  });

  it('재적용은 멱등 200이다', async () => {
    const isolated = await scaffoldLocal('idempotent');
    const isoOwner = await signup(isolated, '가상 멱등 소유자');
    const isoNominee = await signup(isolated, '가상 멱등 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 멱등 후보', isolated);
    const planId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(3),
      pastEffectiveDate(),
    );
    expect((await applyCall(planId, isoOwner, isolated)).statusCode).toBe(200);
    const again = await applyCall(planId, isoNominee, isolated);
    expect(again.statusCode).toBe(200);
    expect(again.json().plan.status).toBe('APPLIED');
  });

  it('동시 적용은 한쪽만 성공한다', async () => {
    const isolated = await scaffoldLocal('race');
    const isoOwner = await signup(isolated, '가상 경합 소유자');
    const isoNominee = await signup(isolated, '가상 경합 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 경합 후보', isolated);
    const planId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(4),
      pastEffectiveDate(),
    );
    const [a, b] = await Promise.all([
      applyCall(planId, isoOwner, isolated),
      applyCall(planId, isoNominee, isolated),
    ]);
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(200);
    const owners = await prisma.localMembership.count({
      where: { localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
    });
    expect(owners).toBe(1);
  });

  it('OB plan 은 409이고 역할이 변하지 않는다', async () => {
    const isolated = await scaffoldLocal('ob');
    const isoOwner = await signup(isolated, '가상 OB 소유자');
    const isoNominee = await signup(isolated, '가상 OB 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 OB 후보', isolated);
    const ownerMid = await memberMembershipId(isoOwner, isolated);
    const planId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(5),
      pastEffectiveDate(),
      'OB',
    );
    expectError(await applyCall(planId, isoOwner, isolated), 409, 'HANDOVER_ORGANIZATION_NOT_OWNER');
    expect(await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).toMatchObject({
      role: 'LOCAL_OWNER',
    });
  });

  it('연임(후보=현재 소유자)은 역할 유지·APPLIED', async () => {
    const isolated = await scaffoldLocal('reenact');
    const isoOwner = await signup(isolated, '가상 연임 소유자');
    await prisma.localMembership.create({
      data: { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
    });
    const ownerProfile = await ensureProfile(isoOwner, '가상 연임 소유자 프로필', isolated);
    const ownerMid = await memberMembershipId(isoOwner, isolated);
    const planId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoOwner,
      ownerProfile.id,
      targetYearSlot(0),
      pastEffectiveDate(),
    );
    const res = await applyCall(planId, isoOwner, isolated);
    expect(res.statusCode).toBe(200);
    expect(res.json().ownerChanged).toBe(false);
    expect(await prisma.localMembership.findUniqueOrThrow({ where: { id: ownerMid } })).toMatchObject({
      role: 'LOCAL_OWNER',
    });
    expect(await prisma.localSuccessorPlan.findUniqueOrThrow({ where: { id: planId } })).toMatchObject({
      status: 'APPLIED',
    });
  });

  it('적용 전 LOCAL_ADMIN 은 positions.manage 가 통과하고, 적용 후 신규 LOCAL_ADMIN 은 그랜트 없으면 403', async () => {
    const isolated = await scaffoldLocal('enforced');
    const isoOwner = await signup(isolated, '가상 강제 소유자');
    const legacyAdmin = await signup(isolated, '가상 강제 기존관리자');
    const newAdmin = await signup(isolated, '가상 강제 신규관리자');
    const isoNominee = await signup(isolated, '가상 강제 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: legacyAdmin.id, localId: isolated, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
        { userId: newAdmin.id, localId: isolated, status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 강제 후보', isolated);
    const manageProbe = {
      name: '가상 강제 직책',
      organization: 'ACTIVE' as const,
      category: 'SECRETARIAT' as const,
    };

    expect(
      (await posCall('POST', '', legacyAdmin, isolated, manageProbe)).statusCode,
    ).toBe(200);

    const planId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(1),
      pastEffectiveDate(),
    );
    expect((await applyCall(planId, isoOwner, isolated)).statusCode).toBe(200);

    expect(
      (await posCall('POST', '', legacyAdmin, isolated, { ...manageProbe, name: '가상 강제 직책2' })).statusCode,
    ).toBe(200);
    await prisma.localMembership.updateMany({
      where: { userId: newAdmin.id, localId: isolated },
      data: { role: 'LOCAL_ADMIN' },
    });
    expectError(
      await posCall('POST', '', newAdmin, isolated, { ...manageProbe, name: '가상 강제 직책3' }),
      403,
      'LOCAL_FORBIDDEN',
    );
  });

  it('감사로그에 이름·연락처가 없다', async () => {
    const isolated = await scaffoldLocal('audit');
    const isoOwner = await signup(isolated, '가상 감사 소유자');
    const isoNominee = await signup(isolated, '가상 감사 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 감사 후보', isolated);
    const planId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(2),
      pastEffectiveDate(),
    );
    await applyCall(planId, isoOwner, isolated);
    const log = await prisma.auditLog.findFirst({
      where: { localId: isolated, action: 'LOCAL_HANDOVER_APPLIED', targetId: planId },
    });
    expect(log).toBeTruthy();
    const meta = log!.metaJson ?? '';
    expect(meta).not.toContain(isoOwner.phone);
    expect(meta).not.toContain(isoNominee.phone);
    expect(meta).not.toContain('가상 감사');
    for (const key of PRIVATE_KEYS) {
      expect(meta.toLowerCase()).not.toContain(`"${key}"`);
    }
  });

  it('타 로컬에서 apply·status 는 403이다', async () => {
    const planId = await createAcceptedPlan(
      localId,
      owner,
      nominee,
      nomineeProfileId,
      targetYearSlot(3),
      pastEffectiveDate(),
    );
    expectError(await applyCall(planId, otherOwner, localId), 403, 'LOCAL_NOT_MEMBER');
    const status = await app.inject({
      method: 'GET',
      url: handoverUrl('/status', localId),
      headers: otherOwner.headers,
    });
    expectError(status, 403, 'LOCAL_NOT_MEMBER');
  });

  it('status 는 duePlans 를 반환한다', async () => {
    const isolated = await scaffoldLocal('status');
    const isoOwner = await signup(isolated, '가상 상태 소유자');
    const isoNominee = await signup(isolated, '가상 상태 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 상태 후보', isolated);
    const planId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(4),
      pastEffectiveDate(),
    );
    const status = await app.inject({
      method: 'GET',
      url: handoverUrl('/status', isolated),
      headers: isoOwner.headers,
    });
    expect(status.statusCode).toBe(200);
    const body = status.json();
    expect(body.duePlans.some((p: { id: string }) => p.id === planId)).toBe(true);
    expect(body.permissionGrantsEnforced).toBe(false);
  });

  it('evaluate 는 due ACTIVE plan 1건을 적용한다', async () => {
    const isolated = await scaffoldLocal('evaluate');
    const isoOwner = await signup(isolated, '가상 평가 소유자');
    const isoNominee = await signup(isolated, '가상 평가 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 평가 후보', isolated);
    await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(5),
      pastEffectiveDate(),
    );
    const res = await app.inject({
      method: 'POST',
      url: handoverUrl('/evaluate', isolated),
      headers: isoOwner.headers,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().applied.length).toBe(1);
  });

  it('2차 인계는 해지된 그랜트를 되살리지 않고, 그랜트 없는 신규 LOCAL_ADMIN 은 403', async () => {
    const isolated = await scaffoldLocal('second-handover-grants');
    const isoOwner = await signup(isolated, '가상 2차 소유자');
    const legacyAdmin = await signup(isolated, '가상 2차 기존관리자');
    const isoNominee = await signup(isolated, '가상 2차 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: legacyAdmin.id, localId: isolated, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 2차 후보', isolated);
    const manageProbe = {
      name: '가상 2차 직책',
      organization: 'ACTIVE' as const,
      category: 'SECRETARIAT' as const,
    };
    const adminMid = await memberMembershipId(legacyAdmin, isolated);

    const firstPlanId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(0),
      pastEffectiveDate(),
    );
    expect((await applyCall(firstPlanId, isoOwner, isolated)).statusCode).toBe(200);

    const positionsGrant = await prisma.localPermissionGrant.findFirst({
      where: {
        localId: isolated,
        membershipId: adminMid,
        permissionKey: 'positions.manage',
        revokedAt: null,
      },
      select: { id: true },
    });
    expect(positionsGrant).toBeTruthy();
    const revoked = await app.inject({
      method: 'DELETE',
      url: `/api/local/${isolated}/permission-grants/${positionsGrant!.id}`,
      headers: isoNominee.headers,
    });
    expect(revoked.statusCode).toBe(200);

    const nomineeProfile = await prisma.memberProfile.findFirstOrThrow({
      where: { userId: isoNominee.id, localId: isolated },
      select: { id: true },
    });
    const secondPlanId = await createAcceptedPlan(
      isolated,
      isoNominee,
      isoNominee,
      nomineeProfile.id,
      targetYearSlot(1),
      pastEffectiveDate(),
    );
    expect((await applyCall(secondPlanId, isoNominee, isolated)).statusCode).toBe(200);

    const stillRevoked = await prisma.localPermissionGrant.findFirst({
      where: { id: positionsGrant!.id },
      select: { revokedAt: true },
    });
    expect(stillRevoked?.revokedAt).toBeTruthy();
    expectError(
      await posCall('POST', '', legacyAdmin, isolated, { ...manageProbe, name: '가상 2차 직책 거부' }),
      403,
      'LOCAL_FORBIDDEN',
    );

    const newAdmin = await signup(isolated, '가상 2차 신규관리자');
    await prisma.localMembership.create({
      data: { userId: newAdmin.id, localId: isolated, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
    });
    expectError(
      await posCall('POST', '', newAdmin, isolated, { ...manageProbe, name: '가상 2차 신규 거부' }),
      403,
      'LOCAL_FORBIDDEN',
    );
  });

  it('미래 시작 그랜트만 있는 LOCAL_ADMIN 도 1차 인계 적용 직후 positions.manage 가 통과한다', async () => {
    const isolated = await scaffoldLocal('scheduled-bridge');
    const isoOwner = await signup(isolated, '가상 예약 소유자');
    const legacyAdmin = await signup(isolated, '가상 예약 관리자');
    const isoNominee = await signup(isolated, '가상 예약 후보');
    await prisma.localMembership.createMany({
      data: [
        { userId: isoOwner.id, localId: isolated, role: 'LOCAL_OWNER', status: 'ACTIVE' },
        { userId: legacyAdmin.id, localId: isolated, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
        { userId: isoNominee.id, localId: isolated, status: 'ACTIVE' },
      ],
    });
    const isoProfile = await ensureProfile(isoNominee, '가상 예약 후보', isolated);
    const adminMid = await memberMembershipId(legacyAdmin, isolated);
    const scheduledStart = new Date(Date.now() + 7 * 86_400_000);
    await prisma.localPermissionGrant.createMany({
      data: [
        'members.approve',
        'members.manage',
        'positions.manage',
        'notices.manage',
        'documents.manage',
        'sms.manage',
      ].map((permissionKey) => ({
        localId: isolated,
        membershipId: adminMid,
        permissionKey,
        grantedByUserId: isoOwner.id,
        startsAt: scheduledStart,
        endsAt: null,
        note: '가상 미래 시작 그랜트',
      })),
    });

    const planId = await createAcceptedPlan(
      isolated,
      isoOwner,
      isoNominee,
      isoProfile.id,
      targetYearSlot(2),
      pastEffectiveDate(),
    );
    expect((await applyCall(planId, isoOwner, isolated)).statusCode).toBe(200);

    expect(
      (
        await posCall('POST', '', legacyAdmin, isolated, {
          name: '가상 예약 직책',
          organization: 'ACTIVE',
          category: 'SECRETARIAT',
        })
      ).statusCode,
    ).toBe(200);

    const bridge = await prisma.localPermissionGrant.findFirst({
      where: {
        localId: isolated,
        membershipId: adminMid,
        permissionKey: 'positions.manage',
        revokedAt: null,
        startsAt: { lte: new Date() },
        endsAt: scheduledStart,
      },
    });
    expect(bridge).toBeTruthy();
  });

  it('plan APPLIED 전환 updateMany 는 effectiveDate lte now 이며 경합 실패는 SUCCESSOR_PLAN_STATE', async () => {
    const now = new Date('2026-06-01T12:00:00.000Z');
    expect(acceptedDueSuccessorPlanApplyWhere('plan-test-id', now)).toEqual({
      id: 'plan-test-id',
      status: 'ACCEPTED',
      effectiveDate: { lte: now },
    });

    const created = await call('POST', '', {
      targetYear: targetYearSlot(5),
      nomineeMemberProfileId: nomineeProfileId,
    });
    expect(created.statusCode).toBe(200);
    const pendingPlanId = created.json().plan.id as string;
    planIds.push(pendingPlanId);
    expectError(await applyCall(pendingPlanId, owner, localId), 409, 'SUCCESSOR_PLAN_STATE');
  });
});