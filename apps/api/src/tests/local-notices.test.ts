import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const userIds: string[] = [];
const profileIds: string[] = [];

let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let admin: Account;
let yb: Account;
let ob: Account;
let outsider: Account;

type Account = { id: string; headers: { authorization: string } };

async function signup(target: string): Promise<Account> {
  const phone = '010006' + String(randomInt(10000, 100000));
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '가상 공지 회원',
      localId: target,
      password: 'LocalFixturePassw0rd!',
      directoryConsent: true,
      birthDate: '1985-06-01',
      sex: 'MALE',
    },
  });
  expect(response.statusCode).toBe(200);
  const { user, tokens } = response.json();
  userIds.push(user.id as string);
  return { id: user.id as string, headers: { authorization: 'Bearer ' + tokens.accessToken } };
}

async function join(account: Account, target: string, role: 'LOCAL_ADMIN' | 'MEMBER', memberClass?: 'YB' | 'OB') {
  let memberProfileId: string | undefined;
  if (memberClass) {
    const profile = await prisma.memberProfile.create({
      data: { localId: target, name: '가상 공지 프로필', memberClass },
      select: { id: true },
    });
    profileIds.push(profile.id);
    memberProfileId = profile.id;
  }
  await prisma.localMembership.create({
    data: { userId: account.id, localId: target, role, status: 'ACTIVE', memberProfileId },
  });
}

function call(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, actor: Account, payload?: object, target = localId) {
  return app.inject({ method, url: '/api/local/' + target + '/notices' + path, payload, headers: actor.headers });
}

async function createNotice(payload: object) {
  const res = await call('POST', '', admin, payload);
  expect(res.statusCode).toBe(200);
  return res.json().notice.id as string;
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 공지 지구' } })).id;
  const mk = async (suffix: string) => {
    const code = fixture + suffix;
    return (
      await prisma.local.create({
        data: { districtId: districtId!, code, slug: code, name: '가상 공지 로컬', verificationState: 'CONFIRMED', serviceEnabled: true },
      })
    ).id;
  };
  localId = await mk('-a');
  otherLocalId = await mk('-b');
  admin = await signup(localId);
  yb = await signup(localId);
  ob = await signup(localId);
  outsider = await signup(otherLocalId);
  await join(admin, localId, 'LOCAL_ADMIN');
  await join(yb, localId, 'MEMBER', 'YB');
  await join(ob, localId, 'MEMBER', 'OB');
  await join(outsider, otherLocalId, 'LOCAL_ADMIN');
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: [localId, otherLocalId] };
    await prisma.$transaction([
      prisma.notice.deleteMany({ where: { localId: localIdIn } }),
      prisma.auditLog.deleteMany({ where: { localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { userId } }),
      prisma.memberProfile.deleteMany({ where: { localId: localIdIn } }),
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

describe('P6-04 로컬 공지', () => {
  let allId: string;
  let ybId: string;
  let obId: string;
  let draftId: string;

  it('관리자가 공지를 만들고 게시한다', async () => {
    allId = await createNotice({ title: '가상 전체 공지', body: '가상 본문' });
    ybId = await createNotice({ title: '가상 현역 공지', audience: 'YB', pinned: true });
    obId = await createNotice({ title: '가상 특우 공지', audience: 'OB' });
    draftId = await createNotice({ title: '가상 초안 공지' });
    for (const id of [allId, ybId, obId]) {
      const res = await call('POST', '/' + id + '/publish', admin, {});
      expect(res.statusCode).toBe(200);
      expect(res.json().notice.status).toBe('PUBLISHED');
      expect(res.json().notice.publishedAt).toBeTruthy();
    }
  });

  it('회원은 공지를 작성할 수 없다', async () => {
    const res = await call('POST', '', yb, { title: '가상 무단 공지' });
    expect(res.statusCode).toBe(403);
  });

  it('현역 회원은 게시된 전체·현역 공지만 보고 초안은 못 본다', async () => {
    const res = await call('GET', '', yb);
    expect(res.statusCode).toBe(200);
    const ids = (res.json().items as { id: string }[]).map((n) => n.id);
    expect(ids).toContain(allId);
    expect(ids).toContain(ybId);
    expect(ids).not.toContain(obId);
    expect(ids).not.toContain(draftId);
    expect(ids[0]).toBe(ybId);
    expect(res.json().canManage).toBe(false);
    expect((await call('GET', '/' + draftId, yb)).statusCode).toBe(404);
    expect((await call('GET', '/' + obId, yb)).statusCode).toBe(404);
  });

  it('특우 회원은 현역 대상 공지를 못 본다', async () => {
    const ids = ((await call('GET', '', ob)).json().items as { id: string }[]).map((n) => n.id);
    expect(ids).toContain(obId);
    expect(ids).not.toContain(ybId);
  });

  it('관리자는 초안 포함 전체를 본다', async () => {
    const res = await call('GET', '?status=DRAFT', admin);
    const ids = (res.json().items as { id: string }[]).map((n) => n.id);
    expect(ids).toEqual([draftId]);
    expect(res.json().canManage).toBe(true);
  });

  it('게시 취소하면 회원 목록에서 빠지고, 삭제하면 관리자에게도 안 보인다', async () => {
    expect((await call('POST', '/' + allId + '/unpublish', admin, {})).statusCode).toBe(200);
    let ids = ((await call('GET', '', yb)).json().items as { id: string }[]).map((n) => n.id);
    expect(ids).not.toContain(allId);
    expect((await call('PATCH', '/' + draftId, admin, { title: '가상 초안 수정' })).json().notice.title).toBe('가상 초안 수정');
    expect((await call('DELETE', '/' + draftId, admin)).statusCode).toBe(200);
    ids = ((await call('GET', '', admin)).json().items as { id: string }[]).map((n) => n.id);
    expect(ids).not.toContain(draftId);
  });

  it('다른 로컬 관리자는 접근할 수 없다', async () => {
    expect((await call('GET', '', outsider)).statusCode).toBe(403);
    expect((await call('GET', '/' + ybId, outsider)).statusCode).toBe(403);
  });
});
