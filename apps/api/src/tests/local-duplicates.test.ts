import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const profileIds: string[] = [];
const displayName = '가상 중복 탐지 회원';
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let admin: Account;
let otherAdmin: Account;
let member: Account;
type Account = Awaited<ReturnType<typeof signup>>;

const password = 'LocalFixturePassw0rd!';
const fixturePhone = () => `010003${randomInt(10000, 100000)}`;

async function signup(target = localId, phone = fixturePhone(), name = displayName) {
  const response = await app.inject({
    method: 'POST', url: '/api/gathering/auth/register',
    payload: {
      phone, name, localId: target, password,
      directoryConsent: true, birthDate: '1961-02-20', sex: 'MALE',
    },
  });
  expect(response.statusCode).toBe(200);
  const { user, tokens } = response.json();
  const id = user.id as string;
  userIds.push(id);
  return { id, phone, headers: { authorization: `Bearer ${tokens.accessToken}` } };
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 중복 탐지 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: { districtId, code, slug: code, name: `가상 중복 탐지 ${suffix}`, verificationState: 'CONFIRMED', serviceEnabled: true },
    });
    localIds.push(local.id);
  }
  [localId, otherLocalId] = localIds;
  admin = await signup();
  otherAdmin = await signup(otherLocalId);
  member = await signup();
  await prisma.localMembership.createMany({ data: [
    { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
    { userId: otherAdmin.id, localId: otherLocalId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
    { userId: member.id, localId, status: 'ACTIVE' },
  ] });
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const scopedLocal = { in: localIds };
    const memberProfileId = { in: profileIds };
    await prisma.$transaction([
      prisma.localMemberProfileLink.deleteMany({ where: { actedByUserId: userId, localId: scopedLocal } }),
      prisma.localMemberClassChange.deleteMany({ where: { changedByUserId: userId, localId: scopedLocal } }),
      prisma.auditLog.deleteMany({ where: { actorUserId: userId, localId: scopedLocal } }),
      prisma.localMembership.deleteMany({ where: { userId, localId: scopedLocal } }),
      prisma.memberPositionHistory.deleteMany({ where: { memberProfileId, localId: scopedLocal } }),
      prisma.memberProfile.deleteMany({ where: { id: memberProfileId, localId: scopedLocal } }),
      prisma.gatheringSession.deleteMany({ where: { userId } }),
      prisma.gatheringRecoveryCode.deleteMany({ where: { userId } }),
      prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: userId } }),
      prisma.gatheringLocalAffiliation.deleteMany({ where: { userId } }),
      prisma.gatheringProfile.deleteMany({ where: { userId } }),
      prisma.user.deleteMany({ where: { id: userId } }),
      prisma.local.deleteMany({ where: { id: scopedLocal } }),
      prisma.district.deleteMany({ where: { id: { in: districtId ? [districtId] : [] } } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
});

function call(method: 'GET' | 'POST', path: string, payload?: object, actor: Account | null = admin, target = localId) {
  return app.inject({ method, url: `/api/local/${target}/admin/${path}`, payload, headers: actor?.headers });
}

async function createProfile(overrides: Partial<{
  localId: string; name: string; memberNumber: string | null; phone: string | null;
  birthDate: Date; deletedAt: Date; status: 'SUSPENDED'; userId: string | null;
}> = {}) {
  const profile = await prisma.memberProfile.create({
    data: {
      localId, name: `수첩 ${fixture.slice(0, 6)}`, memberNumber: `DUP-${randomUUID().slice(0, 6)}`,
      phone: fixturePhone(), email: 'fixture-dup@example.invalid', birthDate: new Date('1961-02-20'),
      homeAddress: '가상 주소', currentPositionText: '가상 직책', profileImageFileId: randomUUID(),
      ...overrides,
    },
  });
  profileIds.push(profile.id);
  return profile;
}

function membershipFor(account: Account, target = localId) {
  return prisma.localMembership.findUniqueOrThrow({ where: { userId_localId: { userId: account.id, localId: target } } });
}

function evidence(memberProfileId: string) {
  return { memberProfileId, identityVerified: true, verificationNote: '가상 대면 확인' };
}

function expectError(response: { statusCode: number; json(): unknown }, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json()).toMatchObject({ error: { code } });
}

async function tableCounts() {
  const [profiles, memberships, links, audits] = await Promise.all([
    prisma.memberProfile.count({ where: { localId } }),
    prisma.localMembership.count({ where: { localId } }),
    prisma.localMemberProfileLink.count({ where: { localId } }),
    prisma.auditLog.count({ where: { localId } }),
  ]);
  return { profiles, memberships, links, audits };
}

function assertNoFullPhone(body: unknown) {
  const text = JSON.stringify(body);
  expect(text).not.toMatch(/010\d{8}/);
}

describe('로컬 중복 후보·연결 제안', () => {
  it('회원번호·전화·이름+생일 중복을 탐지하고 겹치는 그룹을 합친다', async () => {
    const sharedNumber = `SHARE-${fixture.slice(0, 4)}`;
    const sharedPhone = fixturePhone();
    const sharedName = `공유이름-${fixture.slice(0, 4)}`;
    const sharedBirth = new Date('1970-03-10');
    const a = await createProfile({ memberNumber: sharedNumber, phone: fixturePhone(), name: sharedName, birthDate: sharedBirth });
    const b = await createProfile({ memberNumber: sharedNumber, phone: sharedPhone, name: '다른이름', birthDate: new Date('1975-01-01') });
    const c = await createProfile({ memberNumber: `OTHER-${fixture.slice(0, 4)}`, phone: sharedPhone, name: sharedName, birthDate: sharedBirth });
    await createProfile({ localId: otherLocalId, memberNumber: sharedNumber, phone: sharedPhone, name: sharedName, birthDate: sharedBirth });

    const before = await tableCounts();
    const response = await call('GET', 'duplicate-candidates');
    expect(response.statusCode).toBe(200);
    const body = response.json() as { autoMerge: boolean; groups: Array<{ reasons: string[]; profiles: Array<{ memberProfileId: string }> }> };
    expect(body.autoMerge).toBe(false);
    assertNoFullPhone(body);
    const group = body.groups.find((g) => g.profiles.some((p) => p.memberProfileId === a.id));
    expect(group).toBeDefined();
    expect(group!.reasons).toEqual(expect.arrayContaining(['memberNumber', 'phone', 'nameBirth']));
    expect(group!.profiles.map((p) => p.memberProfileId).sort()).toEqual([a.id, b.id, c.id].sort());
    expect((await tableCounts())).toEqual(before);
  });

  it('마스킹·권한·다른 로컬 격리·비관리자 거부를 검증한다', async () => {
    const phone = fixturePhone();
    const profile = await createProfile({ phone });
    await createProfile({ phone, name: `마스크-${fixture.slice(0, 4)}` });
    const dup = await call('GET', 'duplicate-candidates');
    expect(dup.statusCode).toBe(200);
    assertNoFullPhone(dup.json());
    const items = (dup.json() as { groups: Array<{ profiles: Array<{ phoneMasked: string }> }> }).groups
      .flatMap((g) => g.profiles);
    for (const row of items) {
      if (row.phoneMasked) expect(row.phoneMasked).toMatch(/^\*\*\*\*\d{4}$/);
    }
    expectError(await call('GET', 'duplicate-candidates', undefined, member), 403, 'LOCAL_FORBIDDEN');
    expectError(await call('GET', 'duplicate-candidates', undefined, null), 401, 'UNAUTHORIZED');
    expect((await call('GET', 'duplicate-candidates', undefined, otherAdmin, otherLocalId)).json()).toEqual({ autoMerge: false, groups: [] });
    const foreignOnly = await createProfile({ localId: otherLocalId, phone, memberNumber: `FOR-${fixture.slice(0, 4)}` });
    await createProfile({ localId: otherLocalId, phone, memberNumber: `FOR-${fixture.slice(0, 4)}` });
    const ids = (await call('GET', 'duplicate-candidates')).json().groups
      .flatMap((g: { profiles: Array<{ memberProfileId: string }> }) => g.profiles)
      .map((p: { memberProfileId: string }) => p.memberProfileId);
    expect(ids).not.toContain(foreignOnly.id);
    expect(ids).toContain(profile.id);
  });

  it('미연결 멤버십에 연결 제안을 순위·신뢰도로 반환하고 이미 연결·삭제 프로필은 제외한다', async () => {
    const phone = fixturePhone();
    const name = `제안대상-${fixture.slice(0, 5)}`;
    await prisma.user.update({ where: { id: member.id }, data: { phone } });
    await prisma.gatheringProfile.update({ where: { userId: member.id }, data: { displayName: name } });
    const match = await createProfile({ phone, name, memberNumber: `SUG-${fixture.slice(0, 4)}` });
    await createProfile({ phone: fixturePhone(), name });
    await createProfile({ phone, name, deletedAt: new Date() });
    const linkedUser = await signup(localId, fixturePhone(), '이미연결');
    const linkedMembership = await prisma.localMembership.create({
      data: { localId, userId: linkedUser.id, status: 'ACTIVE' },
    });
    const linkedProfile = await createProfile({ phone: fixturePhone(), name: '연결됨' });
    await prisma.localMembership.update({ where: { id: linkedMembership.id }, data: { memberProfileId: linkedProfile.id } });
    await prisma.memberProfile.update({ where: { id: linkedProfile.id }, data: { userId: linkedUser.id } });

    const unlinked = await membershipFor(member);
    const before = await tableCounts();
    const response = await call('GET', `members/${unlinked.id}/profile-link-suggestions`);
    expect(response.statusCode).toBe(200);
    const body = response.json() as { requiresAdminConfirmation: boolean; items: Array<{ memberProfileId: string; confidence: string; reasons: string[] }> };
    expect(body.requiresAdminConfirmation).toBe(true);
    assertNoFullPhone(body);
    expect(body.items[0]).toMatchObject({ memberProfileId: match.id, confidence: 'HIGH', reasons: expect.arrayContaining(['phone', 'name']) });
    expect(body.items.map((i) => i.memberProfileId)).not.toContain(linkedProfile.id);
    expect((await tableCounts())).toEqual(before);

    const foreign = await membershipFor(otherAdmin, otherLocalId);
    expectError(await call('GET', `members/${foreign.id}/profile-link-suggestions`), 404, 'LOCAL_MEMBERSHIP_NOT_FOUND');
    expectError(await call('GET', `members/${linkedMembership.id}/profile-link-suggestions`), 409, 'LOCAL_MEMBERSHIP_ALREADY_LINKED');
    expectError(await call('GET', `members/${unlinked.id}/profile-link-suggestions`, undefined, member), 403, 'LOCAL_FORBIDDEN');
  });

  it('미연결 멤버십 목록을 페이지네이션하고 제안 수를 담는다', async () => {
    const phone = fixturePhone();
    const label = `목록-${fixture.slice(0, 4)}`;
    const target = await signup(localId, phone, label);
    const targetMembership = await prisma.localMembership.create({
      data: { localId, userId: target.id, status: 'ACTIVE' },
    });
    await prisma.gatheringProfile.update({ where: { userId: target.id }, data: { displayName: label } });
    await createProfile({ phone, name: label });
    const first = await call('GET', 'unlinked-memberships?limit=1');
    expect(first.statusCode).toBe(200);
    const page1 = first.json() as { items: Array<{ membershipId: string; suggestionCount: number; phoneMasked: string | null }>; nextCursor: string | null };
    assertNoFullPhone(page1);
    expect(page1.items).toHaveLength(1);
    if (page1.items[0].phoneMasked) expect(page1.items[0].phoneMasked).toMatch(/^\*\*\*\*\d{4}$/);

    const full = await call('GET', 'unlinked-memberships?limit=50');
    const matched = (full.json() as { items: Array<{ membershipId: string; suggestionCount: number }> }).items
      .find((i) => i.membershipId === targetMembership.id);
    expect(matched?.suggestionCount).toBeGreaterThan(0);

    const allIds = (full.json() as { items: Array<{ membershipId: string }> }).items.map((i) => i.membershipId);
    const paged: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < allIds.length + 2; guard += 1) {
      const res = await call('GET', `unlinked-memberships?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      expect(res.statusCode).toBe(200);
      const body = res.json() as { items: Array<{ membershipId: string }>; nextCursor: string | null };
      paged.push(...body.items.map((i) => i.membershipId));
      cursor = body.nextCursor;
      if (!cursor) break;
    }
    expect(paged).toEqual(allIds);
    expect((await call('GET', 'unlinked-memberships?limit=0')).statusCode).toBe(400);
    expectError(await call('GET', 'unlinked-memberships', undefined, member), 403, 'LOCAL_FORBIDDEN');
  });

  it('기존 profile-link POST만 연결하며 확인 필드 없으면 400, 감사는 한 번만 기록한다', async () => {
    const phone = fixturePhone();
    const name = `연결확인-${fixture.slice(0, 4)}`;
    await prisma.gatheringProfile.update({ where: { userId: member.id }, data: { displayName: name } });
    const profile = await createProfile({ phone, name });
    const membership = await membershipFor(member);
    const linkPath = `members/${membership.id}/profile-link`;
    const linksBefore = await prisma.localMemberProfileLink.count({ where: { localId, membershipId: membership.id } });
    const auditsBefore = await prisma.auditLog.count({ where: { localId, targetId: membership.id } });

    expect((await call('POST', linkPath, { memberProfileId: profile.id })).statusCode).toBe(400);
    const linked = await call('POST', linkPath, evidence(profile.id));
    expect(linked.statusCode).toBe(200);
    expect((await membershipFor(member)).memberProfileId).toBe(profile.id);
    expect(await prisma.localMemberProfileLink.count({ where: { localId, membershipId: membership.id } })).toBe(linksBefore + 1);
    expect(await prisma.auditLog.count({ where: { localId, targetId: membership.id } })).toBe(auditsBefore + 1);

    const sugg = await call('GET', `members/${membership.id}/profile-link-suggestions`);
    expectError(sugg, 409, 'LOCAL_MEMBERSHIP_ALREADY_LINKED');
  });
});