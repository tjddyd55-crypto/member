import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { encodeMemberSearchCursor } from '../modules/local/member-search.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const profileIds: string[] = [];
const companyIds: string[] = [];
const membershipIds: string[] = [];
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let viewer: Account;
let pending: Account;
let otherLocalMember: Account;
type Account = Awaited<ReturnType<typeof signup>>;

const password = 'LocalSearchPassw0rd!';
const fixturePhone = () => `010004${randomInt(10000, 100000)}`;

async function signup(target = localId, phone = fixturePhone()) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '가상 검색 테스터',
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

async function createSearchProfile(input: {
  name: string;
  position?: string;
  memberClass?: 'YB' | 'OB';
  linkUserId?: string;
  company?: {
    companyName: string;
    industry?: string;
    services?: string;
    businessField?: string;
    position?: string;
  };
  helpOffer?: string;
  helpWanted?: string;
  profileImageFileId?: string;
  localTarget?: string;
  privacyCompanyPrivate?: boolean;
}) {
  const targetLocal = input.localTarget ?? localId;
  const profile = await prisma.memberProfile.create({
    data: {
      localId: targetLocal,
      name: input.name,
      memberNumber: `S-${randomUUID().slice(0, 8)}`,
      currentPositionText: input.position ?? null,
      helpOffer: input.helpOffer ?? null,
      helpWanted: input.helpWanted ?? null,
      profileImageFileId: input.profileImageFileId ?? null,
    },
  });
  profileIds.push(profile.id);

  let membershipId: string | undefined;
  if (input.linkUserId || input.memberClass) {
    const membership = await prisma.localMembership.create({
      data: {
        userId: input.linkUserId ?? (await signup()).id,
        localId: targetLocal,
        status: 'ACTIVE',
        memberClass: input.memberClass ?? 'YB',
        memberProfileId: profile.id,
      },
    });
    membershipId = membership.id;
    membershipIds.push(membership.id);
  }

  if (input.company) {
    const company = await prisma.memberCompany.create({
      data: {
        localId: targetLocal,
        memberProfileId: profile.id,
        companyName: input.company.companyName,
        industry: input.company.industry,
        services: input.company.services,
        businessField: input.company.businessField,
        position: input.company.position,
        isPrimary: true,
      },
    });
    companyIds.push(company.id);
  }

  if (input.privacyCompanyPrivate) {
    await prisma.privacySetting.create({
      data: {
        localId: targetLocal,
        memberProfileId: profile.id,
        fieldKey: 'companyName',
        visibility: 'PRIVATE',
      },
    });
  }

  return { profile, membershipId };
}

function searchUrl(params: Record<string, string>, targetLocal = localId) {
  const qs = new URLSearchParams(params).toString();
  return `/api/local/${targetLocal}/members?${qs}`;
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (
    await prisma.district.create({
      data: { code: fixture, name: '가상 회원검색 지구' },
    })
  ).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 회원검색 ${suffix}`,
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    });
    localIds.push(local.id);
  }
  [localId, otherLocalId] = localIds;
  viewer = await signup();
  pending = await signup();
  otherLocalMember = await signup(otherLocalId);

  const viewerMembership = await prisma.localMembership.create({
    data: { userId: viewer.id, localId, status: 'ACTIVE' },
  });
  membershipIds.push(viewerMembership.id);

  await prisma.localMembership.createMany({
    data: [
      { userId: pending.id, localId, status: 'PENDING' },
      { userId: otherLocalMember.id, localId: otherLocalId, status: 'ACTIVE' },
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
      prisma.privacySetting.deleteMany({ where: { memberProfileId, localId: localIdIn } }),
      prisma.memberCompany.deleteMany({ where: { id: { in: companyIds } } }),
      prisma.localMembership.deleteMany({ where: { id: { in: membershipIds } } }),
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

function expectError(response: { statusCode: number; json(): unknown }, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json()).toMatchObject({ error: { code } });
}

describe('로컬 회원 검색 API', () => {
  it('로컬 범위·권한·필드·분류·공개범위·페이지·검증', async () => {
    await createSearchProfile({
      name: '테스트회원A',
      position: '역대회장후보',
      memberClass: 'YB',
      company: {
        companyName: '가상컴퍼니알파',
        industry: '소프트웨어제조',
        services: '클라우드구축',
        businessField: '디지털전환',
        position: '대표이사',
      },
      profileImageFileId: 'crop-file-a',
    });
    const obProfile = await createSearchProfile({
      name: '테스트회원B',
      position: '감사',
      memberClass: 'OB',
      company: {
        companyName: '가상컴퍼니베타',
        industry: '유통',
        services: '물류컨설팅',
        businessField: '유통물류',
      },
    });
    const hidden = await createSearchProfile({
      name: '테스트회원C',
      position: '임원',
      memberClass: 'YB',
      company: {
        companyName: '비공개회사델타',
        industry: '금융',
        services: '자산관리',
        businessField: '핀테크',
      },
      privacyCompanyPrivate: true,
    });
    await createSearchProfile({
      name: '테스트회원D',
      memberClass: 'YB',
      helpOffer: '마케팅자문',
      helpWanted: '공정거래법',
      localTarget: otherLocalId,
    });

    expectError(
      await app.inject({
        method: 'GET',
        url: searchUrl({ q: '테스트' }, otherLocalId),
        headers: viewer.headers,
      }),
      403,
      'LOCAL_NOT_MEMBER',
    );

    expectError(
      await app.inject({
        method: 'GET',
        url: searchUrl({ q: '테스트' }),
        headers: pending.headers,
      }),
      403,
      'LOCAL_PENDING',
    );

    const byName = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '테스트', field: 'name' }),
      headers: viewer.headers,
    });
    expect(byName.statusCode).toBe(200);
    const nameItems = byName.json().items as Array<{ name: string }>;
    expect(nameItems.map((i) => i.name)).toEqual(
      expect.arrayContaining(['테스트회원A', '테스트회원B', '테스트회원C']),
    );
    expect(nameItems.every((i) => i.name !== '테스트회원D')).toBe(true);

    const ybOnly = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '테스트', class: 'YB' }),
      headers: viewer.headers,
    });
    expect(ybOnly.statusCode).toBe(200);
    const ybNames = (ybOnly.json().items as Array<{ name: string; memberClass: string }>).map((i) => i.name);
    expect(ybNames).toContain('테스트회원A');
    expect(ybNames).toContain('테스트회원C');
    expect(ybNames).not.toContain('테스트회원B');

    const obOnly = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '테스트회원B', class: 'OB', field: 'name' }),
      headers: viewer.headers,
    });
    expect(obOnly.statusCode).toBe(200);
    expect(obOnly.json().items).toHaveLength(1);
    expect(obOnly.json().items[0].memberClass).toBe('OB');

    const companyHit = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '가상컴퍼니알파', field: 'company' }),
      headers: viewer.headers,
    });
    expect(companyHit.statusCode).toBe(200);
    expect(companyHit.json().items).toHaveLength(1);
    expect(companyHit.json().items[0].primaryCompany?.name).toBe('가상컴퍼니알파');

    const industryHit = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '유통', field: 'industry' }),
      headers: viewer.headers,
    });
    expect(industryHit.statusCode).toBe(200);
    expect(industryHit.json().items[0].name).toBe('테스트회원B');

    const serviceHit = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '클라우드', field: 'service' }),
      headers: viewer.headers,
    });
    expect(serviceHit.statusCode).toBe(200);
    expect(serviceHit.json().items[0].name).toBe('테스트회원A');

    const areaHit = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '디지털', field: 'area' }),
      headers: viewer.headers,
    });
    expect(areaHit.statusCode).toBe(200);
    expect(areaHit.json().items[0].name).toBe('테스트회원A');

    const positionHit = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '감사', field: 'position' }),
      headers: viewer.headers,
    });
    expect(positionHit.statusCode).toBe(200);
    expect(positionHit.json().items[0].name).toBe('테스트회원B');

    const hiddenCompanySearch = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '비공개회사델타', field: 'company' }),
      headers: viewer.headers,
    });
    expect(hiddenCompanySearch.statusCode).toBe(200);
    expect(hiddenCompanySearch.json().items).toHaveLength(0);

    const hiddenIndustrySearch = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '금융', field: 'industry' }),
      headers: viewer.headers,
    });
    expect(hiddenIndustrySearch.json().items).toHaveLength(0);

    const hiddenList = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '테스트회원C', field: 'name' }),
      headers: viewer.headers,
    });
    const hiddenItem = hiddenList.json().items[0];
    expect(hiddenItem.primaryCompany).toBeNull();

    const page1 = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '테스트', field: 'name', limit: '2' }),
      headers: viewer.headers,
    });
    expect(page1.statusCode).toBe(200);
    const page1Body = page1.json();
    expect(page1Body.items).toHaveLength(2);
    expect(page1Body.nextCursor).toBeTruthy();

    const page2 = await app.inject({
      method: 'GET',
      url: searchUrl({
        q: '테스트',
        field: 'name',
        limit: '2',
        cursor: page1Body.nextCursor,
      }),
      headers: viewer.headers,
    });
    expect(page2.statusCode).toBe(200);
    const page2Body = page2.json();
    expect(page2Body.items.length).toBeGreaterThanOrEqual(1);
    const ids = [...page1Body.items, ...page2Body.items].map((i: { id: string }) => i.id);
    expect(new Set(ids).size).toBe(ids.length);

    expectError(
      await app.inject({
        method: 'GET',
        url: searchUrl({ q: '' }),
        headers: viewer.headers,
      }),
      400,
      'LOCAL_MEMBER_SEARCH_INVALID',
    );

    expectError(
      await app.inject({
        method: 'GET',
        url: searchUrl({ q: 'x'.repeat(51) }),
        headers: viewer.headers,
      }),
      400,
      'LOCAL_MEMBER_SEARCH_INVALID',
    );

    expectError(
      await app.inject({
        method: 'GET',
        url: searchUrl({ q: '테스트', cursor: 'not-a-cursor' }),
        headers: viewer.headers,
      }),
      400,
      'LOCAL_MEMBER_SEARCH_INVALID',
    );

    const obRow = await prisma.memberProfile.findUnique({
      where: { id: obProfile.profile.id },
      select: { name: true },
    });
    const badCursor = encodeMemberSearchCursor({ name: obRow!.name, id: 'missing-id' });
    const afterBad = await app.inject({
      method: 'GET',
      url: searchUrl({ q: '테스트', cursor: badCursor, limit: '1' }),
      headers: viewer.headers,
    });
    expect(afterBad.statusCode).toBe(200);
    expect(afterBad.json().items).toHaveLength(1);
  });
});