import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildMemberSearchParams,
  formatMemberBookClassPosition,
  formatMemberBookCompanyLine,
  formatMemberBookListContactLine,
  formatStructuredAddress,
  memberBookTelHref,
  resolveMemberBookPhotoVariant,
  resolveMemberBookSearchQuery,
  shouldBlockMemberBookListPagination,
  visibleCompanies,
} from '../../../gathering-mobile/src/features/local/member-book';
import { hardwareBackDestination, routeHeaderTitle } from '../../../gathering-mobile/src/features/group/app-menu';

describe('member-book helpers', () => {
  it('검색어는 trim·50자 제한이며 빈 값은 q를 생략한다', () => {
    expect(resolveMemberBookSearchQuery('')).toBe('');
    expect(resolveMemberBookSearchQuery('  가상  ')).toBe('가상');
    expect(resolveMemberBookSearchQuery('a'.repeat(60)).length).toBe(50);
  });

  it('검색 API 파라미터를 만든다', () => {
    expect(
      buildMemberSearchParams({ q: '', field: 'company', memberClass: 'YB', cursor: 'c1', limit: 10 }),
    ).toEqual({
      field: 'company',
      class: 'YB',
      cursor: 'c1',
      limit: 10,
    });
  });

  it('목록 연락처 한 줄 문구를 조합한다', () => {
    expect(
      formatMemberBookListContactLine({
        phone: '01012345678',
        birthDate: '1990-01-02',
        birthCalendarType: 'SOLAR',
        joinedAt: '2015-06-01',
        memberNumber: 'JCI-1',
      }),
    ).toContain('010-1234-5678');
    expect(
      formatMemberBookListContactLine({
        phone: null,
        birthDate: null,
        birthCalendarType: null,
        joinedAt: '2015-06-01',
        memberNumber: 'JCI-1',
      }),
    ).toBe('가입 2015-06-01 · JCI-1');
  });

  it('목록 부가 문구를 서버 필드만 사용한다', () => {
    expect(
      formatMemberBookClassPosition({ memberClass: 'YB', position: '회장' }),
    ).toBe('현역 YB · 회장');
    expect(
      formatMemberBookCompanyLine({
        primaryCompany: { name: '가상 주식회사', industry: '제조' },
      }),
    ).toBe('가상 주식회사');
    expect(
      formatStructuredAddress({
        postalCode: '12345',
        roadAddress: '가상로 1',
        jibunAddress: null,
        detailAddress: '101호',
        legacyText: null,
      }),
    ).toBe('(12345) 가상로 1 101호');
  });

  it('상세 사진 variant는 본인·관리자만 original', () => {
    const base = {
      viewingMemberProfileId: 'prof-other',
      viewerMemberProfileId: 'prof-me',
      viewerRole: 'MEMBER' as const,
      hasPhoto: true,
    };
    expect(resolveMemberBookPhotoVariant(base)).toBe('cropped');
    expect(
      resolveMemberBookPhotoVariant({ ...base, viewingMemberProfileId: 'prof-me' }),
    ).toBe('original');
    expect(resolveMemberBookPhotoVariant({ ...base, viewerRole: 'LOCAL_ADMIN' })).toBe('original');
    expect(resolveMemberBookPhotoVariant({ ...base, hasPhoto: false })).toBe('cropped');
  });

  it('목록 페이지네이션은 resetting·loading 중 차단', () => {
    expect(shouldBlockMemberBookListPagination('ready', false, 'cursor')).toBe(false);
    expect(shouldBlockMemberBookListPagination('resetting', false, 'cursor')).toBe(true);
    expect(shouldBlockMemberBookListPagination('loading', false, 'cursor')).toBe(true);
    expect(shouldBlockMemberBookListPagination('ready', true, 'cursor')).toBe(true);
    expect(shouldBlockMemberBookListPagination('ready', false, null)).toBe(true);
  });

  it('전화 tel 링크와 공개 회사만 노출한다', () => {
    expect(memberBookTelHref('010-1234-5678')).toBe('tel:01012345678');
    expect(memberBookTelHref(null)).toBeNull();
    expect(
      visibleCompanies({
        companies: [
          { id: '1', companyName: null, position: null, industry: null, businessField: null, description: null, services: null, address: null, phone: null, fax: null, email: null, website: null, isPrimary: true, sortOrder: 0 },
          { id: '2', companyName: '가상', position: '대표', industry: null, businessField: null, description: null, services: null, address: null, phone: null, fax: null, email: null, website: null, isPrimary: false, sortOrder: 1 },
        ],
      } as Parameters<typeof visibleCompanies>[0]),
    ).toHaveLength(1);
  });
});

describe('회원수첩 모바일 내비게이션', () => {
  it('로컬 회원수첩 경로 제목·하드웨어 뒤로가기', () => {
    expect(routeHeaderTitle('/local/members')).toBe('회원수첩');
    expect(routeHeaderTitle('/local/members/abc')).toBe('회원수첩');
    expect(hardwareBackDestination('/local/members', false)).toBe('/(app)/local');
    expect(hardwareBackDestination('/local/members/abc', false)).toBe('/(app)/local/members');
    expect(hardwareBackDestination('/local/members/abc', true)).toBeNull();
  });
});

describe('회원수첩 모바일 화면 소스', () => {
  const mobile = new URL('../../../gathering-mobile/', import.meta.url);

  it('목록 화면 요소', () => {
    const listPane = readFileSync(new URL('src/features/local/MemberBookListPane.tsx', mobile), 'utf8');
    expect(listPane).toContain('accessibilityLabel="새로 고침"');
    expect(listPane).toContain('DEBOUNCE_MS = 300');
    expect(listPane).toContain('MEMBER_BOOK_LIST_PHOTO');
    expect(listPane).toContain('formatMemberBookListContactLine');
    expect(listPane).toContain('onEndReached');
    expect(listPane).toContain('resetting');
    expect(listPane).toContain('errorBanner');
    expect(listPane).toContain('shouldBlockMemberBookListPagination');
    const route = readFileSync(new URL('app/(app)/local/members/index.tsx', mobile), 'utf8');
    expect(route).toContain('MemberBookListPane');
    expect(route).toContain("router.replace('/(app)/local')");
  });

  it('상세 화면 요소', () => {
    const detailPane = readFileSync(new URL('src/features/local/MemberBookDetailPane.tsx', mobile), 'utf8');
    expect(detailPane).toContain('memberBookTelHref');
    expect(detailPane).toContain('MEMBER_BOOK_DETAIL_PHOTO');
    expect(detailPane).toContain('resolveMemberBookPhotoVariant');
    const home = readFileSync(new URL('src/features/local/LocalHomePane.tsx', mobile), 'utf8');
    expect(home).toContain('resolveLocalHomeTileTarget');
    const tiles = readFileSync(new URL('src/features/local/local-home-tiles.ts', mobile), 'utf8');
    expect(tiles).toContain("/(app)/local/members");
    const editRoute = readFileSync(new URL('app/(app)/local/me/edit.tsx', mobile), 'utf8');
    expect(editRoute).toContain('내 정보 편집');
  });
});