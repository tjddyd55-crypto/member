import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { strToU8, zipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import {
  issueImportPreviewToken,
  resetImportPreviewConsumptionForTests,
} from '../modules/local/member-import-token.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const profileIds: string[] = [];
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let admin: Account;
let otherAdmin: Account;
let member: Account;
type Account = Awaited<ReturnType<typeof signup>>;

const password = 'LocalFixturePassw0rd!';
const fixturePhone = () => `0100000${String(randomInt(1000, 9999))}`;

async function signup(target = localId, phone = fixturePhone()) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '테스트회원A',
      localId: target,
      password,
      directoryConsent: true,
      birthDate: '1960-01-15',
      sex: 'FEMALE',
    },
  });
  expect(response.statusCode).toBe(200);
  const { user, tokens } = response.json();
  const id = user.id as string;
  userIds.push(id);
  return { id, phone, headers: { authorization: `Bearer ${tokens.accessToken}` } };
}

function colName(index: number): string {
  let n = index;
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

function buildXlsx(headers: string[], rows: string[][]): Buffer {
  const strings: string[] = [];
  const intern = (value: string) => {
    const found = strings.indexOf(value);
    if (found >= 0) return found;
    strings.push(value);
    return strings.length - 1;
  };
  let sheetData = '';
  const headerCells = headers
    .map((h, i) => `<c r="${colName(i)}1" t="s"><v>${intern(h)}</v></c>`)
    .join('');
  sheetData += `<row r="1">${headerCells}</row>`;
  rows.forEach((row, rowIndex) => {
    const r = rowIndex + 2;
    const cells = row
      .map((cell, colIndex) => `<c r="${colName(colIndex)}${r}" t="s"><v>${intern(cell)}</v></c>`)
      .join('');
    sheetData += `<row r="${r}">${cells}</row>`;
  });
  const shared = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">
${strings.map((t) => `<si><t>${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</t></si>`).join('')}
</sst>`;
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetData}</sheetData></worksheet>`;
  return Buffer.from(
    zipSync({
      '[Content_Types].xml': strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
      ),
      'xl/workbook.xml': strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>',
      ),
      'xl/worksheets/sheet1.xml': strToU8(sheet),
      'xl/sharedStrings.xml': strToU8(shared),
    }),
  );
}

function buildXlsxWithStyledGapRow(rowValues: { left: string; right: string }): Buffer {
  const strings = ['이름', '메모', '회사명', rowValues.left, rowValues.right];
  const shared = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">
${strings.map((t) => `<si><t>${t}</t></si>`).join('')}
</sst>`;
  const sheetData = `<row r="1">
<c r="A1" t="s"><v>0</v></c>
<c r="B1" t="s"><v>1</v></c>
<c r="C1" t="s"><v>2</v></c>
</row>
<row r="2">
<c r="A2" t="s"><v>3</v></c>
<c r="B2" s="1"/>
<c r="C2" t="s"><v>4</v></c>
</row>`;
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetData}</sheetData></worksheet>`;
  return Buffer.from(
    zipSync({
      '[Content_Types].xml': strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
      ),
      'xl/workbook.xml': strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>',
      ),
      'xl/worksheets/sheet1.xml': strToU8(sheet),
      'xl/sharedStrings.xml': strToU8(shared),
    }),
  );
}

function buildXlsxWithEntityCompany(): Buffer {
  const company = 'A&B 상사';
  const shared = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="4" uniqueCount="4">
<si><t>이름</t></si>
<si><t>회사명</t></si>
<si><t>테스트엔티티</t></si>
<si><t>${company.replace(/&/g, '&amp;')}</t></si>
</sst>`;
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row>
</sheetData></worksheet>`;
  return Buffer.from(
    zipSync({
      '[Content_Types].xml': strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
      ),
      'xl/workbook.xml': strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>',
      ),
      'xl/worksheets/sheet1.xml': strToU8(sheet),
      'xl/sharedStrings.xml': strToU8(shared),
    }),
  );
}

function buildXlsxWithBirthDateSerial(serial: number): { buffer: Buffer; expectedIso: string } {
  const expectedIso = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const shared = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="2" uniqueCount="2">
<si><t>이름</t></si>
<si><t>생년월일</t></si>
<si><t>테스트날짜</t></si>
</sst>`;
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>${serial}</v></c></row>
</sheetData></worksheet>`;
  const zip = zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
    ),
    'xl/workbook.xml': strToU8(
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>',
    ),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
    'xl/sharedStrings.xml': strToU8(shared),
  });
  return { buffer: Buffer.from(zip), expectedIso };
}

function csvBase64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

beforeAll(async () => {
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 등록 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 등록 로컬 ${suffix}`,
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
  await prisma.localMembership.createMany({
    data: [
      { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
      { userId: otherAdmin.id, localId: otherLocalId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
      { userId: member.id, localId, status: 'ACTIVE' },
    ],
  });
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    const loc = { in: localIds };
    const memberProfileId = { in: profileIds };
    await prisma.$transaction([
      prisma.memberAddress.deleteMany({ where: { localId: loc, memberProfileId } }),
      prisma.memberCompany.deleteMany({ where: { localId: loc, memberProfileId } }),
      prisma.auditLog.deleteMany({ where: { actorUserId: userId, localId: loc } }),
      prisma.localMembership.deleteMany({ where: { userId, localId: loc } }),
      prisma.memberProfile.deleteMany({ where: { id: memberProfileId, localId: loc } }),
      prisma.gatheringSession.deleteMany({ where: { userId } }),
      prisma.gatheringRecoveryCode.deleteMany({ where: { userId } }),
      prisma.gatheringLocalAffiliation.deleteMany({ where: { userId } }),
      prisma.gatheringProfile.deleteMany({ where: { userId } }),
      prisma.user.deleteMany({ where: { id: userId } }),
      prisma.local.deleteMany({ where: { id: loc } }),
      prisma.district.deleteMany({ where: { id: { in: districtId ? [districtId] : [] } } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
});

function adminCall(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  payload?: object,
  actor: Account | null = admin,
  target = localId,
) {
  return app.inject({
    method,
    url: `/api/local/${target}/admin/${path}`,
    payload,
    headers: actor?.headers,
  });
}

describe('local admin member register P2-09', () => {
  it('creates an unlinked member profile', async () => {
    const phone = fixturePhone();
    const res = await adminCall('POST', 'member-profiles', {
      name: '테스트회원A',
      memberNumber: `NR-${fixture.slice(0, 6)}`,
      phone,
      birthDate: '1988-03-20',
      joinedAt: '2020-01-01',
      memberClass: 'YB',
      position: '임원',
      company: { companyName: '가상회사A', position: '대표', industry: 'IT' },
      homeAddress: { postalCode: '06234', roadAddress: '서울특별시 강남구 테헤란로 1', detailAddress: '101호' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { profile: { id: string } };
    profileIds.push(body.profile.id);
    const row = await prisma.memberProfile.findUniqueOrThrow({ where: { id: body.profile.id } });
    expect(row.userId).toBeNull();
    expect(row.memberClass).toBe('YB');
    const audit = await prisma.auditLog.findFirst({
      where: { localId, action: 'LOCAL_MEMBER_PROFILE_CREATED', targetId: body.profile.id },
    });
    expect(audit?.metaJson).toContain('name');
    expect(audit?.metaJson).not.toContain(phone);
  });

  it('patches profile in same local only', async () => {
    const created = await adminCall('POST', 'member-profiles', { name: '테스트회원B' });
    const id = (created.json() as { profile: { id: string } }).profile.id;
    profileIds.push(id);
    const ok = await adminCall('PATCH', `member-profiles/${id}`, { position: '총무' });
    expect(ok.statusCode).toBe(200);
    const foreign = await adminCall('PATCH', `member-profiles/${id}`, { position: 'x' }, otherAdmin, otherLocalId);
    expect(foreign.statusCode).toBe(404);
  });

  it('rejects non-admin and other-local admin on create', async () => {
    expect((await adminCall('POST', 'member-profiles', { name: '테스트회원C' }, member)).statusCode).toBe(403);
    expect((await adminCall('POST', 'member-profiles', { name: '테스트회원D' }, otherAdmin, localId)).statusCode).toBe(403);
  });

  it('previews CSV with BOM, quotes, and header aliases', async () => {
    const csv = `\uFEFF이름,회원번호,휴대폰,생년월일,구분\n"테스트,회원E","M-E1","${fixturePhone()}","1980-05-05","현역"\n`;
    const res = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'csv',
      fileBase64: csvBase64(csv),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { rows: Array<{ values: { name: string | null; memberClass: string | null } }> };
    expect(body.rows[0]?.values.name).toBe('테스트,회원E');
    expect(body.rows[0]?.values.memberClass).toBe('YB');
  });

  it('previews XLSX built in-test', async () => {
    const xlsx = buildXlsx(
      ['이름', '연락처', '입회일'],
      [[`테스트회원F`, fixturePhone(), '2019-12-31']],
    );
    const res = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'xlsx',
      fileBase64: xlsx.toString('base64'),
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { rows: unknown[] }).rows).toHaveLength(1);
  });

  it('detects file and existing duplicates', async () => {
    const phone = fixturePhone();
    const memberNumber = `DUP-${fixture.slice(0, 5)}`;
    const existing = await prisma.memberProfile.create({
      data: { localId, name: '테스트회원G', memberNumber, phone, status: 'ACTIVE' },
    });
    profileIds.push(existing.id);
    const csv = `이름,회원번호,휴대폰\n테스트회원H,${memberNumber},${phone}\n테스트회원H,${memberNumber},${phone}\n`;
    const preview = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'csv',
      fileBase64: csvBase64(csv),
    });
    const body = preview.json() as { rows: Array<{ duplicateInFile: string[]; duplicateExisting: string[] }> };
    expect(body.rows[0]?.duplicateExisting).toContain('memberNumber');
    expect(body.rows[1]?.duplicateInFile).toContain('memberNumber');
  });

  it('commits only selected rows and audits counts', async () => {
    resetImportPreviewConsumptionForTests();
    const csv = `이름,회원번호\n테스트회원I,I-1\n테스트회원J,J-1\n`;
    const preview = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'csv',
      fileBase64: csvBase64(csv),
    });
    const { previewToken } = preview.json() as { previewToken: string };
    const commit = await adminCall('POST', 'member-profiles/import/commit', {
      previewToken,
      rows: [
        { index: 0, action: 'create' },
        { index: 1, action: 'skip' },
      ],
    });
    expect(commit.statusCode).toBe(200);
    const commitBody = commit.json() as { createdCount: number; skippedCount: number; profileIds: string[] };
    expect(commitBody.createdCount).toBe(1);
    expect(commitBody.skippedCount).toBe(1);
    profileIds.push(...commitBody.profileIds);
    const audit = await prisma.auditLog.findFirst({
      where: { localId, action: 'LOCAL_MEMBER_IMPORT_COMMITTED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit?.metaJson).toBe(JSON.stringify({ created: 1, skipped: 1 }));
  });

  it('rejects reused and expired preview tokens', async () => {
    resetImportPreviewConsumptionForTests();
    const csv = `이름\n테스트회원K\n`;
    const preview = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'csv',
      fileBase64: csvBase64(csv),
    });
    const { previewToken } = preview.json() as { previewToken: string };
  const first = await adminCall('POST', 'member-profiles/import/commit', {
      previewToken,
      rows: [{ index: 0, action: 'create' }],
    });
    expect(first.statusCode).toBe(200);
    profileIds.push(...((first.json() as { profileIds: string[] }).profileIds));
    const second = await adminCall('POST', 'member-profiles/import/commit', {
      previewToken,
      rows: [{ index: 0, action: 'create' }],
    });
    expect(second.statusCode).toBe(400);
    expect(second.json().error.code).toBe('IMPORT_PREVIEW_TOKEN_USED');

    const tampered = `${previewToken}x`;
    const tamper = await adminCall('POST', 'member-profiles/import/commit', {
      previewToken: tampered,
      rows: [{ index: 0, action: 'create' }],
    });
    expect(tamper.statusCode).toBe(400);

    const retrySuffix = `${previewToken}.retry`;
    const retryBypass = await adminCall('POST', 'member-profiles/import/commit', {
      previewToken: retrySuffix,
      rows: [{ index: 0, action: 'create' }],
    });
    expect(retryBypass.statusCode).toBe(400);
    expect(retryBypass.json().error.code).toBe('IMPORT_PREVIEW_TOKEN_INVALID');

    const expiredToken = issueImportPreviewToken(
      {
        localId,
        actorUserId: admin.id,
        rows: [{ index: 0, values: { name: '테스트회원L' }, errors: [], duplicateInFile: [], duplicateExisting: [] }],
      },
      { exp: Date.now() - 1000 },
    );
    const expired = await adminCall('POST', 'member-profiles/import/commit', {
      previewToken: expiredToken,
      rows: [{ index: 0, action: 'create' }],
    });
    expect(expired.statusCode).toBe(400);
    expect(expired.json().error.code).toBe('IMPORT_PREVIEW_TOKEN_EXPIRED');
  });

  it('rejects row limits and invalid files', async () => {
    const hugeRows = `이름\n${Array.from({ length: 1001 }, (_, i) => `테스트회원${i}`).join('\n')}`;
    const tooMany = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'csv',
      fileBase64: csvBase64(hugeRows),
    });
    expect(tooMany.statusCode).toBe(400);

    const cp949ish = Buffer.from([0xc0, 0xcf, 0xb9, 0xae, 0x0a]);
    const notUtf8 = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'csv',
      fileBase64: cp949ish.toString('base64'),
    });
    expect(notUtf8.statusCode).toBe(400);
    expect(notUtf8.json().error.code).toBe('IMPORT_NOT_UTF8');

    const garbage = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'xlsx',
      fileBase64: Buffer.from('not-a-zip').toString('base64'),
    });
    expect(garbage.statusCode).toBe(400);
  });

  it('parses XLSX with self-closing styled empty cell without shifting columns', async () => {
    const xlsx = buildXlsxWithStyledGapRow({ left: '테스트셀좌', right: '테스트셀우' });
    const res = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'xlsx',
      fileBase64: xlsx.toString('base64'),
    });
    expect(res.statusCode).toBe(200);
    const row = (res.json() as { rows: Array<{ values: { name: string | null; companyName: string | null } }> })
      .rows[0];
    expect(row?.values.name).toBe('테스트셀좌');
    expect(row?.values.companyName).toBe('테스트셀우');
  });

  it('decodes XML entities in shared strings for company names', async () => {
    const xlsx = buildXlsxWithEntityCompany();
    const res = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'xlsx',
      fileBase64: xlsx.toString('base64'),
    });
    expect(res.statusCode).toBe(200);
    const row = (res.json() as { rows: Array<{ values: { companyName: string | null } }> }).rows[0];
    expect(row?.values.companyName).toBe('A&B 상사');
  });

  it('converts Excel serial numbers in birthDate columns to ISO dates', async () => {
    const { buffer, expectedIso } = buildXlsxWithBirthDateSerial(32280);
    const res = await adminCall('POST', 'member-profiles/import/preview', {
      format: 'xlsx',
      fileBase64: buffer.toString('base64'),
    });
    expect(res.statusCode).toBe(200);
    const row = (res.json() as { rows: Array<{ values: { birthDate: string | null } }> }).rows[0];
    expect(row?.values.birthDate).toBe(expectedIso);
  });
});