import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import {
  JusoAddressSearchProvider,
  MockAddressSearchProvider,
  resolveAddressSearchProvider,
} from '../modules/local/address/index.js';
import { sanitizeAddressKeyword } from '../modules/local/address-search.js';

const fixture = randomUUID();
const userIds: string[] = [];
let app: FastifyInstance;
let localId: string;
let districtId: string;
let userHeaders: Record<string, string>;

async function signup(headersOnly = false) {
  const phone = `010000${randomInt(10000, 100000)}`;
  const response = await app.inject({
    method: 'POST',
    url: '/api/gathering/auth/register',
    payload: {
      phone,
      name: '가상 주소검색 회원',
      localId,
      password: 'LocalAddrSearchPass0!',
      directoryConsent: true,
      birthDate: '1990-01-15',
      sex: 'FEMALE',
    },
  });
  expect(response.statusCode).toBe(200);
  const { user, tokens } = response.json();
  userIds.push(user.id as string);
  const headers = { authorization: `Bearer ${tokens.accessToken}` };
  if (headersOnly) return headers;
  return { userId: user.id as string, headers };
}

function search(
  keyword: string,
  headers: Record<string, string> = userHeaders,
  page?: number,
  size?: number,
) {
  const params = new URLSearchParams({ keyword });
  if (page != null) params.set('page', String(page));
  if (size != null) params.set('size', String(size));
  return app.inject({ method: 'GET', url: `/api/local/address-search?${params}`, headers });
}

beforeAll(async () => {
  app = await buildApp();
  const district = await prisma.district.create({
    data: { code: fixture, name: '가상 주소검색 지구' },
  });
  const local = await prisma.local.create({
    data: {
      districtId: district.id,
      code: fixture,
      slug: fixture,
      name: '가상 주소검색 로컬',
      verificationState: 'CONFIRMED',
      serviceEnabled: true,
      isActive: true,
    },
  });
  localId = local.id;
  districtId = district.id;
  const user = await signup();
  userHeaders = user.headers;
});

afterAll(async () => {
  try {
    await app?.close();
    const userId = { in: userIds };
    await prisma.$transaction([
      prisma.gatheringSession.deleteMany({ where: { userId } }),
      prisma.gatheringRecoveryCode.deleteMany({ where: { userId } }),
      prisma.gatheringAuditLog.deleteMany({ where: { actorUserId: userId } }),
      prisma.gatheringLocalAffiliation.deleteMany({ where: { userId } }),
      prisma.gatheringProfile.deleteMany({ where: { userId } }),
      prisma.user.deleteMany({ where: { id: userId } }),
      prisma.local.deleteMany({ where: { id: localId } }),
      prisma.district.deleteMany({ where: { id: districtId } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
});

describe('주소 검색 provider', () => {
  it('키가 없거나 NODE_ENV=test이면 mock을 고른다', () => {
    vi.stubEnv('JUSO_API_KEY', '');
    expect(resolveAddressSearchProvider().providerName).toBe('mock');
    vi.stubEnv('JUSO_API_KEY', 'sample-key');
    expect(resolveAddressSearchProvider().providerName).toBe('mock');
    vi.unstubAllEnvs();
  });

  it('키가 있고 NODE_ENV가 test가 아니면 juso를 고른다', () => {
    vi.stubEnv('JUSO_API_KEY', 'sample-key');
    vi.stubEnv('NODE_ENV', 'development');
    expect(resolveAddressSearchProvider().providerName).toBe('juso');
    vi.unstubAllEnvs();
  });

  it('mock provider는 가상 주소에서 키워드를 찾는다', async () => {
    const provider = new MockAddressSearchProvider();
    const found = await provider.search('예시로', 1, 10);
    expect(found.total).toBeGreaterThan(0);
    expect(found.items[0]?.postalCode).toMatch(/^0000\d$/);
    const empty = await provider.search('존재하지않는키워드xyz', 1, 10);
    expect(empty.total).toBe(0);
  });

  it('Juso 응답 필드를 매핑하고 errorCode가 0이 아니면 502를 낸다', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        results: {
          common: { errorCode: '0', totalCount: '1' },
          juso: [{ zipNo: '12345', roadAddr: '도로 1', jibunAddr: '지번 1', bdNm: '빌딩' }],
        },
      }),
    });
    const provider = new JusoAddressSearchProvider('key');
    const ok = await provider.search('도로', 1, 10);
    expect(ok.items).toEqual([
      { postalCode: '12345', roadAddress: '도로 1', jibunAddress: '지번 1', buildingName: '빌딩' },
    ]);

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        results: { common: { errorCode: 'E0001', errorMessage: 'fail' }, juso: [] },
      }),
    });
    await expect(provider.search('도로', 1, 10)).rejects.toMatchObject({
      statusCode: 502,
      code: 'ADDRESS_SEARCH_UNAVAILABLE',
    });

    vi.unstubAllGlobals();
  });

  it('Juso 타임아웃·네트워크 오류는 502 ADDRESS_SEARCH_UNAVAILABLE', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const provider = new JusoAddressSearchProvider('key');

    fetchMock.mockImplementationOnce(
      () => new Promise((_resolve, reject) => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      }),
    );
    await expect(provider.search('도로', 1, 10)).rejects.toMatchObject({
      statusCode: 502,
      code: 'ADDRESS_SEARCH_UNAVAILABLE',
    });

    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 });
    await expect(provider.search('도로', 1, 10)).rejects.toMatchObject({
      statusCode: 502,
      code: 'ADDRESS_SEARCH_UNAVAILABLE',
    });

    vi.unstubAllGlobals();
  });
});

describe('GET /api/local/address-search', () => {
  it('키워드 특수문자를 정리하고 mock 결과와 provider 이름을 반환한다', async () => {
    expect(sanitizeAddressKeyword('  예시;로! ')).toBe('예시 로');
    const response = await search('예시로');
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.provider).toBe('mock');
    expect(body.total).toBeGreaterThan(0);
    expect(body.items[0]).toMatchObject({
      postalCode: expect.any(String),
      roadAddress: expect.stringContaining('예시로'),
      jibunAddress: expect.any(String),
    });
  });

  it('검색어가 2자 미만이면 400 INVALID_KEYWORD', async () => {
    const short = await search('  ');
    expect(short.statusCode).toBe(400);
    expect(short.json().error.code).toBe('INVALID_KEYWORD');
    const one = await search('가');
    expect(one.statusCode).toBe(400);
  });

  it('비로그인이면 401', async () => {
    const response = await search('예시로', {});
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });

  it('분당 30회를 넘기면 429 RATE_LIMITED', async () => {
    const limited = await signup(true);
    const start = Date.now();
    const now = vi.spyOn(Date, 'now').mockReturnValue(start);
    try {
      for (let i = 0; i < 30; i += 1) {
        expect((await search('예시', limited)).statusCode).toBe(200);
      }
      const blocked = await search('예시', limited);
      expect(blocked.statusCode).toBe(429);
      expect(blocked.json().error.code).toBe('RATE_LIMITED');
      expect((await search('예시', userHeaders)).statusCode).toBe(200);
    } finally {
      now.mockRestore();
    }
  });
});

describe('AddressSearchField 컴포넌트', () => {
  const mobile = new URL('../../../gathering-mobile/', import.meta.url);

  it('우편번호·도로명·상세 3칸과 주소 검색 버튼이 있다', () => {
    const source = readFileSync(new URL('src/features/local/AddressSearchField.tsx', mobile), 'utf8');
    expect(source).toContain('label="우편번호"');
    expect(source).toContain('label="도로명 주소"');
    expect(source).toContain('label="상세 주소"');
    expect(source).toContain('label="주소 검색"');
    expect(source).toContain('api.addressSearch');
  });

  it('검색 결과가 한 페이지보다 많으면 다음 페이지를 이어서 불러온다', () => {
    const source = readFileSync(new URL('src/features/local/AddressSearchField.tsx', mobile), 'utf8');
    expect(source).toContain('label="결과 더 보기"');
    expect(source).toContain('api.addressSearch(searchedKeyword, nextPage, PAGE_SIZE)');
  });
});