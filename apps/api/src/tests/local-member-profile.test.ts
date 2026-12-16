import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const profileIds: string[] = [];
const familyIds: string[] = [];
const name = '가상 프로필 조회 회원';
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let viewer: Account;
let viewerMembershipId: string;
let admin: Account;
let pending: Account;
let otherLocalMember: Account;
type Account = Awaited<ReturnType<typeof signup>>;

const password = 'LocalFixturePassw0rd!';
const fixturePhone = () => `010003${randomInt(10000, 100000)}`;

async function signup(target = localId, phone = fixturePhone()) {
  const response = await app.inject({
    method: 'POST', url: '/api/gathering/auth/register',
    payload: {
      phone, name, localId: target, password,
      directoryConsent: true, birthDate: '1985-06-01', sex: 'MALE',
    },
  });
  expect(response.statusCode).toBe(200);
  const { user, tokens } = response.json();
  const id = user.id as string;
  userIds.push(id);
  return { id, phone, headers: { authorization: `Bearer ${tokens.accessToken}` } };
}

async function createProfile(data: {
  phone?: string;
  email?: string;
  spouseName?: string;
  homePhone?: string;
  homeFax?: string;
  weddingAnniversary?: Date;
}) {
  const profile = await prisma.memberProfile.create({
    data: {
      localId,
      name: `가상 수첩 ${fixture}`,
      memberNumber: `P2-${fixture}`,
      phone: data.phone ?? '01000001234',
      email: data.email ?? 'member@example.invalid',
      birthDate: new Date('1985-06-01'),
      homeAddress: '예시로 1',
      spouseName: data.spouseName ?? '가상 배우자',
      homePhone: data.homePhone ?? '0211112222',
      homeFax: data.homeFax ?? '0211113333',
      weddingAnniversary: data.weddingAnniversary ?? new Date('2010-05-01'),
      helpOffer: '가상 도움',
      helpWanted: '가상 요청',
    },
  });
  profileIds.push(profile.id);
  return profile;
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 프로필 조회 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: { districtId, code, slug: code, name: `가상 프로필 조회 ${suffix}`, verificationState: 'CONFIRMED', serviceEnabled: true },
    });
    localIds.push(local.id);
  }
  [localId, otherLocalId] = localIds;
  viewer = await signup();
  admin = await signup();
  pending = await signup();
  otherLocalMember = await signup(otherLocalId);

  const viewerMembership = await prisma.localMembership.create({
    data: { userId: viewer.id, localId, status: 'ACTIVE' },
  });
  viewerMembershipId = viewerMembership.id;
  await prisma.localMembership.createMany({
    data: [
      { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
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
      prisma.auditLog.deleteMany({ where: { actorUserId: userId, localId: localIdIn } }),
      prisma.privacySetting.deleteMany({ where: { memberProfileId, localId: localIdIn } }),
      prisma.memberFamily.deleteMany({ where: { id: { in: familyIds } } }),
      prisma.memberAddress.deleteMany({ where: { memberProfileId, localId: localIdIn } }),
      prisma.memberCompany.deleteMany({ where: { memberProfileId, localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { userId, localId: localIdIn } }),
      prisma.memberProfile.deleteMany({ where: { id: memberProfileId } }),
      prisma.privacySetting.deleteMany({ where: { localId: localIdIn } }),
      prisma.memberProfile.deleteMany({ where: { localId: localIdIn } }),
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

describe('로컬 회원 프로필 조회·공개범위', () => {
  it('다른 로컬 멤버는 403, PENDING은 403, 개인정보·가족·ADMINS·본인·기념일·미연결·privacy 검증', async () => {
    const target = await createProfile({});
    await prisma.localMembership.update({
      where: { id: viewerMembershipId },
      data: { memberProfileId: target.id },
    });

    const child = await prisma.memberFamily.create({
      data: {
        localId,
        memberProfileId: target.id,
        relationship: 'CHILD',
        name: '가상 자녀',
        sortOrder: 0,
      },
    });
    familyIds.push(child.id);
    const deletedChild = await prisma.memberFamily.create({
      data: {
        localId,
        memberProfileId: target.id,
        relationship: 'CHILD',
        name: '삭제 자녀',
        deletedAt: new Date(),
      },
    });
    familyIds.push(deletedChild.id);

    await prisma.memberCompany.create({
      data: {
        localId,
        memberProfileId: target.id,
        companyName: '가상 회사',
        position: '가상 직책',
        phone: '0222223333',
        isPrimary: true,
      },
    });

    await prisma.privacySetting.createMany({
      data: [
        { localId, memberProfileId: target.id, fieldKey: 'phone', visibility: 'PRIVATE' },
        { localId, memberProfileId: target.id, fieldKey: 'companyContact', visibility: 'ADMINS' },
      ],
    });

    const subject = await signup();
    const subjectMembership = await prisma.localMembership.create({
      data: { userId: subject.id, localId, status: 'ACTIVE' },
    });

    expectError(
      await app.inject({
        method: 'GET',
        url: `/api/local/${otherLocalId}/members/${target.id}`,
        headers: viewer.headers,
      }),
      403,
      'LOCAL_NOT_MEMBER',
    );

    expectError(
      await app.inject({
        method: 'GET',
        url: `/api/local/${localId}/members/${target.id}`,
        headers: pending.headers,
      }),
      403,
      'LOCAL_PENDING',
    );

    const peerRes = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/members/${target.id}`,
      headers: subject.headers,
    });
    expect(peerRes.statusCode).toBe(200);
    const peer = peerRes.json();
    expect(peer.phone).toBeNull();
    const peerPrimary = peer.companies.find((c: { isPrimary: boolean }) => c.isPrimary);
    expect(peerPrimary?.phone).toBeNull();
    expect(peer.families).toEqual([]);
    expect(peer.weddingAnniversary).toBeUndefined();
    expect(peer.families.every((f: { name: string }) => f.name !== '삭제 자녀')).toBe(true);

    const adminRes = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/members/${target.id}`,
      headers: admin.headers,
    });
    expect(adminRes.statusCode).toBe(200);
    const adminView = adminRes.json();
    const primary = adminView.companies.find((c: { isPrimary: boolean }) => c.isPrimary);
    expect(primary?.phone).toBe('0222223333');

    const selfRes = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/members/${target.id}`,
      headers: viewer.headers,
    });
    expect(selfRes.statusCode).toBe(200);
    expect(selfRes.json().phone).toBe('01000001234');
    expect(selfRes.json().families).toHaveLength(1);

    const meRes = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/me/profile`,
      headers: viewer.headers,
    });
    expect(meRes.statusCode).toBe(200);
    const me = meRes.json();
    expect(me.profile.phone).toBe('01000001234');
    const familyDefault = me.privacySettings.find((s: { fieldKey: string }) => s.fieldKey === 'family');
    expect(familyDefault?.visibility).toBe('PRIVATE');

    await prisma.localMembership.update({
      where: { id: subjectMembership.id },
      data: { memberProfileId: null },
    });
    // 승인됐지만 프로필이 없는 회원은 내 정보를 열 때 본인 프로필이 만들어져 연결된다.
    const healed = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/me/profile`,
      headers: subject.headers,
    });
    expect(healed.statusCode, healed.body).toBe(200);
    const healedMembership = await prisma.localMembership.findUniqueOrThrow({
      where: { id: subjectMembership.id },
    });
    expect(healedMembership.memberProfileId).not.toBeNull();
    expect(
      await prisma.memberProfile.findUniqueOrThrow({
        where: { id: healedMembership.memberProfileId! },
      }),
    ).toMatchObject({ localId, userId: subject.id, status: 'ACTIVE', weddingAnniversary: null });

    expectError(
      await app.inject({
        method: 'PUT',
        url: `/api/local/${localId}/me/privacy`,
        headers: viewer.headers,
        payload: { fields: { notAField: 'PRIVATE' } },
      }),
      400,
      'LOCAL_PRIVACY_INVALID_FIELD',
    );

    const privacyRes = await app.inject({
      method: 'PUT',
      url: `/api/local/${localId}/me/privacy`,
      headers: viewer.headers,
      payload: { fields: { email: 'ADMINS' } },
    });
    expect(privacyRes.statusCode).toBe(200);
    const audit = await prisma.auditLog.findFirst({
      where: { localId, actorUserId: viewer.id, action: 'LOCAL_PRIVACY_UPDATED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit?.metaJson).toBe(JSON.stringify({ fieldKeys: ['email'] }));
  });
});