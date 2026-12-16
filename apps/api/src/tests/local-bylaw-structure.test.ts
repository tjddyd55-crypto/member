import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const documentIds: string[] = [];
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let admin: Account;
let member: Account;
type Account = Awaited<ReturnType<typeof signup>>;

async function signup(target = localId) {
  const phone = `010003${randomInt(10000, 100000)}`;
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '가상 정관 구조 회원',
      localId: target,
      password: 'LocalFixturePassw0rd!',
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

function docUrl(path: string, target = localId) {
  return `/api/local/${target}/documents${path}`;
}

function call(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  payload?: object,
  actor: Account | null = admin,
  target = localId,
) {
  return app.inject({ method, url: docUrl(path, target), payload, headers: actor?.headers });
}

function expectError(response: Awaited<ReturnType<typeof call>>, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json().error.code).toBe(code);
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 정관 지구' } })).id;
  const code = `${fixture}-loc`;
  localId = (
    await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: '가상 정관 로컬',
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    })
  ).id;
  localIds.push(localId);
  admin = await signup();
  member = await signup();
  await prisma.localMembership.createMany({
    data: [
      { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
      { userId: member.id, localId, status: 'ACTIVE' },
    ],
  });
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: localIds };
    const docIdIn = documentIds.length ? { in: documentIds } : undefined;
    await prisma.$transaction([
      ...(docIdIn
        ? [
            prisma.documentEffectiveDate.deleteMany({ where: { localId: localIdIn } }),
            prisma.documentArticle.deleteMany({ where: { documentId: docIdIn } }),
            prisma.documentVersion.deleteMany({ where: { documentId: docIdIn } }),
            prisma.document.deleteMany({ where: { id: docIdIn } }),
          ]
        : []),
      prisma.auditLog.deleteMany({ where: { actorUserId: userId, localId: localIdIn } }),
      prisma.localMembership.deleteMany({ where: { userId, localId: localIdIn } }),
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

describe('P6-01 로컬 정관 구조·시행일·버전', () => {
  let activeDocId: string;
  let activeVersionId: string;
  let obDocId: string;
  let draftVersionId: string;

  it('관리자가 현역·특우 문서를 각각 생성한다', async () => {
    const active = await call('POST', '', {
      organization: 'ACTIVE',
      kind: 'BYLAW',
      title: '가상 현역 규약',
    });
    expect(active.statusCode).toBe(200);
    activeDocId = active.json().document.id as string;
    documentIds.push(activeDocId);

    const ob = await call('POST', '', {
      organization: 'OB',
      kind: 'BYLAW',
      title: '가상 특우 규약',
    });
    expect(ob.statusCode).toBe(200);
    obDocId = ob.json().document.id as string;
    documentIds.push(obDocId);

    const dup = await call('POST', '', {
      organization: 'ACTIVE',
      kind: 'BYLAW',
      title: '중복 시도',
    });
    expectError(dup, 409, 'DOCUMENT_EXISTS');
  });

  it('회원 목록에는 게시된 현행 버전이 있는 문서만 보인다', async () => {
    const empty = await call('GET', '?organization=ACTIVE&kind=BYLAW', undefined, member);
    expect(empty.statusCode).toBe(200);
    expect(empty.json().items).toEqual([]);

    const ver = await call('POST', `/${activeDocId}/versions`, { version: '가상-1' });
    expect(ver.statusCode).toBe(200);
    activeVersionId = ver.json().version.id as string;
    draftVersionId = activeVersionId;

    const stillEmpty = await call('GET', '', undefined, member);
    expect(stillEmpty.json().items).toEqual([]);
  });

  it('장·조·항·호 트리와 시행일을 저장하고 조회한다', async () => {
    const chapter = await call('POST', `/${activeDocId}/versions/${activeVersionId}/articles`, {
      nodeKind: 'CHAPTER',
      title: '가상 제1장',
      sortOrder: 1,
    });
    expect(chapter.statusCode).toBe(200);
    const chapterId = chapter.json().article.id as string;

    const article = await call('POST', `/${activeDocId}/versions/${activeVersionId}/articles`, {
      parentId: chapterId,
      nodeKind: 'ARTICLE',
      articleNo: '1',
      title: '가상 조 제목',
      body: '가상 본문 한 줄.',
    });
    expect(article.statusCode).toBe(200);
    const articleId = article.json().article.id as string;

    const paragraph = await call('POST', `/${activeDocId}/versions/${activeVersionId}/articles`, {
      parentId: articleId,
      nodeKind: 'PARAGRAPH',
      body: '가상 항 본문.',
    });
    expect(paragraph.statusCode).toBe(200);
    const paragraphId = paragraph.json().article.id as string;

    await call('POST', `/${activeDocId}/versions/${activeVersionId}/articles`, {
      parentId: paragraphId,
      nodeKind: 'ITEM',
      body: '가상 호 본문.',
    });

    const bad = await call('POST', `/${activeDocId}/versions/${activeVersionId}/articles`, {
      parentId: paragraphId,
      nodeKind: 'ARTICLE',
      body: '잘못된 계층',
    });
    expectError(bad, 400, 'DOCUMENT_ARTICLE_HIERARCHY');

    const eff = await call('POST', `/${activeDocId}/versions/${activeVersionId}/effective-dates`, {
      effectiveOn: '2030-04-01',
      note: '가상 시행',
    });
    expect(eff.statusCode).toBe(200);

    const tree = await call('GET', `/${activeDocId}/versions/${activeVersionId}/articles`, undefined, admin);
    expect(tree.statusCode).toBe(200);
    const roots = tree.json().tree as { nodeKind: string; children?: { nodeKind: string; children?: unknown[] }[] }[];
    expect(roots[0]?.nodeKind).toBe('CHAPTER');
    expect(roots[0]?.children?.[0]?.nodeKind).toBe('ARTICLE');
    expect(roots[0]?.children?.[0]?.children?.[0]?.nodeKind).toBe('PARAGRAPH');

    const dates = await call('GET', `/${activeDocId}/versions/${activeVersionId}/effective-dates`, undefined, admin);
    expect(dates.json().items).toHaveLength(1);
    expect(dates.json().items[0].effectiveOn).toMatch(/^2030-04-01/);
  });

  it('게시·현행 전환 후 회원이 읽고, 초안 버전은 거부한다', async () => {
    await call('POST', `/${activeDocId}/versions/${activeVersionId}/current`, {});
    await call('POST', `/${activeDocId}/versions/${activeVersionId}/publish`, {});

    const v2 = await call('POST', `/${activeDocId}/versions`, { version: '가상-2' });
    const otherVersionId = v2.json().version.id as string;

    const memberList = await call('GET', '?organization=ACTIVE', undefined, member);
    expect(memberList.json().items).toHaveLength(1);
    expect(memberList.json().items[0].currentVersion.status).toBe('PUBLISHED');

    const memberTree = await call(
      'GET',
      `/${activeDocId}/versions/${activeVersionId}/articles`,
      undefined,
      member,
    );
    expect(memberTree.statusCode).toBe(200);

    const draftRead = await call('GET', `/${activeDocId}/versions/${otherVersionId}/articles`, undefined, member);
    expectError(draftRead, 403, 'LOCAL_FORBIDDEN');

    await call('POST', `/${activeDocId}/versions/${otherVersionId}/current`, {});
    const hidden = await call('GET', `/${activeDocId}/versions/${activeVersionId}/articles`, undefined, member);
    expectError(hidden, 403, 'LOCAL_FORBIDDEN');

    await call('POST', `/${activeDocId}/versions/${activeVersionId}/current`, {});
    draftVersionId = otherVersionId;
  });

  it('회원은 쓰기할 수 없다', async () => {
    const denied = await call(
      'POST',
      `/${activeDocId}/versions/${activeVersionId}/articles`,
      { nodeKind: 'SUPPLEMENT', title: '가상 부칙' },
      member,
    );
    expect(denied.statusCode).toBe(403);
    expect(denied.json().error.code).toBe('LOCAL_FORBIDDEN');
  });

  it('조직 필터로 현역·특우가 분리된다', async () => {
    const verOb = await call('POST', `/${obDocId}/versions`, { version: '가상-ob-1' });
    const obVersionId = verOb.json().version.id as string;
    await call('POST', `/${obDocId}/versions/${obVersionId}/current`, {});
    await call('POST', `/${obDocId}/versions/${obVersionId}/publish`, {});

    const activeOnly = await call('GET', '?organization=ACTIVE', undefined, member);
    expect(activeOnly.json().items.every((d: { organization: string }) => d.organization === 'ACTIVE')).toBe(true);

    const obOnly = await call('GET', '?organization=OB', undefined, member);
    expect(obOnly.json().items).toHaveLength(1);
    expect(obOnly.json().items[0].organization).toBe('OB');
  });

  it('삭제된 문서의 버전 조항·시행일 조회는 404로 차단된다', async () => {
    const created = await call('POST', '', {
      organization: 'ACTIVE',
      kind: 'ELECTION',
      title: '가상 선거 규정',
    });
    expect(created.statusCode).toBe(200);
    const delDocId = created.json().document.id as string;
    documentIds.push(delDocId);

    const ver = await call('POST', `/${delDocId}/versions`, { version: '가상-del-1' });
    const delVersionId = ver.json().version.id as string;
    await call('POST', `/${delDocId}/versions/${delVersionId}/current`, {});
    await call('POST', `/${delDocId}/versions/${delVersionId}/publish`, {});

    await call('POST', `/${delDocId}/versions/${delVersionId}/effective-dates`, {
      effectiveOn: '2031-01-01',
      note: '가상 삭제 전 시행',
    });

    const memberArticles = await call(
      'GET',
      `/${delDocId}/versions/${delVersionId}/articles`,
      undefined,
      member,
    );
    expect(memberArticles.statusCode).toBe(200);

    const memberDates = await call(
      'GET',
      `/${delDocId}/versions/${delVersionId}/effective-dates`,
      undefined,
      member,
    );
    expect(memberDates.statusCode).toBe(200);

    const deleted = await call('DELETE', `/${delDocId}`);
    expect(deleted.statusCode).toBe(200);

    const articlesPath = `/${delDocId}/versions/${delVersionId}/articles`;
    const datesPath = `/${delDocId}/versions/${delVersionId}/effective-dates`;
    expectError(await call('GET', articlesPath, undefined, member), 404, 'DOCUMENT_VERSION_NOT_FOUND');
    expectError(await call('GET', articlesPath, undefined, admin), 404, 'DOCUMENT_VERSION_NOT_FOUND');
    expectError(await call('GET', datesPath, undefined, member), 404, 'DOCUMENT_VERSION_NOT_FOUND');
    expectError(await call('GET', datesPath, undefined, admin), 404, 'DOCUMENT_VERSION_NOT_FOUND');
  });

  it('조항 PATCH 시 순환·자식 계층 위반을 거부한다', async () => {
    const created = await call('POST', '', {
      organization: 'OB',
      kind: 'ELECTION',
      title: '가상 특우 선거 규정',
    });
    expect(created.statusCode).toBe(200);
    const patchDocId = created.json().document.id as string;
    documentIds.push(patchDocId);

    const ver = await call('POST', `/${patchDocId}/versions`, { version: '가상-patch-1' });
    const patchVersionId = ver.json().version.id as string;

    const chapterA = await call('POST', `/${patchDocId}/versions/${patchVersionId}/articles`, {
      nodeKind: 'CHAPTER',
      title: '가상 장 A',
      sortOrder: 1,
    });
    expect(chapterA.statusCode).toBe(200);
    const chapterAId = chapterA.json().article.id as string;

    const articleB = await call('POST', `/${patchDocId}/versions/${patchVersionId}/articles`, {
      parentId: chapterAId,
      nodeKind: 'ARTICLE',
      articleNo: '1',
      title: '가상 조 B',
    });
    expect(articleB.statusCode).toBe(200);
    const articleBId = articleB.json().article.id as string;

    const cycle = await call(
      'PATCH',
      `/${patchDocId}/versions/${patchVersionId}/articles/${chapterAId}`,
      { parentId: articleBId, nodeKind: 'PARAGRAPH' },
    );
    expectError(cycle, 400, 'DOCUMENT_ARTICLE_HIERARCHY');

    const supplement = await call(
      'PATCH',
      `/${patchDocId}/versions/${patchVersionId}/articles/${chapterAId}`,
      { nodeKind: 'SUPPLEMENT' },
    );
    expectError(supplement, 400, 'DOCUMENT_ARTICLE_HIERARCHY');

    const tree = await call('GET', `/${patchDocId}/versions/${patchVersionId}/articles`);
    expect(tree.statusCode).toBe(200);
    const roots = tree.json().tree as {
      id: string;
      nodeKind: string;
      children?: { id: string; nodeKind: string; parentId?: string }[];
    }[];
    const rootA = roots.find((n) => n.id === chapterAId);
    expect(rootA?.nodeKind).toBe('CHAPTER');
    const childB = rootA?.children?.find((n) => n.id === articleBId);
    expect(childB?.nodeKind).toBe('ARTICLE');
  });
});
