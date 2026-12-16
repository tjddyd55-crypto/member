import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { MemoryObjectStorage } from '../modules/gathering/storage/memory.js';
import { storageForTests, useObjectStorage } from '../modules/gathering/storage/r2.js';

const fixture = randomUUID();
const userIds: string[] = [];
const profileIds: string[] = [];
const storage = storageForTests();

let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let admin: Account;
let yb: Account;
let ob: Account;
let outsider: Account;

type Account = { id: string; headers: { authorization: string } };

function fakePdf(size: number) {
  const body = Buffer.alloc(Math.max(size, 16), 0x20);
  body.write('%PDF-1.4\n', 0);
  body.write('%%EOF', body.length - 5);
  return body;
}

function fakeText(content: string) {
  return Buffer.from(content, 'utf-8');
}

async function signup(target: string): Promise<Account> {
  const phone = '010007' + String(randomInt(10000, 100000));
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '가상 자료실 회원',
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
      data: { localId: target, name: '가상 자료실 프로필', memberClass },
      select: { id: true },
    });
    profileIds.push(profile.id);
    memberProfileId = profile.id;
  }
  await prisma.localMembership.create({
    data: { userId: account.id, localId: target, role, status: 'ACTIVE', memberProfileId },
  });
}

function lib(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  actor: Account,
  payload?: object,
  target = localId,
) {
  return app.inject({
    method,
    url: '/api/local/' + target + '/library' + path,
    payload,
    headers: actor.headers,
  });
}

async function uploadText(actor: Account, name: string, content: string, audience: 'ALL' | 'YB' | 'OB' = 'ALL') {
  const sizeBytes = Buffer.byteLength(content, 'utf-8');
  const reserved = await lib('POST', '/files/upload-url', actor, { name, sizeBytes, audience });
  expect(reserved.statusCode).toBe(200);
  const body = reserved.json() as {
    fileObjectId: string;
    name: string;
    folderId: string | null;
    audience: 'ALL' | 'YB' | 'OB';
  };
  const pending = await prisma.fileObject.findUniqueOrThrow({ where: { id: body.fileObjectId } });
  (storage as MemoryObjectStorage).put(pending.storageKey + '-pending', fakeText(content));
  const confirmed = await lib('POST', '/files/confirm', actor, {
    fileObjectId: body.fileObjectId,
    name: body.name,
    folderId: body.folderId,
    audience: body.audience,
  });
  expect(confirmed.statusCode).toBe(200);
  return confirmed.json().file as { id: string };
}

beforeAll(async () => {
  useObjectStorage(storage);
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 자료실 지구' } })).id;
  const mk = async (suffix: string) => {
    const code = fixture + suffix;
    return (
      await prisma.local.create({
        data: {
          districtId: districtId!,
          code,
          slug: code,
          name: '가상 자료실 로컬',
          verificationState: 'CONFIRMED',
          serviceEnabled: true,
        },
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
    useObjectStorage('default');
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: [localId, otherLocalId] };
    await prisma.$transaction([
      prisma.localLibraryFile.deleteMany({ where: { localId: localIdIn } }),
      prisma.localLibraryFolder.deleteMany({ where: { localId: localIdIn } }),
      prisma.documentVersion.deleteMany({ where: { localId: localIdIn } }),
      prisma.document.deleteMany({ where: { localId: localIdIn } }),
      prisma.fileObject.deleteMany({ where: { localId: localIdIn } }),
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

describe('P6-06 로컬 자료실', () => {
  let allFileId: string;
  let ybFileId: string;

  it('회원 목록·다운로드 200, 타 로컬 403, audience, 업로드 권한, 삭제·정관 원본', async () => {
    allFileId = (await uploadText(admin, 'virtual-all.txt', '가상 전체 공유 내용', 'ALL')).id;
    ybFileId = (await uploadText(admin, 'virtual-yb.txt', '가상 현역 전용 내용', 'YB')).id;

    expect((await lib('GET', '/files', yb)).statusCode).toBe(200);
    const ybIds = ((await lib('GET', '/files', yb)).json().items as { id: string }[]).map((f) => f.id);
    expect(ybIds).toContain(allFileId);
    expect(ybIds).toContain(ybFileId);

    const obIds = ((await lib('GET', '/files', ob)).json().items as { id: string }[]).map((f) => f.id);
    expect(obIds).toContain(allFileId);
    expect(obIds).not.toContain(ybFileId);

    expect((await lib('GET', '/files/' + allFileId + '/download', yb)).statusCode).toBe(200);
    expect((await lib('GET', '/files/' + ybFileId + '/download', ob)).statusCode).toBe(404);

    expect((await lib('POST', '/files/upload-url', yb, { name: 'x.txt', sizeBytes: 10 })).statusCode).toBe(403);

    expect((await lib('GET', '/files', outsider)).statusCode).toBe(403);

    const deleted = await lib('DELETE', '/files/' + allFileId, admin);
    expect(deleted.statusCode).toBe(200);
    expect((await lib('GET', '/files/' + allFileId + '/download', yb)).statusCode).toBe(404);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/api/local/${localId}/bylaws/original?organization=ACTIVE`,
          headers: yb.headers,
        })
      ).statusCode,
    ).toBe(404);

    const document = await prisma.document.create({
      data: { localId, title: '가상 정관', organization: 'ACTIVE', kind: 'BYLAW' },
    });
    const version = await prisma.documentVersion.create({
      data: {
        localId,
        documentId: document.id,
        version: '1.0',
        status: 'PUBLISHED',
        isCurrent: true,
      },
    });

    const pdfBytes = fakePdf(512);
    const upload = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/documents/${document.id}/versions/${version.id}/original-file/upload-url`,
      headers: admin.headers,
      payload: { sizeBytes: pdfBytes.length, fileName: 'virtual-bylaw.pdf' },
    });
    expect(upload.statusCode).toBe(200);
    const uploadBody = upload.json() as { fileObjectId: string };
    const pending = await prisma.fileObject.findUniqueOrThrow({ where: { id: uploadBody.fileObjectId } });
    (storage as MemoryObjectStorage).put(pending.storageKey + '-pending', pdfBytes);
    const confirm = await app.inject({
      method: 'POST',
      url: `/api/local/${localId}/documents/${document.id}/versions/${version.id}/original-file/confirm`,
      headers: admin.headers,
      payload: { fileObjectId: uploadBody.fileObjectId },
    });
    expect(confirm.statusCode).toBe(200);

    const original = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/bylaws/original?organization=ACTIVE`,
      headers: yb.headers,
    });
    expect(original.statusCode).toBe(200);
    expect(original.json().url).toContain('https://storage.test/get/');
    expect(original.json().url).not.toContain(pending.storageKey);
  });

  it('폴더 audience 상속: YB 폴더 내 ALL 파일도 OB는 목록·다운로드 불가, 하위 폴더 조회 404', async () => {
    const created = await lib('POST', '/folders', admin, { name: '가상 현역 폴더', audience: 'YB' });
    expect(created.statusCode).toBe(200);
    const ybFolderId = (created.json() as { folder: { id: string } }).folder.id;

    const content = '가상 현역 폴더 ALL 파일';
    const sizeBytes = Buffer.byteLength(content, 'utf-8');
    const reserved = await lib('POST', '/files/upload-url', admin, {
      name: 'virtual-yb-folder-all.txt',
      sizeBytes,
      audience: 'ALL',
      folderId: ybFolderId,
    });
    expect(reserved.statusCode).toBe(200);
    const uploadBody = reserved.json() as {
      fileObjectId: string;
      name: string;
      folderId: string;
      audience: 'ALL';
    };
    const pendingRow = await prisma.fileObject.findUniqueOrThrow({ where: { id: uploadBody.fileObjectId } });
    (storage as MemoryObjectStorage).put(pendingRow.storageKey + '-pending', fakeText(content));
    const confirmed = await lib('POST', '/files/confirm', admin, {
      fileObjectId: uploadBody.fileObjectId,
      name: uploadBody.name,
      folderId: uploadBody.folderId,
      audience: uploadBody.audience,
    });
    expect(confirmed.statusCode).toBe(200);
    const folderAllFileId = (confirmed.json() as { file: { id: string } }).file.id;

    expect((await lib('GET', '/files?folderId=' + ybFolderId, ob)).statusCode).toBe(404);
    expect((await lib('GET', '/folders?parentId=' + ybFolderId, ob)).statusCode).toBe(404);
    expect((await lib('GET', '/files/' + folderAllFileId + '/download', ob)).statusCode).toBe(404);

    const ybFiles = (await lib('GET', '/files?folderId=' + ybFolderId, yb)).json().items as { id: string }[];
    expect(ybFiles.map((f) => f.id)).toContain(folderAllFileId);
  });

  it('upload-url은 staging 키(-pending)로 presign 한다', async () => {
    const reserved = await lib('POST', '/files/upload-url', admin, {
      name: 'virtual-staging.txt',
      sizeBytes: 4,
      audience: 'ALL',
    });
    expect(reserved.statusCode).toBe(200);
    const body = reserved.json() as { fileObjectId: string; uploadUrl: string };
    const row = await prisma.fileObject.findUniqueOrThrow({ where: { id: body.fileObjectId } });
    expect(body.uploadUrl).toContain('-pending');
    expect(body.uploadUrl).toContain(encodeURIComponent(row.storageKey + '-pending'));
  });
});