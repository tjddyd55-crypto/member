import { readFileSync } from 'node:fs';
import { randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { MemoryObjectStorage } from '../modules/gathering/storage/memory.js';
import { useObjectStorage } from '../modules/gathering/storage/r2.js';

const fixture = randomUUID();
const localIds: string[] = [];
const userIds: string[] = [];
const profileIds: string[] = [];
const fileObjectIds: string[] = [];
const name = '가상 증명사진 회원';
let app: FastifyInstance;
let districtId: string | undefined;
let localId: string;
let otherLocalId: string;
let member: Account;
let viewer: Account;
let admin: Account;
let pending: Account;
let otherLocalMember: Account;
type Account = Awaited<ReturnType<typeof signup>>;

const password = 'LocalFixturePassw0rd!';
const storage = new MemoryObjectStorage();

function jpegBody(size: number) {
  const body = Buffer.alloc(size, 0xab);
  body[0] = 0xff;
  body[1] = 0xd8;
  body[2] = 0xff;
  body[3] = 0xe0;
  return body;
}

async function signup(target = localId, phone = `010004${randomInt(10000, 100000)}`) {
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

async function createProfile(linkUserId?: string) {
  const profile = await prisma.memberProfile.create({
    data: {
      localId,
      name: `가상 수첩 ${fixture}`,
      memberNumber: `PH-${fixture}-${profileIds.length}`,
      phone: '01000005678',
      email: 'photo@example.invalid',
      birthDate: new Date('1985-06-01'),
      homeAddress: '예시로 1',
    },
  });
  profileIds.push(profile.id);
  if (linkUserId) {
    await prisma.localMembership.updateMany({
      where: { userId: linkUserId, localId },
      data: { memberProfileId: profile.id },
    });
  }
  return profile;
}

function expectError(response: { statusCode: number; json(): unknown }, status: number, code: string) {
  expect(response.statusCode).toBe(status);
  expect(response.json()).toMatchObject({ error: { code } });
}

async function requestUploadUrl(
  account: Account,
  body: { kind: 'original' | 'cropped'; mimeType: string; size: number },
  targetLocalId = localId,
) {
  return app.inject({
    method: 'POST',
    url: `/api/local/${targetLocalId}/me/photo/upload-url`,
    headers: account.headers,
    payload: body,
  });
}

async function commitPhoto(
  account: Account,
  payload: {
    originalKey: string;
    croppedKey: string;
    crop: { x: number; y: number; width: number; height: number };
  },
  targetLocalId = localId,
) {
  return app.inject({
    method: 'POST',
    url: `/api/local/${targetLocalId}/me/photo/commit`,
    headers: account.headers,
    payload,
  });
}

beforeAll(async () => {
  useObjectStorage(storage);
  app = await buildApp();
  districtId = (await prisma.district.create({ data: { code: fixture, name: '가상 증명사진 지구' } })).id;
  for (const suffix of ['a', 'b']) {
    const code = `${fixture}-${suffix}`;
    const local = await prisma.local.create({
      data: {
        districtId,
        code,
        slug: code,
        name: `가상 증명사진 ${suffix}`,
        verificationState: 'CONFIRMED',
        serviceEnabled: true,
      },
    });
    localIds.push(local.id);
  }
  [localId, otherLocalId] = localIds;

  member = await signup();
  viewer = await signup();
  admin = await signup();
  pending = await signup();
  otherLocalMember = await signup(otherLocalId);

  await prisma.localMembership.create({
    data: { userId: member.id, localId, status: 'ACTIVE' },
  });
  await prisma.localMembership.createMany({
    data: [
      { userId: viewer.id, localId, status: 'ACTIVE' },
      { userId: admin.id, localId, role: 'LOCAL_ADMIN', status: 'ACTIVE' },
      { userId: pending.id, localId, status: 'PENDING' },
      { userId: otherLocalMember.id, localId: otherLocalId, status: 'ACTIVE' },
    ],
  });
});

afterAll(async () => {
  try {
    useObjectStorage('default');
    await app?.close();
    const userId = { in: userIds };
    const localIdIn = { in: localIds };
    const memberProfileId = { in: profileIds };
    await prisma.$transaction([
      prisma.auditLog.deleteMany({ where: { actorUserId: userId, localId: localIdIn } }),
      prisma.fileObject.deleteMany({ where: { id: { in: fileObjectIds } } }),
      prisma.fileObject.deleteMany({ where: { localId: localIdIn } }),
      prisma.privacySetting.deleteMany({ where: { memberProfileId, localId: localIdIn } }),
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

describe('로컬 증명사진 API', () => {
  it('MIME·size 거절·크롭 비율·키 prefix 403·다른 로컬 403·PENDING 403', async () => {
    const target = await createProfile(member.id);

    expectError(await requestUploadUrl(member, { kind: 'original', mimeType: 'image/gif', size: 1024 }), 400, 'UNSUPPORTED_TYPE');
    expect((await requestUploadUrl(member, { kind: 'original', mimeType: 'image/webp', size: 1024 })).statusCode).toBe(200);
    expectError(await requestUploadUrl(member, { kind: 'original', mimeType: 'image/jpeg', size: 10_000_001 }), 400, 'FILE_TOO_LARGE');

    const original = await requestUploadUrl(member, { kind: 'original', mimeType: 'image/jpeg', size: 1200 });
    const cropped = await requestUploadUrl(member, { kind: 'cropped', mimeType: 'image/jpeg', size: 900 });
    expect(original.statusCode).toBe(200);
    expect(cropped.statusCode).toBe(200);
    const originalJson = original.json() as { key: string; fileObjectId: string };
    const croppedJson = cropped.json() as { key: string; fileObjectId: string };
    fileObjectIds.push(originalJson.fileObjectId, croppedJson.fileObjectId);

    storage.put(originalJson.key, jpegBody(1200));
    storage.put(croppedJson.key, jpegBody(900));

    expectError(
      await commitPhoto(member, {
        originalKey: originalJson.key,
        croppedKey: croppedJson.key,
        crop: { x: 0, y: 0, width: 300, height: 500 },
      }),
      400,
      'INVALID_CROP',
    );

    const foreignKey = `${storage.prefixEnv}/local/${otherLocalId}/member-photos/${target.id}/deadbeef`;
    expectError(
      await commitPhoto(member, {
        originalKey: foreignKey,
        croppedKey: croppedJson.key,
        crop: { x: 0, y: 0, width: 300, height: 400 },
      }),
      403,
      'LOCAL_FORBIDDEN',
    );

    expectError(await requestUploadUrl(member, { kind: 'original', mimeType: 'image/jpeg', size: 1000 }, otherLocalId), 403, 'LOCAL_NOT_MEMBER');
    expectError(await requestUploadUrl(pending, { kind: 'original', mimeType: 'image/jpeg', size: 1000 }), 403, 'LOCAL_PENDING');
  });

  it('비공개 photo 거절·본인·관리자 허용·original 일반 거절·삭제·deletedAt·hasPhoto', async () => {
    const target = await createProfile(member.id);

    const original = await requestUploadUrl(member, { kind: 'original', mimeType: 'image/jpeg', size: 1500 });
    const cropped = await requestUploadUrl(member, { kind: 'cropped', mimeType: 'image/jpeg', size: 1000 });
    const originalJson = original.json() as { key: string; fileObjectId: string };
    const croppedJson = cropped.json() as { key: string; fileObjectId: string };
    fileObjectIds.push(originalJson.fileObjectId, croppedJson.fileObjectId);
    storage.put(originalJson.key, jpegBody(1500));
    storage.put(croppedJson.key, jpegBody(1000));

    const commitRes = await commitPhoto(member, {
      originalKey: originalJson.key,
      croppedKey: croppedJson.key,
      crop: { x: 10, y: 5, width: 300, height: 400 },
    });
    expect(commitRes.statusCode).toBe(200);

    const oldOriginalId = originalJson.fileObjectId;
    const oldCroppedId = croppedJson.fileObjectId;

    const original2 = await requestUploadUrl(member, { kind: 'original', mimeType: 'image/jpeg', size: 1600 });
    const cropped2 = await requestUploadUrl(member, { kind: 'cropped', mimeType: 'image/jpeg', size: 1100 });
    const o2 = original2.json() as { key: string; fileObjectId: string };
    const c2 = cropped2.json() as { key: string; fileObjectId: string };
    fileObjectIds.push(o2.fileObjectId, c2.fileObjectId);
    storage.put(o2.key, jpegBody(1600));
    storage.put(c2.key, jpegBody(1100));
    await commitPhoto(member, {
      originalKey: o2.key,
      croppedKey: c2.key,
      crop: { x: 0, y: 0, width: 300, height: 400 },
    });

    const prevOriginal = await prisma.fileObject.findUniqueOrThrow({ where: { id: oldOriginalId } });
    const prevCropped = await prisma.fileObject.findUniqueOrThrow({ where: { id: oldCroppedId } });
    expect(prevOriginal.deletedAt).not.toBeNull();
    expect(prevCropped.deletedAt).not.toBeNull();

    await prisma.privacySetting.create({
      data: { localId, memberProfileId: target.id, fieldKey: 'photo', visibility: 'PRIVATE' },
    });

    expectError(
      await app.inject({
        method: 'GET',
        url: `/api/local/${localId}/members/${target.id}/photo?variant=cropped`,
        headers: viewer.headers,
      }),
      403,
      'LOCAL_FORBIDDEN',
    );

    const selfPhoto = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/members/${target.id}/photo?variant=cropped`,
      headers: member.headers,
    });
    expect(selfPhoto.statusCode).toBe(200);

    const adminPhoto = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/members/${target.id}/photo?variant=cropped`,
      headers: admin.headers,
    });
    expect(adminPhoto.statusCode).toBe(200);

    expectError(
      await app.inject({
        method: 'GET',
        url: `/api/local/${localId}/members/${target.id}/photo?variant=original`,
        headers: viewer.headers,
      }),
      403,
      'LOCAL_FORBIDDEN',
    );

    const adminOriginal = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/members/${target.id}/photo?variant=original`,
      headers: admin.headers,
    });
    expect(adminOriginal.statusCode).toBe(200);

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/local/${localId}/me/photo`,
      headers: member.headers,
    });
    expect(del.statusCode).toBe(200);

    const detail = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/members/${target.id}`,
      headers: member.headers,
    });
    expect((detail.json() as { hasPhoto: boolean }).hasPhoto).toBe(false);
  });

  it('동일 업로드 쌍의 중복 commit 은 거절하고 사진은 유지된다', async () => {
    const target = await createProfile(member.id);

    const original = await requestUploadUrl(member, { kind: 'original', mimeType: 'image/jpeg', size: 1400 });
    const cropped = await requestUploadUrl(member, { kind: 'cropped', mimeType: 'image/jpeg', size: 950 });
    const originalJson = original.json() as { key: string; fileObjectId: string };
    const croppedJson = cropped.json() as { key: string; fileObjectId: string };
    fileObjectIds.push(originalJson.fileObjectId, croppedJson.fileObjectId);
    storage.put(originalJson.key, jpegBody(1400));
    storage.put(croppedJson.key, jpegBody(950));

    const payload = {
      originalKey: originalJson.key,
      croppedKey: croppedJson.key,
      crop: { x: 0, y: 0, width: 300, height: 400 },
    };

    const first = await commitPhoto(member, payload);
    expect(first.statusCode).toBe(200);

    const duplicate = await commitPhoto(member, payload);
    expect([403, 409]).toContain(duplicate.statusCode);
    if (duplicate.statusCode === 409) {
      expectError(duplicate, 409, 'PHOTO_COMMIT_CONFLICT');
    } else {
      expectError(duplicate, 403, 'LOCAL_FORBIDDEN');
    }

    const originalFile = await prisma.fileObject.findUniqueOrThrow({ where: { id: originalJson.fileObjectId } });
    const croppedFile = await prisma.fileObject.findUniqueOrThrow({ where: { id: croppedJson.fileObjectId } });
    expect(originalFile.status).toBe('READY');
    expect(croppedFile.status).toBe('READY');
    expect(originalFile.deletedAt).toBeNull();
    expect(croppedFile.deletedAt).toBeNull();

    const photo = await app.inject({
      method: 'GET',
      url: `/api/local/${localId}/members/${target.id}/photo?variant=cropped`,
      headers: member.headers,
    });
    expect(photo.statusCode).toBe(200);

    const concurrentOriginal = await requestUploadUrl(member, { kind: 'original', mimeType: 'image/jpeg', size: 1500 });
    const concurrentCropped = await requestUploadUrl(member, { kind: 'cropped', mimeType: 'image/jpeg', size: 1000 });
    const co = concurrentOriginal.json() as { key: string; fileObjectId: string };
    const cc = concurrentCropped.json() as { key: string; fileObjectId: string };
    fileObjectIds.push(co.fileObjectId, cc.fileObjectId);
    storage.put(co.key, jpegBody(1500));
    storage.put(cc.key, jpegBody(1000));

    const concurrentPayload = {
      originalKey: co.key,
      croppedKey: cc.key,
      crop: { x: 5, y: 5, width: 300, height: 400 },
    };

    const [r1, r2] = await Promise.all([
      commitPhoto(member, concurrentPayload),
      commitPhoto(member, concurrentPayload),
    ]);
    const statuses = [r1.statusCode, r2.statusCode].sort();
    // 동시 요청은 경합 시점에 따라 403(대기 파일 없음) 또는 409(점유 충돌)로 거절된다.
    expect(statuses[0]).toBe(200);
    expect([403, 409]).toContain(statuses[1]);
    const loser = r1.statusCode === 200 ? r2 : r1;
    expect([403, 409]).toContain(loser.statusCode);
    if (loser.statusCode === 409) {
      expectError(loser, 409, 'PHOTO_COMMIT_CONFLICT');
    } else {
      expectError(loser, 403, 'LOCAL_FORBIDDEN');
    }

    const after = await prisma.fileObject.findMany({
      where: { id: { in: [co.fileObjectId, cc.fileObjectId] } },
    });
    const readyCount = after.filter((f) => f.status === 'READY' && f.deletedAt === null).length;
    expect(readyCount).toBe(2);
  });
});

describe('MemberPhoto 모바일 소스', () => {
  it('3:4 박스와 실루엣 토큰을 포함한다', () => {
    const photo = readFileSync(
      new URL('../../../gathering-mobile/src/features/local/MemberPhoto.tsx', import.meta.url),
      'utf8',
    );
    const crop = readFileSync(
      new URL('../../../gathering-mobile/src/features/local/member-photo-crop.ts', import.meta.url),
      'utf8',
    );
    expect(photo).toMatch(/assertAspect3x4/);
    expect(photo).toMatch(/status === 403/);
    expect(photo).toMatch(/'cropped'/);
    expect(photo).toMatch(/#edf2f6/);
    expect(photo).toMatch(/#66768a/);
    expect(crop).toMatch(/3\s*\/\s*4/);
  });
});