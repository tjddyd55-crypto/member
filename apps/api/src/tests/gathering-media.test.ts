import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { STORAGE_QUOTA_BYTES, UPLOAD_INTENT_TTL_MS } from '@member/gathering-domain';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { gatheringAuthLimiter, gatheringUploadLimiter } from '../modules/gathering/rate-limit.js';
import { MemoryObjectStorage } from '../modules/gathering/storage/memory.js';
import { loadBillableUsage } from '../modules/gathering/storage/usage.js';
import { useObjectStorage } from '../modules/gathering/storage/r2.js';

let app: FastifyInstance;
let storage: MemoryObjectStorage;
const userIds: string[] = [];
const groupIds: string[] = [];

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  app = await buildApp();
  await app.ready();
});

beforeEach(() => {
  gatheringAuthLimiter.reset();
  storage = new MemoryObjectStorage();
  useObjectStorage(storage);
  gatheringUploadLimiter.reset();
});

afterAll(async () => {
  useObjectStorage('default');
  await cleanup();
  await app.close();
  await prisma.$disconnect();
});

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

function jpeg(size: number) {
  const body = Buffer.alloc(size, 1);
  body[0] = 0xff;
  body[1] = 0xd8;
  body[2] = 0xff;
  return body;
}

async function register(name: string) {
  const phone = `010${Math.floor(10000000 + Math.random() * 89999999)}`;
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      name,
      phone,
      password: 'Passw0rd!',
      localJcName: '서울테스트',
      directoryConsent: true,
      birthDate: '1990-01-15',
      sex: 'MALE',
    },
  });
  expect(res.statusCode).toBe(200);
  userIds.push(res.json().user.id);
  return res.json() as { tokens: { accessToken: string }; user: { id: string } };
}

async function createGroup(token: string, name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/gathering/groups',
    headers: auth(token),
    payload: { name },
  });
  expect(res.statusCode).toBe(200);
  groupIds.push(res.json().id);
  return res.json() as { id: string };
}

async function join(ownerToken: string, memberToken: string, groupId: string) {
  const invite = await app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/invites`,
    headers: auth(ownerToken),
    payload: { requiresApproval: false },
  });
  expect(invite.statusCode).toBe(200);
  const accepted = await app.inject({
    method: 'POST',
    url: `/api/gathering/invites/${invite.json().token}/accept`,
    headers: auth(memberToken),
    payload: { directoryConsent: true },
  });
  expect(accepted.statusCode).toBe(200);
}

async function grantPass(groupId: string, userId: string) {
  const now = new Date();
  await prisma.gatheringSubscription.create({
    data: {
      groupId,
      status: 'ACTIVE',
      source: 'COMPLIMENTARY',
      approvedByUserId: userId,
      approvedAt: now,
      startsAt: new Date(now.getTime() - 60_000),
      expiresAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
    },
  });
}

async function createEvent(token: string, groupId: string, startsAt: string) {
  const res = await app.inject({
    method: 'POST',
    url: `/api/gathering/groups/${groupId}/events`,
    headers: auth(token),
    payload: { title: '앨범 행사', startsAt },
  });
  expect(res.statusCode).toBe(200);
  return res.json() as { id: string };
}

describe('행사 사진·영상', () => {
  it('이용권이 없는 모임에서도 지난 행사에 사진·영상을 예약하고 사진을 앨범에서 확인한다', async () => {
    const owner = await register('지난행사회장');
    const member = await register('지난행사회원');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '지난 행사 사진');
    await join(token, member.tokens.accessToken, group.id);
    await grantPass(group.id, owner.user.id);
    const event = await createEvent(token, group.id, new Date(Date.now() - 3 * 86400000).toISOString());
    await prisma.gatheringEvent.update({
      where: { id: event.id },
      data: { endsAt: new Date(Date.now() - 2 * 86400000) },
    });
    await prisma.gatheringSubscriptionAudit.deleteMany({ where: { groupId: group.id } });
    await prisma.gatheringSubscription.deleteMany({ where: { groupId: group.id } });
    const videoReservation = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(member.tokens.accessToken),
      payload: { items: [{ kind: 'VIDEO', mimeType: 'video/mp4', sizeBytes: 32, durationMs: 5000 }] },
    });
    expect(videoReservation.statusCode).toBe(200);
    const result = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(member.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    expect(result.statusCode).toBe(200);
    const item = result.json().items[0];
    expect(item.uploadUrl).toContain('https://storage.test/put/');
    const row = await prisma.gatheringMediaAsset.findUniqueOrThrow({ where: { id: item.id } });
    storage.put(`${row.storageKey}-pending`, jpeg(32));
    const albumUrl = `/api/gathering/groups/${group.id}/events/${event.id}/media`;
    const ready = await app.inject({
      method: 'POST',
      url: `${albumUrl}/${item.id}/complete`,
      headers: auth(member.tokens.accessToken),
      payload: { sizeBytes: 32 },
    });
    expect(ready.statusCode).toBe(200);
    const album = await app.inject({ method: 'GET', url: albumUrl, headers: auth(token) });
    expect(album.statusCode).toBe(200);
    expect(album.json().items).toMatchObject([{ id: item.id, kind: 'PHOTO' }]);
  });

  it('mixes album cards by KST day and creation time and includes folder-only years', async () => {
    const owner = await register('앨범정렬');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '앨범정렬모임');
    const december = await createEvent(token, group.id, '2026-12-10T09:00:00.000Z');
    const november = await createEvent(token, group.id, '2026-11-17T10:00:00.000Z');
    await prisma.gatheringEvent.update({
      where: { id: december.id },
      data: { title: '송년의밤', createdAt: new Date('2026-10-01T00:00:00.000Z') },
    });
    await prisma.gatheringEvent.update({
      where: { id: november.id },
      data: { title: '이사회', createdAt: new Date('2026-11-01T00:00:00.000Z') },
    });
    const createFolder = (title: string, createdAt: string) =>
      prisma.gatheringMediaFolder.create({
        data: {
          groupId: group.id,
          createdByUserId: owner.user.id,
          title,
          createdAt: new Date(createdAt),
        },
      });
    const folder = await createFolder('11월 폴더', '2026-11-16T15:30:00.000Z');
    const oldFolder = await createFolder('2025 폴더', '2024-12-31T15:30:00.000Z');

    const get = async (query = '') => {
      const res = await app.inject({
        method: 'GET',
        url: `/api/gathering/groups/${group.id}/albums${query}`,
        headers: auth(token),
      });
      expect(res.statusCode).toBe(200);
      return res.json();
    };
    const expected = [
      expect.objectContaining({ type: 'event', eventId: december.id }),
      expect.objectContaining({ type: 'folder', folderId: folder.id }),
      expect.objectContaining({
        type: 'event',
        eventId: november.id,
        createdAt: '2026-11-01T00:00:00.000Z',
      }),
    ];
    const oldCard = expect.objectContaining({ type: 'folder', folderId: oldFolder.id });
    const all = await get();
    expect(all.items).toEqual([...expected, oldCard]);
    expect(all.years).toEqual([
      { year: 2026, photoCount: 0, videoCount: 0 },
      { year: 2025, photoCount: 0, videoCount: 0 },
    ]);
    const currentYear = await get('?year=2026');
    expect(currentYear.items).toEqual(expected);
    expect(currentYear.folders).toEqual([expect.objectContaining({ folderId: folder.id })]);
    const folderOnly = await get('?year=2025');
    expect(folderOnly.items).toEqual([oldCard]);
    expect(folderOnly.events).toEqual([]);
  });

  it('영상 포스터는 활성 업로더·관리자만 올리며 목록과 다운로드에 노출한다', async () => {
    const owner = await register('포스터회장');
    const uploader = await register('포스터업로더');
    const member = await register('포스터회원');
    const outsider = await register('포스터외부');
    const group = await createGroup(owner.tokens.accessToken, '포스터모임');
    await join(owner.tokens.accessToken, uploader.tokens.accessToken, group.id);
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const event = await createEvent(owner.tokens.accessToken, group.id, '2026-04-01T00:00:00.000Z');
    const folder = await prisma.gatheringMediaFolder.create({
      data: { groupId: group.id, title: '포스터폴더', createdByUserId: owner.user.id },
    });
    const make = (kind: 'PHOTO' | 'VIDEO') =>
      prisma.gatheringMediaAsset.create({
        data: {
          groupId: group.id,
          eventId: event.id,
          folderId: folder.id,
          uploaderUserId: uploader.user.id,
          kind,
          mimeType: kind === 'VIDEO' ? 'video/mp4' : 'image/jpeg',
          sizeBytes: 32n,
          storageKey: `test/poster/${Math.random()}`,
          status: 'READY',
        },
      });
    const video = await make('VIDEO');
    const photo = await make('PHOTO');
    const base = `/api/gathering/groups/${group.id}`;
    const post = (token: string, id: string, action: string) =>
      app.inject({
        method: 'POST',
        url: `${base}/media/${id}/${action}`,
        headers: auth(token),
        ...(action === 'poster-upload' ? { payload: { sizeBytes: 32 } } : {}),
      });
    for (const action of ['poster-upload', 'poster-complete']) {
      expect((await post(outsider.tokens.accessToken, video.id, action)).statusCode).toBe(404);
      expect((await post(member.tokens.accessToken, video.id, action)).statusCode).toBe(403);
      expect((await post(uploader.tokens.accessToken, photo.id, action)).statusCode).toBe(400);
    }
    const signed = await post(uploader.tokens.accessToken, video.id, 'poster-upload');
    expect(signed.statusCode).toBe(200);
    expect(signed.json()).toMatchObject({
      headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '32' },
      uploadUrl: expect.stringContaining(encodeURIComponent(`${video.storageKey}.poster.jpg`)),
      expiresAt: expect.any(String),
    });
    expect((await post(owner.tokens.accessToken, video.id, 'poster-upload')).statusCode).toBe(200);
    expect((await post(uploader.tokens.accessToken, video.id, 'poster-complete')).statusCode).toBe(
      409,
    );
    const list = (path: string) =>
      app.inject({
        method: 'GET',
        url: `${base}${path}`,
        headers: auth(uploader.tokens.accessToken),
      });
    expect(
      (await list(`/events/${event.id}/media`))
        .json()
        .items.find((row: { id: string }) => row.id === video.id).hasPoster,
    ).toBe(false);
    storage.put(`${video.storageKey}.poster.jpg`, jpeg(32));
    expect((await post(uploader.tokens.accessToken, video.id, 'poster-complete')).statusCode).toBe(
      200,
    );
    expect((await list(`/media/${video.id}/download`)).json().posterUrl).toContain(
      encodeURIComponent(`${video.storageKey}.poster.jpg`),
    );
    for (const path of [`/events/${event.id}/media`, `/folders/${folder.id}/media`]) {
      expect(
        (await list(path)).json().items.find((row: { id: string }) => row.id === video.id)
          .hasPoster,
      ).toBe(true);
    }
    expect(
      await prisma.gatheringAuditLog.count({
        where: { targetId: video.id, action: 'GATHERING_MEDIA_POSTER_COMPLETE' },
      }),
    ).toBe(1);
    useObjectStorage('unconfigured');
    for (const action of ['poster-upload', 'poster-complete'])
      expect((await post(uploader.tokens.accessToken, video.id, action)).statusCode).toBe(503);
    useObjectStorage(storage);
    await prisma.gatheringMembership.update({
      where: { groupId_userId: { groupId: group.id, userId: uploader.user.id } },
      data: { status: 'SUSPENDED' },
    });
    for (const action of ['poster-upload', 'poster-complete'])
      expect((await post(uploader.tokens.accessToken, video.id, action)).statusCode).toBe(403);
    await prisma.gatheringMembership.update({
      where: { groupId_userId: { groupId: group.id, userId: uploader.user.id } },
      data: { status: 'ACTIVE' },
    });
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `${base}/media/${video.id}`,
          headers: auth(owner.tokens.accessToken),
        })
      ).statusCode,
    ).toBe(200);
    expect(storage.objects.has(`${video.storageKey}.poster.jpg`)).toBe(false);
    // Interrupted uploads have an object without a recorded posterStorageKey.
    for (const hasPosterObject of [true, false]) {
      const interrupted = await make('VIDEO');
      expect(interrupted.posterStorageKey).toBeNull();
      const posterKey = `${interrupted.storageKey}.poster.jpg`;
      if (hasPosterObject) storage.put(posterKey, jpeg(32));
      const remove = vi.spyOn(storage, 'remove').mockImplementation(async (key) => {
        if (key === posterKey && !storage.objects.has(key)) throw new Error('Object missing');
        storage.objects.delete(key);
      });
      try {
        const deleted = await app.inject({
          method: 'DELETE',
          url: `${base}/media/${interrupted.id}`,
          headers: auth(owner.tokens.accessToken),
        });
        expect(deleted.statusCode).toBe(200);
        expect(remove).toHaveBeenCalledWith(posterKey);
        expect(storage.objects.has(posterKey)).toBe(false);
        expect(
          await prisma.gatheringMediaAsset.findUniqueOrThrow({ where: { id: interrupted.id } }),
        ).toMatchObject({ status: 'DELETED', deletedAt: expect.any(Date) });
      } finally {
        remove.mockRestore();
      }
    }
    for (const action of ['poster-upload', 'poster-complete'])
      expect((await post(uploader.tokens.accessToken, video.id, action)).statusCode).toBe(404);
  });

  it('삭제 집계를 갱신하고 폴더 삭제는 행사 연결 레거시 자산을 보존한다', async () => {
    const owner = await register('삭제집계');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '삭제집계모임');
    const event = await createEvent(token, group.id, '2026-04-01T00:00:00.000Z');
    const folder = await prisma.gatheringMediaFolder.create({
      data: { groupId: group.id, title: '집계폴더', createdByUserId: owner.user.id },
    });
    const base = `/api/gathering/groups/${group.id}`;
    const get = async (path: string) => {
      const res = await app.inject({ method: 'GET', url: `${base}${path}`, headers: auth(token) });
      expect(res.statusCode).toBe(200);
      return res.json();
    };
    const make = (
      kind: 'PHOTO' | 'VIDEO',
      status: 'READY' | 'DELETED' = 'READY',
      deletedAt: Date | null = null,
      assetEventId: string | null = event.id,
    ) =>
      prisma.gatheringMediaAsset.create({
        data: {
          groupId: group.id,
          eventId: assetEventId,
          folderId: folder.id,
          uploaderUserId: owner.user.id,
          kind,
          mimeType: kind === 'PHOTO' ? 'image/jpeg' : 'video/mp4',
          sizeBytes: 32n,
          storageKey: `test/count/${Math.random()}`,
          status,
          deletedAt,
        },
      });
    const photo = await make('PHOTO');
    const video = await make('VIDEO');
    // Legacy inconsistent deletion markers must each exclude an asset.
    await make('PHOTO', 'DELETED');
    await make('VIDEO', 'READY', new Date());
    const check = async (photos: number, videos: number) => {
      expect((await loadBillableUsage(prisma, group.id, new Date())).mediaBytes).toBe(
        (photos + videos) * 32,
      );
      const albums = await get('/albums');
      expect(
        albums.events.find((row: { eventId: string }) => row.eventId === event.id),
      ).toMatchObject({
        photoCount: photos,
        videoCount: videos,
        startsAt: '2026-04-01T00:00:00.000Z',
      });
      expect(albums.folders[0]).toMatchObject({
        createdAt: folder.createdAt.toISOString(),
        photoCount: photos,
        videoCount: videos,
        canManage: true,
      });
      const contents = await get(`/folders/${folder.id}/media`);
      expect(contents.folder).toMatchObject({ photoCount: photos, videoCount: videos });
      expect(contents.items).toHaveLength(photos + videos);
      expect((await get(`/events/${event.id}/media`)).items).toHaveLength(photos + videos);
      expect(
        albums.years.reduce(
          (n: number, row: { photoCount: number; videoCount: number }) =>
            n + row.photoCount + row.videoCount,
          0,
        ),
      ).toBe(2 * (photos + videos));
    };
    await check(1, 1);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `${base}/media/${photo.id}`,
          headers: auth(token),
        })
      ).statusCode,
    ).toBe(200);
    await check(0, 1);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `${base}/events/${event.id}/media/delete`,
          headers: auth(token),
          payload: { assetIds: [video.id] },
        })
      ).statusCode,
    ).toBe(200);
    await check(0, 0);
    const shared = await make('PHOTO');
    const folderOnly = await make('PHOTO', 'READY', null, null);
    for (const row of [shared, folderOnly]) {
      storage.put(row.storageKey, jpeg(32));
      storage.put(`${row.storageKey}-pending`, jpeg(32));
    }
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `${base}/folders/${folder.id}`,
          headers: auth(token),
        })
      ).statusCode,
    ).toBe(200);
    expect((await loadBillableUsage(prisma, group.id, new Date())).mediaBytes).toBe(32);
    expect((await get('/albums')).folders).toEqual([]);
    expect(
      (await get(`/events/${event.id}/media`)).items.map((row: { id: string }) => row.id),
    ).toEqual([shared.id]);
    expect((await get('/albums')).events[0]).toMatchObject({ photoCount: 1, videoCount: 0 });
    expect(
      await prisma.gatheringMediaAsset.findUniqueOrThrow({ where: { id: shared.id } }),
    ).toMatchObject({ eventId: event.id, status: 'READY', deletedAt: null });
    expect(
      await prisma.gatheringMediaAsset.findUniqueOrThrow({ where: { id: folderOnly.id } }),
    ).toMatchObject({ status: 'DELETED', deletedAt: expect.any(Date) });
    for (const key of [shared.storageKey, `${shared.storageKey}-pending`])
      expect(storage.objects.has(key)).toBe(true);
    for (const key of [folderOnly.storageKey, `${folderOnly.storageKey}-pending`])
      expect(storage.objects.has(key)).toBe(false);
    expect(
      await prisma.gatheringAuditLog.count({
        where: { targetId: shared.id, action: 'GATHERING_MEDIA_DELETE' },
      }),
    ).toBe(0);
    expect(
      await prisma.gatheringAuditLog.count({
        where: { targetId: folderOnly.id, action: 'GATHERING_MEDIA_DELETE' },
      }),
    ).toBe(1);
  });

  it('빈 JSON 본문 DELETE를 허용하고 잘못된 JSON과 필수 본문 누락은 거부한다', async () => {
    const owner = await register('빈본문삭제');
    const token = owner.tokens.accessToken;
    const group = await createGroup(token, '빈본문삭제모임');
    const url = `/api/gathering/groups/${group.id}/folders`;
    const headers = { ...auth(token), 'content-type': 'application/json' };
    const folder = await app.inject({
      method: 'POST',
      url,
      headers,
      payload: { title: '삭제할 폴더' },
    });
    expect(folder.statusCode).toBe(200);

    const malformed = await app.inject({
      method: 'DELETE',
      url: `${url}/${folder.json().id}`,
      headers,
      payload: '{',
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json().error.code).toBe('FST_ERR_CTP_INVALID_JSON_BODY');

    const oversized = await app.inject({
      method: 'DELETE',
      url: `${url}/${folder.json().id}`,
      headers,
      payload: JSON.stringify('x'.repeat(1024 * 1024)),
    });
    expect(oversized.statusCode).toBe(413);
    expect(oversized.json().error.code).toBe('FST_ERR_CTP_BODY_TOO_LARGE');

    const deleted = await app.inject({
      method: 'DELETE',
      url: `${url}/${folder.json().id}`,
      headers,
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toEqual({ ok: true });

    const missing = await app.inject({ method: 'POST', url, headers });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('회원은 서명 업로드 뒤 확인해야 목록에 보이고, 다른 모임은 받지 못한다', async () => {
    const owner = await register('사진회장');
    const member = await register('사진회원');
    const outsider = await register('사진외부');
    const group = await createGroup(owner.tokens.accessToken, '사진 모임');
    await createGroup(outsider.tokens.accessToken, '다른 사진 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    await grantPass(group.id, owner.user.id);
    const event = await createEvent(owner.tokens.accessToken, group.id, '2026-12-31T15:30:00.000Z');

    const blocked = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(outsider.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    expect(blocked.statusCode).toBe(404);

    const created = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(member.tokens.accessToken),
      payload: {
        items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32, originalName: '행사.jpg' }],
      },
    });
    expect(created.statusCode).toBe(200);
    const item = created.json().items[0];
    expect(item.uploadUrl).toContain('https://storage.test/put/');
    expect(item.headers['Content-Length']).toBe('32');
    const stored = await prisma.gatheringMediaAsset.findUniqueOrThrow({ where: { id: item.id } });
    expect(stored.storageKey).toBe(
      `test/gatherings/${group.id}/events/${event.id}/photos/${stored.storageKey.split('/').at(-1)}`,
    );
    expect(stored.status).toBe('PENDING');

    const missing = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/${item.id}/complete`,
      headers: auth(member.tokens.accessToken),
      payload: { sizeBytes: 32 },
    });
    expect(missing.statusCode).toBe(409);
    expect(missing.json().error.code).toBe('OBJECT_MISSING');

    storage.put(`${stored.storageKey}-pending`, jpeg(32));
    const ready = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/${item.id}/complete`,
      headers: auth(member.tokens.accessToken),
      payload: { sizeBytes: 32 },
    });
    expect(ready.statusCode).toBe(200);
    const again = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/${item.id}/complete`,
      headers: auth(member.tokens.accessToken),
      payload: { sizeBytes: 32 },
    });
    expect(again.statusCode).toBe(200);
    expect(storage.objects.has(stored.storageKey)).toBe(true);
    expect(storage.objects.has(`${stored.storageKey}-pending`)).toBe(false);
    storage.put(stored.storageKey, jpeg(16));
    const tampered = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/${item.id}/complete`,
      headers: auth(member.tokens.accessToken),
      payload: { sizeBytes: 32 },
    });
    expect(tampered.statusCode).toBe(409);
    expect(tampered.json().error.code).toBe('SIZE_MISMATCH');

    const list = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(list.json().items).toHaveLength(1);
    const download = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/media/${item.id}/download`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(download.statusCode).toBe(200);
    expect(download.json().url).toContain('https://storage.test/get/');

    const recoveredUpload = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(member.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    const recoveredId = recoveredUpload.json().items[0].id as string;
    const recoveredRow = await prisma.gatheringMediaAsset.findUniqueOrThrow({
      where: { id: recoveredId },
    });
    storage.put(recoveredRow.storageKey, jpeg(32));
    const recovered = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/${recoveredId}/complete`,
      headers: auth(member.tokens.accessToken),
      payload: { sizeBytes: 32 },
    });
    expect(recovered.statusCode).toBe(200);
    const recoveredAsset = await prisma.gatheringMediaAsset.findUniqueOrThrow({
      where: { id: recoveredId },
    });
    expect(recoveredAsset.status).toBe('READY');
    const hidden = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/media/${item.id}/download`,
      headers: auth(outsider.tokens.accessToken),
    });
    expect(hidden.statusCode).toBe(404);

    const albums = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/albums?year=2027`,
      headers: auth(member.tokens.accessToken),
    });
    expect(albums.json().events).toHaveLength(1);
    expect(albums.json().years[0].year).toBe(2027);
  });

  it('이용권이 없어도 올리고, 형식이 다르거나 한도를 넘으면 거절한다', async () => {
    const owner = await register('제한회장');
    const group = await createGroup(owner.tokens.accessToken, '제한 모임');
    const event = await createEvent(owner.tokens.accessToken, group.id, '2026-06-01T03:00:00.000Z');
    const noPass = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(owner.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    expect(noPass.statusCode).toBe(200);
    const folder = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/folders`,
      headers: auth(owner.tokens.accessToken),
      payload: { title: '이용권 없는 폴더' },
    });
    expect(folder.statusCode).toBe(200);
    const folderUpload = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/folders/${folder.json().id}/media/uploads`,
      headers: auth(owner.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    expect(folderUpload.statusCode).toBe(200);
    const link = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/upload-links`,
      headers: auth(owner.tokens.accessToken),
      payload: { eventId: event.id },
    });
    expect(link.statusCode).toBe(200);
    const guest = await app.inject({
      method: 'POST',
      url: `/api/gathering/public/uploads/${link.json().token}/reserve`,
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    expect(guest.statusCode).toBe(200);

    await grantPass(group.id, owner.user.id);
    const video = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(owner.tokens.accessToken),
      payload: {
        items: [
          { kind: 'VIDEO', mimeType: 'video/mp4', sizeBytes: 32, durationMs: 5 * 60 * 1000 + 1 },
        ],
      },
    });
    expect(video.statusCode).toBe(400);
    expect(video.json().error.code).toBe('VIDEO_TOO_LONG');

    await prisma.gatheringMediaAsset.create({
      data: {
        groupId: group.id,
        eventId: event.id,
        uploaderUserId: owner.user.id,
        kind: 'PHOTO',
        storageKey: `test/gatherings/${group.id}/events/${event.id}/photos/filled`,
        mimeType: 'image/jpeg',
        sizeBytes: BigInt(STORAGE_QUOTA_BYTES - 10),
        status: 'READY',
      },
    });
    const quota = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(owner.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    expect(quota.statusCode).toBe(409);
    expect(quota.json().error.code).toBe('QUOTA_EXCEEDED');
  });

  it('내용이 다르면 확정을 거절하고, 본인 또는 총무만 지운다', async () => {
    const owner = await register('삭제회장');
    const member = await register('삭제회원');
    const other = await register('삭제다른');
    const group = await createGroup(owner.tokens.accessToken, '삭제 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    await join(owner.tokens.accessToken, other.tokens.accessToken, group.id);
    await grantPass(group.id, owner.user.id);
    const event = await createEvent(owner.tokens.accessToken, group.id, '2026-05-01T03:00:00.000Z');
    const created = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(member.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    const assetId = created.json().items[0].id as string;
    const row = await prisma.gatheringMediaAsset.findUniqueOrThrow({ where: { id: assetId } });
    storage.put(`${row.storageKey}-pending`, Buffer.alloc(32, 7));
    const spoofed = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/${assetId}/complete`,
      headers: auth(member.tokens.accessToken),
      payload: { sizeBytes: 32 },
    });
    expect(spoofed.statusCode).toBe(415);
    expect(storage.objects.has(`${row.storageKey}-pending`)).toBe(false);

    const retry = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(member.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    const secondId = retry.json().items[0].id as string;
    const second = await prisma.gatheringMediaAsset.findUniqueOrThrow({ where: { id: secondId } });
    storage.put(`${second.storageKey}-pending`, jpeg(32));
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/${secondId}/complete`,
      headers: auth(member.tokens.accessToken),
      payload: { sizeBytes: 32 },
    });
    const denied = await app.inject({
      method: 'DELETE',
      url: `/api/gathering/groups/${group.id}/media/${secondId}`,
      headers: auth(other.tokens.accessToken),
    });
    expect(denied.statusCode).toBe(403);
    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/gathering/groups/${group.id}/media/${secondId}`,
      headers: auth(member.tokens.accessToken),
    });
    expect(removed.statusCode).toBe(200);
    expect(storage.objects.has(second.storageKey)).toBe(false);

    await prisma.gatheringMediaAsset.update({
      where: { id: assetId },
      data: { createdAt: new Date(Date.now() - UPLOAD_INTENT_TTL_MS - 1000), status: 'PENDING' },
    });
    storage.put(`${row.storageKey}-pending`, jpeg(32));
    const expired = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/${assetId}/complete`,
      headers: auth(member.tokens.accessToken),
      payload: { sizeBytes: 32 },
    });
    expect(expired.statusCode).toBe(409);
    expect(expired.json().error.code).toBe('UPLOAD_EXPIRED');
    expect(storage.objects.has(`${row.storageKey}-pending`)).toBe(false);
  });

  it('다중 삭제는 소속·권한을 전부 검증하고 중복 없이 저장소와 감사 기록을 정리한다', async () => {
    const owner = await register('일괄회장');
    const member = await register('일괄회원');
    const other = await register('일괄타인');
    const group = await createGroup(owner.tokens.accessToken, '일괄 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    await join(owner.tokens.accessToken, other.tokens.accessToken, group.id);
    const event = await createEvent(owner.tokens.accessToken, group.id, '2026-05-01T03:00:00.000Z');
    const another = await createEvent(
      owner.tokens.accessToken,
      group.id,
      '2026-05-02T03:00:00.000Z',
    );
    const foreign = await createGroup(other.tokens.accessToken, '다른 모임');
    const foreignEvent = await createEvent(
      other.tokens.accessToken,
      foreign.id,
      '2026-05-01T03:00:00.000Z',
    );
    const make = async (uploaderUserId: string, groupId = group.id, eventId = event.id) => {
      const row = await prisma.gatheringMediaAsset.create({
        data: {
          groupId,
          eventId,
          uploaderUserId,
          kind: 'PHOTO',
          mimeType: 'image/jpeg',
          sizeBytes: 32n,
          storageKey: `test/batch/${Math.random()}`,
          status: 'READY',
        },
      });
      storage.put(row.storageKey, jpeg(32));
      storage.put(`${row.storageKey}-pending`, jpeg(32));
      return row;
    };
    const own = await make(member.user.id);
    const theirs = await make(other.user.id);
    const wrongEvent = await make(member.user.id, group.id, another.id);
    const wrongGroup = await make(other.user.id, foreign.id, foreignEvent.id);
    const remove = vi.spyOn(storage, 'remove');
    const batch = (token: string, assetIds: string[]) =>
      app.inject({
        method: 'POST',
        url: `/api/gathering/groups/${group.id}/events/${event.id}/media/delete`,
        headers: auth(token),
        payload: { assetIds },
      });
    for (const wrong of [wrongEvent, wrongGroup]) {
      expect((await batch(owner.tokens.accessToken, [own.id, wrong.id])).statusCode).toBe(404);
    }
    expect((await batch(member.tokens.accessToken, [own.id, theirs.id])).statusCode).toBe(403);
    expect(remove).not.toHaveBeenCalled();
    expect(
      await prisma.gatheringMediaAsset.count({
        where: { id: { in: [own.id, theirs.id] }, deletedAt: null },
      }),
    ).toBe(2);
    const list = (token: string) =>
      app.inject({
        method: 'GET',
        url: `/api/gathering/groups/${group.id}/events/${event.id}/media`,
        headers: auth(token),
      });
    const memberItems = (await list(member.tokens.accessToken)).json().items;
    expect(memberItems.find((item: { id: string }) => item.id === own.id).canDelete).toBe(true);
    expect(memberItems.find((item: { id: string }) => item.id === theirs.id).canDelete).toBe(false);
    expect(
      (await list(owner.tokens.accessToken))
        .json()
        .items.every((item: { canDelete: boolean }) => item.canDelete),
    ).toBe(true);
    const removed = await batch(owner.tokens.accessToken, [own.id, theirs.id, own.id]);
    expect(removed.json()).toEqual({ ok: true, deleted: 2 });
    expect(remove).toHaveBeenCalledTimes(4);
    for (const row of [own, theirs]) {
      const deleted = await prisma.gatheringMediaAsset.findUniqueOrThrow({ where: { id: row.id } });
      expect(deleted.status).toBe('DELETED');
      expect(deleted.deletedAt).not.toBeNull();
      expect(remove).toHaveBeenCalledWith(row.storageKey);
      expect(remove).toHaveBeenCalledWith(`${row.storageKey}-pending`);
      expect(
        await prisma.gatheringAuditLog.count({
          where: { targetId: row.id, action: 'GATHERING_MEDIA_DELETE' },
        }),
      ).toBe(1);
    }
    const single = await make(member.user.id);
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/gathering/groups/${group.id}/media/${single.id}`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(deleted.statusCode).toBe(200);
    for (const assetIds of [[], Array(101).fill(single.id)])
      expect((await batch(owner.tokens.accessToken, assetIds)).statusCode).toBe(400);
  });

  it('신고는 회원이 하고 총무가 처리한다. 저장소가 없으면 503이다', async () => {
    const owner = await register('신고회장');
    const member = await register('신고회원');
    const group = await createGroup(owner.tokens.accessToken, '신고 모임');
    await join(owner.tokens.accessToken, member.tokens.accessToken, group.id);
    const secretary = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/officers`,
      headers: auth(owner.tokens.accessToken),
      payload: { userId: member.user.id, role: 'SECRETARY' },
    });
    expect(secretary.statusCode).toBe(200);
    await grantPass(group.id, owner.user.id);
    const event = await createEvent(owner.tokens.accessToken, group.id, '2026-04-01T03:00:00.000Z');
    const created = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(owner.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 24 }] },
    });
    const assetId = created.json().items[0].id as string;
    const row = await prisma.gatheringMediaAsset.findUniqueOrThrow({ where: { id: assetId } });
    storage.put(`${row.storageKey}-pending`, jpeg(24));
    await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/${assetId}/complete`,
      headers: auth(owner.tokens.accessToken),
      payload: { sizeBytes: 24 },
    });
    const report = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/media/${assetId}/reports`,
      headers: auth(member.tokens.accessToken),
      payload: { reason: '행사와 관계없는 사진입니다.' },
    });
    expect(report.statusCode).toBe(200);
    const memberList = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/media/reports`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(memberList.statusCode).toBe(200);
    const resolved = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/media/reports/${report.json().id}/resolve`,
      headers: auth(member.tokens.accessToken),
      payload: { status: 'RESOLVED' },
    });
    expect(resolved.statusCode).toBe(200);
    const moderated = await app.inject({
      method: 'DELETE',
      url: `/api/gathering/groups/${group.id}/media/${assetId}`,
      headers: auth(member.tokens.accessToken),
    });
    expect(moderated.statusCode).toBe(200);

    useObjectStorage('unconfigured');
    const unconfigured = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(owner.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 24 }] },
    });
    expect(unconfigured.statusCode).toBe(503);
    expect(unconfigured.json().error.code).toBe('STORAGE_UNCONFIGURED');
  });

  it('인계·이용권 만료와 무관하게 업로드하며 정지·용량·비회원 제한은 유지한다', async () => {
    const owner = await register('사진인계회장');
    const next = await register('사진차기회장');
    const outsider = await register('사진외부');
    const group = await createGroup(owner.tokens.accessToken, '사진 인계 모임');
    await join(owner.tokens.accessToken, next.tokens.accessToken, group.id);
    await grantPass(group.id, owner.user.id);
    const event = await createEvent(owner.tokens.accessToken, group.id, '2026-04-01T03:00:00.000Z');
    const folder = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/folders`,
      headers: auth(owner.tokens.accessToken),
      payload: { title: '인계 중 사진' },
    });
    expect(folder.statusCode).toBe(200);

    const reserve = (token = owner.tokens.accessToken) =>
      app.inject({
        method: 'POST',
        url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
        headers: auth(token),
        payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
      });
    const reserveFolder = () =>
      app.inject({
        method: 'POST',
        url: `/api/gathering/groups/${group.id}/folders/${folder.json().id}/media/uploads`,
        headers: auth(owner.tokens.accessToken),
        payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
      });

    expect((await reserve()).statusCode).toBe(200);
    const outsiderUpload = await reserve(outsider.tokens.accessToken);
    expect(outsiderUpload.statusCode).toBe(404);
    const noLink = await app.inject({
      method: 'POST',
      url: '/api/gathering/public/uploads/not-a-real-token/reserve',
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    expect(noLink.statusCode).toBe(404);

    const nominated = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/handover`,
      headers: auth(owner.tokens.accessToken),
      payload: { toUserId: next.user.id, idempotencyKey: `photo-handover-${group.id}` },
    });
    expect(nominated.statusCode).toBe(200);
    const duringNominate = await reserve();
    expect(duringNominate.statusCode).toBe(200);
    const handoverId = nominated.json().id as string;
    expect(
      (await prisma.gatheringHandover.findUniqueOrThrow({ where: { id: handoverId } })).status,
    ).toBe('NOMINATED');

    const accepted = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/handover/${handoverId}/accept`,
      headers: auth(next.tokens.accessToken),
    });
    expect(accepted.statusCode).toBe(200);
    expect((await reserve()).statusCode).toBe(200);
    expect((await reserveFolder()).statusCode).toBe(200);

    const preview = await app.inject({
      method: 'GET',
      url: `/api/gathering/groups/${group.id}/handover`,
      headers: auth(owner.tokens.accessToken),
    });
    const confirmed = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/handover/${handoverId}/confirm`,
      headers: auth(owner.tokens.accessToken),
      payload: preview.json().preview,
    });
    expect(confirmed.statusCode).toBe(200);
    expect((await reserve()).statusCode).toBe(200);

    const link = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/upload-links`,
      headers: auth(owner.tokens.accessToken),
      payload: { eventId: event.id },
    });
    expect(link.statusCode).toBe(200);
    const guest = await app.inject({
      method: 'POST',
      url: `/api/gathering/public/uploads/${link.json().token}/reserve`,
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    expect(guest.statusCode).toBe(200);

    const finalized = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/handover/${handoverId}/finalize`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(finalized.statusCode).toBe(200);
    expect((await reserve()).statusCode).toBe(200);
    expect(
      (await prisma.gatheringHandover.findUniqueOrThrow({ where: { id: handoverId } })).status,
    ).toBe('FINALIZED');

    await prisma.gatheringSubscription.updateMany({
      where: { groupId: group.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expired = await reserve();
    expect(expired.statusCode).toBe(200);
    expect((await reserveFolder()).statusCode).toBe(200);
    const expiredGuest = await app.inject({
      method: 'POST',
      url: `/api/gathering/public/uploads/${link.json().token}/reserve`,
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 32 }] },
    });
    expect(expiredGuest.statusCode).toBe(200);
    await prisma.gatheringGroup.update({ where: { id: group.id }, data: { suspendedAt: new Date() } });
    const suspended = await reserve();
    expect(suspended.statusCode).toBe(409);
    expect(suspended.json().error.code).toBe('SUSPENDED');
    expect((await reserveFolder()).json().error.code).toBe('SUSPENDED');
    await prisma.gatheringGroup.update({ where: { id: group.id }, data: { suspendedAt: null } });

    await prisma.gatheringSubscription.updateMany({
      where: { groupId: group.id },
      data: { expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000) },
    });
    await prisma.gatheringMediaAsset.create({
      data: {
        groupId: group.id,
        eventId: event.id,
        uploaderUserId: owner.user.id,
        kind: 'PHOTO',
        storageKey: `test/gatherings/${group.id}/events/${event.id}/photos/full`,
        mimeType: 'image/jpeg',
        sizeBytes: BigInt(STORAGE_QUOTA_BYTES - 10),
        status: 'READY',
      },
    });
    const quota = await reserve();
    expect(quota.statusCode).toBe(409);
    expect(quota.json().error.code).toBe('QUOTA_EXCEEDED');
  });

  it('재시도는 새 예약을 만들지 않고 대기 중인 업로드를 다시 연다', async () => {
    const owner = await register('재시도회장');
    const group = await createGroup(owner.tokens.accessToken, '재시도 모임');
    await grantPass(group.id, owner.user.id);
    const event = await createEvent(owner.tokens.accessToken, group.id, '2026-03-01T03:00:00.000Z');
    const created = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/uploads`,
      headers: auth(owner.tokens.accessToken),
      payload: { items: [{ kind: 'PHOTO', mimeType: 'image/jpeg', sizeBytes: 24 }] },
    });
    const assetId = created.json().items[0].id as string;
    const resumed = await app.inject({
      method: 'POST',
      url: `/api/gathering/groups/${group.id}/events/${event.id}/media/${assetId}/resume`,
      headers: auth(owner.tokens.accessToken),
    });
    expect(resumed.statusCode).toBe(200);
    expect(resumed.json().status).toBe('PENDING');
    expect(resumed.json().headers['Content-Length']).toBe('24');
    const count = await prisma.gatheringMediaAsset.count({ where: { eventId: event.id } });
    expect(count).toBe(1);
  });
});

async function cleanup() {
  if (groupIds.length === 0) return;
  await prisma.gatheringMediaReport.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringUploadLink.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringMediaAsset.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringMediaFolder.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringHandover.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringFinanceCloseSnapshot.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringSubscriptionAudit.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringSubscription.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringNotification.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringEventAttendance.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringEvent.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringAuditLog.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringRoleAssignment.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringExecutiveTerm.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringInvite.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringMembership.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringFinanceYear.deleteMany({ where: { groupId: { in: groupIds } } });
  await prisma.gatheringGroup.deleteMany({ where: { id: { in: groupIds } } });
  await prisma.gatheringPushToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringNotification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.gatheringSession.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringRecoveryCode.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringLocalAffiliation.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.gatheringProfile.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}
