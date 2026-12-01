import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  gatheringGroupTab,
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
  });
});
