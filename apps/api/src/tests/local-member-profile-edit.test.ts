import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const profileIds: string[] = [];
const companyIds: string[] = [];
const familyIds: string[] = [];
const name = '가상 프로필 수정 회원';
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let editor: Account;
let editorMembershipId: string;
let pending: Account;
let otherProfileId: string;
let otherFamilyId: string;
type Account = Awaited<ReturnType<typeof signup>>;

const password = 'LocalEditFixturePassw0rd!';
const fixturePhone = () => `010004${randomInt(10000, 100000)}`;

async function signup(target = localId, phone = fixturePhone()) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name,
      localId: target,
      password,
      directoryConsent: true,
      birthDate: '1985-06-01',
      sex: 'MALE',
    },
  });
  expect(response.statusCode).toBe(200);
  const { user, tokens } = response.json();
  const id = user.id as string;
  userIds.push(id);
  return { id, phone, headers: { authorization: `Bearer ${tokens.accessToken}` } };
}

async function linkProfile(userId: string, profileId: string) {
  await prisma.localMembership.updateMany({
    where: { userId, localId },
    data: { memberProfileId: profileId },
  });
}

async function createProfile() {
  const profile = await prisma.memberProfile.create({
    data: {
      localId,
      name: `가상 수정 ${fixture}`,
      memberNumber: `E-${fixture.slice(0, 8)}`,
      phone: '01000004567',
      email: 'edit@example.invalid',
      birthDate: new Date('1985-06-01'),
      homeAddress: '예시로 1',
      spouseName: '가상 배우자',
      homePhone: '0211112222',
      introduction: '기존 소개',
    },
  });
  profileIds.push(profile.id);
  return profile;
}

function expectError(response: { statusCode: number; json(): unknown }, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json()).toMatchObject({ error: { code } });
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 프로필 수정 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 프로필 수정 ${suffix}`,
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    });
    localIds.push(local.id);
  }
  [localId, otherLocalId] = localIds;
  editor = await signup();
  pending = await signup();
  await signup(otherLocalId);

  const editorMembership = await prisma.localMembership.create({
    data: { userId: editor.id, localId, status: 'ACTIVE' },
  });
  editorMembershipId = editorMembership.id;
  await prisma.localMembership.createMany({
    data: [
      { userId: pending.id, localId, status: 'PENDING' },
    ],
  });

  const otherProfile = await prisma.memberProfile.create({
    data: {
      localId,
      name: '타인 가족 테스트',
      memberNumber: `O-${fixture.slice(0, 8)}`,
      phone: '01000009999',
    },
  });
  otherProfileId = otherProfile.id;
  profileIds.push(otherProfileId);
  const otherFamily = await prisma.memberFamily.create({
    data: {
      localId,
      memberProfileId: otherProfileId,
      relationship: 'CHILD',
      name: '타인 자녀',
      consentAt: new Date(),
      consentByUserId: editor.id,
    },
  });
  otherFamilyId = otherFamily.id;
  familyIds.push(otherFamilyId);
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: localIds };
    const memberProfileId = { in: profileIds };
    await prisma.$transaction([
      prisma.auditLog.deleteMany({ where: { actorUserId: userId, localId: localIdIn } }),
      prisma.memberFamily.deleteMany({ where: { id: { in: familyIds }, localId: localIdIn } }),
      prisma.memberCompany.deleteMany({ where: { memberProfileId, localId: localIdIn } }),
      prisma.memberAddress.deleteMany({ where: { memberProfileId, localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { userId, localId: localIdIn } }),
      prisma.memberProfile.deleteMany({ where: { id: memberProfileId } }),
      prisma.gatheringSession.deleteMany({ where: { userId } }),
      prisma.gatheringRecoveryCode.deleteMany({ where: { userId } }),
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

describe('로컬 내 정보 수정 API', () => {
  it('잠금·기념일·403·주소·가족·사업체·감사·이력', async () => {
    const profile = await createProfile();
    await linkProfile(editor.id, profile.id);

    expectError(
      await app.inject({
        method: 'PATCH',
        url: `/api/local/${localId}/me/profile`,
        headers: editor.headers,
        payload: { name: '바꿈' },
      }),
      400,
      'FIELD_LOCKED',
    );

    expectError(
      await app.inject({
        method: 'PATCH',
        url: `/api/local/${localId}/me/profile`,
        headers: editor.headers,
        payload: { weddingAnniversary: '2010-05-01' },
      }),
      400,
      'FIELD_LOCKED',
    );

    expectError(
      await app.inject({
        method: 'PATCH',
        url: `/api/local/${otherLocalId}/me/profile`,
        headers: editor.headers,
        payload: { introduction: 'x' },
      }),
      403,
      'LOCAL_NOT_MEMBER',
    );

    expectError(
      await app.inject({
        method: 'PATCH',
        url: `/api/local/${localId}/me/profile`,
        headers: pending.headers,
        payload: { introduction: 'x' },
      }),
      403,
      'LOCAL_PENDING',
    );

    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/local/${localId}/me/profile`,
      headers: editor.headers,
      payload: { introduction: '수정된 소개', email: 'newmail@example.invalid' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().profile.introduction).toBe('수정된 소개');

    const homeAddr = await app.inject({
      method: 'PUT',
      url: `/api/local/${localId}/me/addresses/HOME`,
      headers: editor.headers,
      payload: {
        postalCode: '12345',
        roadAddress: '예시로 1',
        detailAddress: '101호',
      },
    });
    expect(homeAddr.statusCode).toBe(200);

    const workSame = await app.inject({
      method: 'PUT',
      url: `/api/local/${localId}/me/addresses/WORK`,
      headers: editor.headers,
      payload: { sameAsKind: 'HOME' },
    });
    expect(workSame.statusCode).toBe(200);
    expect(workSame.json().sameAsKind).toBe('HOME');

    expectError(
      await app.inject({
        method: 'PUT',
        url: `/api/local/${localId}/me/addresses/HOME`,
        headers: editor.headers,
        payload: { sameAsKind: 'HOME' },
      }),
      400,
      'ADDRESS_SAME_AS_SELF',
    );

    expectError(
      await app.inject({
        method: 'PUT',
        url: `/api/local/${localId}/me/addresses/MAIL`,
        headers: editor.headers,
        payload: { postalCode: '12ab5', roadAddress: '예시로 2' },
      }),
      400,
      'VALIDATION_ERROR',
    );

    const delAddr = await app.inject({
      method: 'DELETE',
      url: `/api/local/${localId}/me/addresses/GIFT`,
      headers: editor.headers,
    });
    expect(delAddr.statusCode).toBe(200);

    expectError(
      await app.inject({
        method: 'POST',
        url: `/api/local/${localId}/me/families`,
        headers: editor.headers,
        payload: { relationship: 'CHILD', name: '동의 없음' },
      }),
      400,
      'FAMILY_CONSENT_REQUIRED',
    );

    const familyRes = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/me/families`,
      headers: editor.headers,
      payload: { relationship: 'CHILD', name: '가상 자녀', consent: true },
    });
    expect(familyRes.statusCode).toBe(200);
    const familyId = familyRes.json().family.id as string;
    familyIds.push(familyId);

    const delFamily = await app.inject({
      method: 'DELETE',
      url: `/api/local/${localId}/me/families/${familyId}`,
      headers: editor.headers,
    });
    expect(delFamily.statusCode).toBe(200);

    const meAfterFamily = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/me/profile`,
      headers: editor.headers,
    });
    expect(meAfterFamily.json().profile.families).toHaveLength(0);

    expectError(
      await app.inject({
        method: 'DELETE',
        url: `/api/local/${localId}/me/families/${otherFamilyId}`,
        headers: editor.headers,
      }),
      404,
      'MEMBER_FAMILY_NOT_FOUND',
    );

    const c1 = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/me/companies`,
      headers: editor.headers,
      payload: { companyName: '가상 회사 1', isPrimary: false },
    });
    expect(c1.statusCode).toBe(200);
    const id1 = c1.json().company.id as string;
    companyIds.push(id1);
    expect(c1.json().company.isPrimary).toBe(true);

    const c2 = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/me/companies`,
      headers: editor.headers,
      payload: { companyName: '가상 회사 2' },
    });
    expect(c2.statusCode).toBe(200);
    const id2 = c2.json().company.id as string;
    companyIds.push(id2);

    const makePrimary = await app.inject({
      method: 'PATCH',
      url: `/api/local/${localId}/me/companies/${id2}`,
      headers: editor.headers,
      payload: { isPrimary: true },
    });
    expect(makePrimary.statusCode).toBe(200);
    expect(makePrimary.json().company.isPrimary).toBe(true);

    const companiesAfterPrimary = await prisma.memberCompany.findMany({
      where: { memberProfileId: profile.id, localId },
      select: { id: true, isPrimary: true },
    });
    expect(companiesAfterPrimary.filter((c) => c.isPrimary)).toHaveLength(1);
    expect(companiesAfterPrimary.find((c) => c.isPrimary)?.id).toBe(id2);

    const delPrimary = await app.inject({
      method: 'DELETE',
      url: `/api/local/${localId}/me/companies/${id2}`,
      headers: editor.headers,
    });
    expect(delPrimary.statusCode).toBe(200);

    const afterDeletePrimary = await prisma.memberCompany.findFirst({
      where: { memberProfileId: profile.id, localId },
      orderBy: { sortOrder: 'asc' },
    });
    expect(afterDeletePrimary?.isPrimary).toBe(true);
    expect(afterDeletePrimary?.id).toBe(id1);

    const orderRes = await app.inject({
      method: 'PUT',
      url: `/api/local/${localId}/me/companies/order`,
      headers: editor.headers,
      payload: { ids: [id1] },
    });
    expect(orderRes.statusCode).toBe(200);

    for (let i = 0; i < 9; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: `/api/local/${localId}/me/companies`,
        headers: editor.headers,
        payload: { companyName: `추가 회사 ${i}` },
      });
      expect(res.statusCode).toBe(200);
      companyIds.push(res.json().company.id as string);
    }

    expectError(
      await app.inject({
        method: 'POST',
        url: `/api/local/${localId}/me/companies`,
        headers: editor.headers,
        payload: { companyName: '11번째' },
      }),
      400,
      'MEMBER_COMPANY_LIMIT',
    );

    const audits = await prisma.auditLog.findMany({
      where: { localId, actorUserId: editor.id, action: 'MEMBER_PROFILE_UPDATED' },
      orderBy: { createdAt: 'desc' },
      take: 3,
    });
    expect(audits.length).toBeGreaterThan(0);
    for (const row of audits) {
      expect(row.metaJson).toBeDefined();
      expect(row.metaJson).not.toContain('newmail@example.invalid');
      expect(row.metaJson).not.toContain('010');
      const parsed = JSON.parse(row.metaJson ?? '{}') as { fields?: string[] };
      expect(parsed.fields).toBeDefined();
      expect(parsed.fields?.every((f) => typeof f === 'string')).toBe(true);
    }

    const historyRes = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/me/profile/history`,
      headers: editor.headers,
    });
    expect(historyRes.statusCode).toBe(200);
    const items = historyRes.json().items as Array<{ fields: string[]; action: string }>;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.fields.every((f) => !f.includes('@')))).toBe(true);

    await prisma.localMembership.update({
      where: { id: editorMembershipId },
      data: { memberProfileId: null },
    });
  });

  it('HOME 주소 삭제 시 legacy homeAddress가 조회에 노출되지 않음', async () => {
    const profile = await createProfile();
    await linkProfile(editor.id, profile.id);

    await app.inject({
      method: 'PUT',
      url: `/api/local/${localId}/me/addresses/HOME`,
      headers: editor.headers,
      payload: { postalCode: '54321', roadAddress: '구조화 홈', detailAddress: '2층' },
    });

    await app.inject({
      method: 'DELETE',
      url: `/api/local/${localId}/me/addresses/HOME`,
      headers: editor.headers,
    });

    const cleared = await prisma.memberProfile.findUnique({
      where: { id: profile.id },
      select: { homeAddress: true },
    });
    expect(cleared?.homeAddress).toBeNull();

    const me = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/me/profile`,
      headers: editor.headers,
    });
    expect(me.statusCode).toBe(200);
    const home = me.json().profile.addresses.find((a: { kind: string }) => a.kind === 'HOME');
    expect(home?.legacyText).toBeNull();
    expect(home?.roadAddress).toBeNull();

    await prisma.localMembership.update({
      where: { id: editorMembershipId },
      data: { memberProfileId: null },
    });
  });

  it('WORK 주소 삭제 시 primary 사업체 legacy address가 조회에 노출되지 않음', async () => {
    const profile = await createProfile();
    await linkProfile(editor.id, profile.id);

    const companyRes = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/me/companies`,
      headers: editor.headers,
      payload: { companyName: '레거시 주소 회사', address: '옛 사업장 주소' },
    });
    const companyId = companyRes.json().company.id as string;
    companyIds.push(companyId);

    await app.inject({
      method: 'PUT',
      url: `/api/local/${localId}/me/addresses/WORK`,
      headers: editor.headers,
      payload: { postalCode: '11111', roadAddress: '구조화 직장' },
    });

    await app.inject({
      method: 'DELETE',
      url: `/api/local/${localId}/me/addresses/WORK`,
      headers: editor.headers,
    });

    const companyRow = await prisma.memberCompany.findUnique({
      where: { id: companyId },
      select: { address: true },
    });
    expect(companyRow?.address).toBeNull();

    const me = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/me/profile`,
      headers: editor.headers,
    });
    const work = me.json().profile.addresses.find((a: { kind: string }) => a.kind === 'WORK');
    expect(work?.legacyText).toBeNull();
    expect(work?.roadAddress).toBeNull();

    await prisma.localMembership.update({
      where: { id: editorMembershipId },
      data: { memberProfileId: null },
    });
  });

  it('사업체 정렬은 전체 ID 순열이어야 하며 중복 ID는 거부', async () => {
    const profile = await createProfile();
    await linkProfile(editor.id, profile.id);

    const a = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/me/companies`,
      headers: editor.headers,
      payload: { companyName: '순열 A' },
    });
    const b = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/me/companies`,
      headers: editor.headers,
      payload: { companyName: '순열 B' },
    });
    const idA = a.json().company.id as string;
    const idB = b.json().company.id as string;
    companyIds.push(idA, idB);

    expectError(
      await app.inject({
        method: 'PUT',
        url: `/api/local/${localId}/me/companies/order`,
        headers: editor.headers,
        payload: { ids: [idA, idA] },
      }),
      400,
      'MEMBER_COMPANY_ORDER_INVALID',
    );

    expectError(
      await app.inject({
        method: 'PUT',
        url: `/api/local/${localId}/me/companies/order`,
        headers: editor.headers,
        payload: { ids: [idA] },
      }),
      400,
      'MEMBER_COMPANY_ORDER_INVALID',
    );

    const ok = await app.inject({
      method: 'PUT',
      url: `/api/local/${localId}/me/companies/order`,
      headers: editor.headers,
      payload: { ids: [idB, idA] },
    });
    expect(ok.statusCode).toBe(200);

    await prisma.localMembership.update({
      where: { id: editorMembershipId },
      data: { memberProfileId: null },
    });
  });

  it('존재하지 않는 달력 날짜(예: 2025-02-31)는 프로필·가족 모두 거부', async () => {
    const profile = await createProfile();
    await linkProfile(editor.id, profile.id);

    expectError(
      await app.inject({
        method: 'PATCH',
        url: `/api/local/${localId}/me/profile`,
        headers: editor.headers,
        payload: { birthDate: '2025-02-31' },
      }),
      400,
      'INVALID_DATE',
    );

    expectError(
      await app.inject({
        method: 'POST',
        url: `/api/local/${localId}/me/families`,
        headers: editor.headers,
        payload: { relationship: 'CHILD', name: '잘못된 날짜', birthDate: '2025-02-31', consent: true },
      }),
      400,
      'INVALID_DATE',
    );

    await prisma.localMembership.update({
      where: { id: editorMembershipId },
      data: { memberProfileId: null },
    });
  });
});