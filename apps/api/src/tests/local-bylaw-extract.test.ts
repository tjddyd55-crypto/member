import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt, randomUUID } from 'node:crypto';
import fontkit from '@pdf-lib/fontkit';
import type { FastifyInstance } from 'fastify';
import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const documentIds: string[] = [];
const jobIds: string[] = [];
const KOREAN_FONT_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../node_modules/@fontsource/noto-sans-kr/files/noto-sans-kr-korean-400-normal.woff2',
);
const COVER_MARKER = '가상 표지';
const BODY_MARKER = '가상 조 본문';
const LIST_MARKER = '가상 명단 민감정보';

let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let admin: Account;
let member: Account;
let pdfBase64: string;

type Account = Awaited<ReturnType<typeof signup>>;

async function signup(target = localId) {
  const phone = `010004${randomInt(10000, 100000)}`;
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '가상 추출 회원',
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

function flattenTree(nodes: { body?: string | null; title?: string | null; children?: unknown[] }[]): string {
  const chunks: string[] = [];
  const walk = (list: typeof nodes) => {
    for (const node of list) {
      if (node.title) chunks.push(node.title);
      if (node.body) chunks.push(node.body);
      if (node.children?.length) walk(node.children as typeof nodes);
    }
  };
  walk(nodes);
  return chunks.join('\n');
}

async function buildVirtualBylawPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fontBytes = readFileSync(KOREAN_FONT_PATH);
  const font = await doc.embedFont(fontBytes);
  const pageTexts = [
    COVER_MARKER,
    ['제1장 가상 장', '제1조 (가상 조 제목)', `① ${BODY_MARKER}`, '1. 가상 호 본문', '2030년 4월 1일부터 시행'].join(
      '\n',
    ),
    LIST_MARKER,
  ];
  for (const text of pageTexts) {
    const page = doc.addPage();
    page.drawText(text, { x: 48, y: page.getHeight() - 56, size: 14, font, lineHeight: 20 });
  }
  return Buffer.from(await doc.save());
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 추출 지구' } })).id;
  const code = `${fixture}-loc`;
  localId = (
    await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: '가상 추출 로컬',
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
  pdfBase64 = (await buildVirtualBylawPdf()).toString('base64');
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: localIds };
    const docIdIn = documentIds.length ? { in: documentIds } : undefined;
    const jobIdIn = jobIds.length ? { in: jobIds } : undefined;
    await prisma.$transaction([
      ...(jobIdIn ? [prisma.documentExtractedPage.deleteMany({ where: { jobId: jobIdIn } })] : []),
      ...(jobIdIn ? [prisma.documentProcessingJob.deleteMany({ where: { id: jobIdIn } })] : []),
      ...(docIdIn
        ? [
            prisma.documentEffectiveDate.deleteMany({ where: { localId: localIdIn } }),
            prisma.documentArticle.deleteMany({ where: { documentId: docIdIn } }),
            prisma.documentExtractedPage.deleteMany({ where: { localId: localIdIn } }),
            prisma.documentProcessingJob.deleteMany({ where: { documentId: docIdIn } }),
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

describe('P6-02 PDF 추출·검수 대기', () => {
  let documentId: string;
  let versionId: string;

  it('관리자가 가상 문서·버전을 만든다', async () => {
    const created = await call('POST', '', {
      organization: 'ACTIVE',
      kind: 'BYLAW',
      title: '가상 정관',
    });
    expect(created.statusCode).toBe(200);
    documentId = created.json().document.id as string;
    documentIds.push(documentId);

    const ver = await call('POST', `/${documentId}/versions`, { version: '가상-extract-1' });
    expect(ver.statusCode).toBe(200);
    versionId = ver.json().version.id as string;
  });

  it('pageFrom=2,pageTo=2 추출 시 조항·원문 페이지가 범위에 맞는다', async () => {
    const extracted = await call('POST', `/${documentId}/versions/${versionId}/extract-jobs`, {
      fileBase64: pdfBase64,
      fileName: 'virtual-bylaw.pdf',
      pageFrom: 2,
      pageTo: 2,
    });
    expect(extracted.statusCode).toBe(200);
    const body = extracted.json();
    jobIds.push(body.job.id as string);
    expect(body.version.status).toBe('PENDING_REVIEW');
    expect(body.pageCount).toBe(1);
    expect(body.articleCount).toBeGreaterThan(0);

    const pages = await call('GET', `/${documentId}/versions/${versionId}/extracted-pages`);
    expect(pages.statusCode).toBe(200);
    const items = pages.json().items as { pageNo: number; text: string }[];
    expect(items).toHaveLength(1);
    expect(items[0]?.pageNo).toBe(2);
    expect(items[0]?.text).toContain(BODY_MARKER);
    expect(items[0]?.text).not.toContain(COVER_MARKER);
    expect(items[0]?.text).not.toContain(LIST_MARKER);

    const tree = await call('GET', `/${documentId}/versions/${versionId}/articles`);
    const merged = flattenTree(tree.json().tree);
    expect(merged).toContain(BODY_MARKER);
    expect(merged).not.toContain(COVER_MARKER);
    expect(merged).not.toContain(LIST_MARKER);

    const dates = await call('GET', `/${documentId}/versions/${versionId}/effective-dates`);
    expect(dates.json().items).toHaveLength(1);
    expect(dates.json().items[0].effectiveOn).toMatch(/^2030-04-01/);

    const jobGet = await call('GET', `/${documentId}/versions/${versionId}/extract-jobs/${body.job.id}`);
    expect(jobGet.statusCode).toBe(200);
    expect(jobGet.json().job.status).toBe('DONE');
  });

  it('회원은 추출 API를 호출할 수 없다', async () => {
    const postDenied = await call(
      'POST',
      `/${documentId}/versions/${versionId}/extract-jobs`,
      {
        fileBase64: pdfBase64,
        fileName: 'virtual-bylaw.pdf',
        pageFrom: 2,
        pageTo: 2,
      },
      member,
    );
    expectError(postDenied, 403, 'LOCAL_FORBIDDEN');

    const getDenied = await call('GET', `/${documentId}/versions/${versionId}/extracted-pages`, undefined, member);
    expectError(getDenied, 403, 'LOCAL_FORBIDDEN');
  });

  it('페이지 구간 생략 시 DOCUMENT_EXTRACT_RANGE', async () => {
    const missing = await call('POST', `/${documentId}/versions/${versionId}/extract-jobs`, {
      fileBase64: pdfBase64,
      fileName: 'virtual-bylaw.pdf',
    });
    expectError(missing, 400, 'DOCUMENT_EXTRACT_RANGE');
  });

  it('게시·현행 후 회원 조회 본문에 명단 문자열이 없다', async () => {
    await call('POST', `/${documentId}/versions/${versionId}/current`, {});
    await call('POST', `/${documentId}/versions/${versionId}/publish`, {});

    const memberTree = await call('GET', `/${documentId}/versions/${versionId}/articles`, undefined, member);
    expect(memberTree.statusCode).toBe(200);
    const merged = flattenTree(memberTree.json().tree);
    expect(merged).toContain(BODY_MARKER);
    expect(merged).not.toContain(LIST_MARKER);
  });

  it('소스에 금지 문자열이 없다', () => {
    const source = readFileSync(new URL('./local-bylaw-extract.test.ts', import.meta.url), 'utf8');
    const bannedDate = ['2016', '01', '27'].join('-');
    const bannedYear = ['2016', '년'].join('');
    expect(source.includes(bannedDate)).toBe(false);
    expect(source.includes(bannedYear)).toBe(false);
  });
});