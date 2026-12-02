import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  gatheringGroupTab,
  groupHomeHref,
  groupTabBackView,
  hardwareBackDestination,
  shouldReturnToGroupHome,
} from '../../../gathering-mobile/src/features/group/app-menu';

describe('모임 내부 탭 뒤로가기 (Issue #103)', () => {
  it.each(['members', 'schedule', 'photos', 'documents', 'finance'])(
    '모임 내부 %s 탭은 먼저 현재 모임 홈으로 복귀한다',
    (view) => {
      for (const groupId of ['group-a', 'group-b']) {
        const pathname = `/groups/${groupId}`;
        expect(gatheringGroupTab(view)).toBe(view);
        expect(shouldReturnToGroupHome(pathname, view)).toBe(true);
        expect(shouldReturnToGroupHome(pathname + '/', view)).toBe(true);
        expect(shouldReturnToGroupHome(pathname, 'home')).toBe(false);
        expect(hardwareBackDestination(pathname, true)).toBe('/(app)/groups');
        expect(hardwareBackDestination(pathname, false)).toBe('/(app)/groups');
      }
    },
  );

  it.each([undefined, null, '', 'invalid', ['photos']])(
    '유효하지 않은 view %j는 홈으로 처리한다',
    (view) => {
      expect(gatheringGroupTab(view)).toBe('home');
      expect(shouldReturnToGroupHome('/groups/group-a', view)).toBe(false);
    },
  );

  it.each([
    '/groups',
    '/groups/create',
    '/calendar',
    '/profile',
    '/groups/group-a/albums/event/event-a',
    '/groups/group-a/members/member-a/sponsorships',
    '/groups/group-a/events/event-a',
    '/groups/group-a/finance/add',
  ])('별도 화면 %s에서는 탭 전환으로 뒤로가기를 가로채지 않는다', (pathname) => {
    expect(shouldReturnToGroupHome(pathname, 'photos')).toBe(false);
  });

  it('상세 화면은 기존 네이티브 스택으로 복귀한다', () => {
    expect(hardwareBackDestination('/groups/group-a/albums/event/event-a', true)).toBeNull();
    expect(hardwareBackDestination('/groups/group-a/finance/add', true)).toBeNull();
    expect(hardwareBackDestination('/groups/group-a/members/member-a/sponsorships', true)).toBeNull();
  });

  const g = 'group-a';
  const tabFallbackCases: Array<{ label: string; pathname: string; view: string | null; hw: string }> = [
    { label: '6 회원 상세', pathname: `/groups/${g}/members/m1/sponsorships`, view: 'members', hw: `/(app)/groups/${g}?view=members` },
    { label: '7 사진 앨범', pathname: `/groups/${g}/albums/event/ev1`, view: 'photos', hw: `/(app)/groups/${g}?view=photos` },
    { label: '7 사진 폴더', pathname: `/groups/${g}/folders/f1`, view: 'photos', hw: `/(app)/groups/${g}?view=photos` },
    { label: '8 일정 상세', pathname: `/groups/${g}/events/ev1`, view: 'schedule', hw: `/(app)/groups/${g}?view=schedule` },
    { label: '9 회계 add', pathname: `/groups/${g}/finance/add`, view: 'finance', hw: `/(app)/groups/${g}?view=finance` },
    { label: '9 회계 archive', pathname: `/groups/${g}/finance/archive`, view: 'finance', hw: `/(app)/groups/${g}?view=finance` },
    { label: '9 행사 장부', pathname: `/groups/${g}/finance/events/ev1`, view: 'finance', hw: `/(app)/groups/${g}?view=finance` },
    { label: '9 지난 연도', pathname: `/groups/${g}/finance/years/2024`, view: 'finance', hw: `/(app)/groups/${g}?view=finance` },
    { label: 'drawer 설정', pathname: `/groups/${g}/settings`, view: null, hw: `/(app)/groups/${g}` },
  ];

  it.each(tabFallbackCases)('스택 없음 $label: view=$view', ({ pathname, view, hw }) => {
    expect(groupTabBackView(pathname)).toBe(view);
    expect(groupHomeHref(g, pathname)).toBe(hw);
    expect(hardwareBackDestination(pathname, false)).toBe(hw);
    expect(hardwareBackDestination(pathname, true)).toBeNull();
  });

  it.each(['members', 'schedule', 'photos', 'documents', 'finance'] as const)(
    '1–5 %s 탭 뒤로는 같은 모임 홈(view=home)',
    (view) => {
      const pathname = `/groups/${g}`;
      expect(shouldReturnToGroupHome(pathname, view)).toBe(true);
      expect(hardwareBackDestination(pathname, false)).toBe('/(app)/groups');
    },
  );

  it('10 모임 홈(view=home) 하드웨어 뒤로는 전체 모임 목록', () => {
    expect(hardwareBackDestination(`/groups/${g}`, false)).toBe('/(app)/groups');
    expect(hardwareBackDestination(`/groups/${g}/`, false)).toBe('/(app)/groups');
    expect(groupHomeHref(g, `/groups/${g}`)).toBe(`/(app)/groups/${g}`);
  });

  it('탭 선택·홈 바로가기·뒤로가기는 동일한 route view를 사용한다', () => {
    const source = (path: string) =>
      readFileSync(new URL(`../../../gathering-mobile/${path}`, import.meta.url), 'utf8');
    const group = source('app/(app)/groups/[groupId]/index.tsx');
    const chrome = source('src/features/group/AppChrome.tsx');
    const home = source('src/features/group/HomePane.tsx');
    expect(group).toContain('const tab = gatheringGroupTab(params.view)');
    expect(group).toContain('router.setParams({ view: item.id })');
    expect(group).not.toContain("addEventListener('hardwareBackPress'");
    expect(home).toContain('router.setParams({ view })');
    expect(chrome).toContain('shouldReturnToGroupHome(pathname, params.view)');
    expect(chrome).toContain("router.setParams({ view: 'home' })");
    expect(chrome.indexOf('if (shouldReturnToGroupHome(')).toBeLessThan(
      chrome.indexOf('const href = hardwareBackDestination('),
    );
    const gallery = source('src/features/media/AlbumGallery.tsx');
    const eventDetail = source('app/(app)/groups/[groupId]/events/[eventId].tsx');
    expect(gallery).toContain('groupHomeHref');
    expect(eventDetail).toContain('groupHomeHref');
    expect(gallery).toMatch(/router\.canGoBack\(\)[\s\S]*router\.back\(\)[\s\S]*groupHomeHref/);
    expect(eventDetail).toMatch(/router\.canGoBack\(\)[\s\S]*router\.back\(\)[\s\S]*groupHomeHref/);
    const layout = source('app/(app)/_layout.tsx');
    expect(layout).toContain('<Stack screenOptions={{ headerShown: false }} />');
  });
});
