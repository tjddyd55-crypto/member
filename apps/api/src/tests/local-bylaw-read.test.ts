import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];

let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let admin: Account;
let member: Account;
let outsider: Account;
let otherLocalId: string;

type Account = Awaited<ReturnType<typeof signup>>;

async function signup(target: string) {
  const phone = '010005' + String(randomInt(10000, 100000));
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '가상 정관 회원',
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

function call(method: 'GET' | 'POST', url: string, payload?: object, actor: Account | null = admin) {
  return app.inject({ method, url, payload, headers: actor?.headers });
}

const docs = (path: string) => '/api/local/' + localId + '/documents' + path;

async function addArticle(documentId: string, versionId: string, data: object) {
  const res = await call('POST', docs('/' + documentId + '/versions/' + versionId + '/articles'), data);
  expect(res.statusCode).toBe(200);
  const body = res.json();
  return (body.article?.id ?? body.id) as string;
}

async function makeBylaw(organization: 'ACTIVE' | 'OB', publish: boolean) {
  const created = await call('POST', docs(''), { organization, kind: 'BYLAW', title: '가상 ' + organization + ' 정관' });
  expect(created.statusCode).toBe(200);
  const documentId = created.json().document.id as string;
  const ver = await call('POST', docs('/' + documentId + '/versions'), { version: '가상-1' });
  expect(ver.statusCode).toBe(200);
  const versionId = ver.json().version.id as string;
  const chapterId = await addArticle(documentId, versionId, { nodeKind: 'CHAPTER', chapter: '1', title: '가상 총칙' });
  const articleId = await addArticle(documentId, versionId, {
    parentId: chapterId,
    nodeKind: 'ARTICLE',
    articleNo: '1',
    title: '가상 목적',
  });
  await addArticle(documentId, versionId, {
    parentId: articleId,
    nodeKind: 'PARAGRAPH',
    body: organization === 'ACTIVE' ? '가상 현역 본문 낱말' : '가상 특우 본문 낱말',
  });
  const article2 = await addArticle(documentId, versionId, {
    parentId: chapterId,
    nodeKind: 'ARTICLE',
    articleNo: '2',
    title: '가상 명칭',
  });
  await addArticle(documentId, versionId, { parentId: article2, nodeKind: 'PARAGRAPH', body: '가상 둘째 본문' });
  if (publish) {
    expect((await call('POST', docs('/' + documentId + '/versions/' + versionId + '/current'), {})).statusCode).toBe(200);
    expect((await call('POST', docs('/' + documentId + '/versions/' + versionId + '/publish'), {})).statusCode).toBe(200);
  }
  return { documentId, versionId };
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 정관 지구' } })).id;
  const mk = async (suffix: string) => {
    const code = fixture + suffix;
    return (
      await prisma.local.create({
        data: { districtId: districtId!, code, slug: code, name: '가상 정관 로컬', verificationState: 'CONFIRMED', serviceEnabled: true },
      })
    ).id;
  };
  localId = await mk('-a');
  otherLocalId = await mk('-b');
  localIds.push(localId, otherLocalId);
  admin = await signup(localId);
  member = await signup(localId);
  outsider = await signup(otherLocalId);
  await prisma.localMembership.createMany({
    data: [
      { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
      { userId: member.id, localId, status: 'ACTIVE' },
      { userId: outsider.id, localId: otherLocalId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
    ],
  });
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: localIds };
    await prisma.$transaction([
      prisma.documentEffectiveDate.deleteMany({ where: { localId: localIdIn } }),
      prisma.documentArticle.deleteMany({ where: { localId: localIdIn } }),
      prisma.documentVersion.deleteMany({ where: { localId: localIdIn } }),
      prisma.document.deleteMany({ where: { localId: localIdIn } }),
      prisma.auditLog.deleteMany({ where: { localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { userId } }),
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

describe('P6-03 전자 정관 열람·조항 검색', () => {
  const current = (org: string, actor: Account = member, target = localId) =>
    call('GET', '/api/local/' + target + '/bylaws/current?organization=' + org, undefined, actor);
  const search = (org: string, q: string, actor: Account = member) =>
    call('GET', '/api/local/' + localId + '/bylaws/search?organization=' + org + '&q=' + encodeURIComponent(q), undefined, actor);

  it('게시 전에는 회원에게 정관이 보이지 않는다', async () => {
    await makeBylaw('OB', false);
    const res = await current('OB');
    expect(res.statusCode).toBe(200);
    expect(res.json().document).toBeNull();
    expect(res.json().tree).toEqual([]);
  });

  it('게시·현행 정관 트리를 회원이 조회한다', async () => {
    await makeBylaw('ACTIVE', true);
    const res = await current('ACTIVE');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.document.organization).toBe('ACTIVE');
    expect(body.tree).toHaveLength(1);
    expect(body.tree[0].nodeKind).toBe('CHAPTER');
    expect(body.tree[0].children).toHaveLength(2);
  });

  it('조항 검색은 본문·제목에서 찾고 장·조 위치를 함께 준다', async () => {
    const hit = await search('ACTIVE', '현역 본문');
    expect(hit.statusCode).toBe(200);
    const items = hit.json().items as { nodeKind: string; articleNo: string | null; chapterLabel: string | null }[];
    expect(items).toHaveLength(1);
    expect(items[0]?.nodeKind).toBe('PARAGRAPH');
    expect(items[0]?.articleNo).toBe('1');
    expect(items[0]?.chapterLabel).toContain('가상 총칙');

    const byNo = await search('ACTIVE', '제2조');
    expect((byNo.json().items as unknown[]).length).toBeGreaterThan(0);

    const other = await search('OB', '현역 본문');
    expect(other.json().items).toEqual([]);
  });

  it('검색어가 없으면 400', async () => {
    const res = await call('GET', '/api/local/' + localId + '/bylaws/search?organization=ACTIVE', undefined, member);
    expect(res.statusCode).toBe(400);
  });

  it('다른 로컬 회원은 조회할 수 없다', async () => {
    const res = await current('ACTIVE', outsider);
    expect(res.statusCode).toBe(403);
  });
});
