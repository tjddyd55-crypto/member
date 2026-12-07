import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildMemberBookListAccessibilityLabel,
  buildMemberBookRowLines,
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
import type { LocalMemberSearchItem } from '../../../gathering-mobile/src/api/client';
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

  it('buildMemberBookRowLines는 있는 필드만 조합한다', () => {
    const full: LocalMemberSearchItem = {
      id: 'p-1',
      membershipId: null,
      name: '가상 이름',
      position: '의장',
      memberClass: 'YB',
      primaryCompany: { name: '가상 기업', industry: '서비스' },
      hasCroppedPhoto: true,
      phone: '01099998888',
      birthDate: '1988-03-03',
      birthCalendarType: 'SOLAR',
      memberNumber: 'LC-9',
      joinedAt: '2020-01-01',
    };
    const lines = buildMemberBookRowLines(full);
    expect(lines.name).toBe('가상 이름');
    expect(lines.classLine).toBe('현역 YB · 의장');
    expect(lines.companyLine).toBe('가상 기업');
    expect(lines.metaLine).toContain('010-9999-8888');
    expect(lines.metaLine).not.toMatch(/undefined|null/);
    expect(lines.metaLine?.endsWith('·')).toBe(false);

    const sparse: LocalMemberSearchItem = {
      id: 'p-2',
      membershipId: null,
      name: '가상 둘',
      position: null,
      memberClass: null,
      primaryCompany: null,
      hasCroppedPhoto: false,
      phone: null,
      birthDate: null,
      birthCalendarType: null,
      memberNumber: null,
      joinedAt: null,
    };
    expect(buildMemberBookRowLines(sparse)).toEqual({
      name: '가상 둘',
      classLine: null,
      companyLine: null,
      metaLine: null,
    });
  });

  it('마스크된 연락처는 그대로 meta에 노출한다', () => {
    const meta = formatMemberBookListContactLine({
      phone: '****5678',
      birthDate: null,
      birthCalendarType: null,
      joinedAt: null,
      memberNumber: null,
    });
    expect(meta).toBe('****5678');
  });

  it('목록 접근성 라벨은 이름·구분·회사만 조합한다', () => {
    const item: LocalMemberSearchItem = {
      id: 'p-3',
      membershipId: null,
      name: '가상 셋',
      position: '회장',
      memberClass: 'OB',
      primaryCompany: { name: '가상 사업체', industry: null },
      hasCroppedPhoto: false,
      phone: null,
      birthDate: null,
      birthCalendarType: null,
      memberNumber: null,
      joinedAt: null,
    };
    expect(buildMemberBookListAccessibilityLabel(item)).toBe('가상 셋 특우 OB · 회장 가상 사업체');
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
    expect(listPane).toContain('buildMemberBookRowLines');
    expect(listPane).toContain('buildMemberBookListAccessibilityLabel');
    expect(listPane).toContain('MemberPhoto');
    expect(listPane).toContain('MEMBER_BOOK_COLORS');
    expect(listPane).toContain('이름 / 회사명 / JC 직책');
    expect(listPane).not.toMatch(/#17315b/i);
    expect(listPane).not.toMatch(/결혼기념일|배우자 생일/);
    expect(listPane).toContain('onEndReached');
    expect(listPane).toContain('resetting');
    expect(listPane).toContain('errorBanner');
    expect(listPane).toContain('shouldBlockMemberBookListPagination');
    expect(listPane).not.toContain('minWidth: 100');
    expect(listPane).not.toMatch(/classChips:[\s\S]*?flexWrap/);
    const memberPhoto = readFileSync(new URL('src/features/local/MemberPhoto.tsx', mobile), 'utf8');
    expect(memberPhoto).toMatch(/IdPhoto3x4/);
    const route = readFileSync(new URL('app/(app)/local/members/index.tsx', mobile), 'utf8');
    expect(route).toContain('MemberBookListPane');
    expect(route).toContain("router.replace('/(app)/local')");
  });

  it('상세 화면 요소', () => {
    const detailPane = readFileSync(new URL('src/features/local/MemberBookDetailPane.tsx', mobile), 'utf8');
    expect(detailPane).toContain('memberBookTelHref');
    expect(detailPane).toContain('MEMBER_BOOK_DETAIL_PHOTO');
    expect(detailPane).toContain('MemberPhoto');
    expect(detailPane).toContain('MEMBER_BOOK_COLORS');
    expect(detailPane).toContain('sectionAccent');
    expect(detailPane).not.toMatch(/#17315b/i);
    expect(detailPane).not.toMatch(/결혼기념일|배우자 생일/);
    expect(detailPane).toContain('resolveMemberBookPhotoVariant');
    const home = readFileSync(new URL('src/features/local/LocalHomePane.tsx', mobile), 'utf8');
    expect(home).toContain('resolveLocalHomeTileTarget');
    const tiles = readFileSync(new URL('src/features/local/local-home-tiles.ts', mobile), 'utf8');
    expect(tiles).toContain("/(app)/local/members");
    const editRoute = readFileSync(new URL('app/(app)/local/me/edit.tsx', mobile), 'utf8');
    expect(editRoute).toContain('내 정보 편집');
  });

  it('소개·도움 분야 행은 줄 수 제한 없이 전체 텍스트를 보여준다', () => {
    const detail = readFileSync(
      new URL('../../../gathering-mobile/src/features/local/MemberBookDetailPane.tsx', import.meta.url),
      'utf8',
    );
    expect(detail).toContain('fullText ? undefined : 4');
    for (const label of ['전문 분야', '취미', '도움 제공', '도움 요청']) {
      expect(detail).toMatch(new RegExp(`<LabelRow label="${label}" value=\\{[^}]+\\} fullText />`));
    }
  });
});