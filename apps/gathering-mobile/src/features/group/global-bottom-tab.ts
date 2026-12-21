import { SHOW_LOCAL } from './app-menu';

export type GlobalBottomTabId = 'local' | 'groups' | 'calendar' | 'profile';

export const GLOBAL_BOTTOM_TABS: ReadonlyArray<{
  id: GlobalBottomTabId;
  label: string;
  href: `/(app)/${string}`;
}> = ([
  { id: 'local', label: '로컬', href: '/(app)/local' },
  { id: 'groups', label: '모임', href: '/(app)/groups' },
  { id: 'calendar', label: '전체 일정', href: '/(app)/calendar' },
  { id: 'profile', label: '내 정보', href: '/(app)/profile' },
] as const).filter((tab) => SHOW_LOCAL || tab.id !== 'local');

/** 특정 모임 내부(/groups/:id/...)에서는 모임 자체 하단 탭만 쓴다. 목록·만들기는 전역 탭을 유지한다. */
export function isInsideGatheringGroupRoute(pathname: string): boolean {
  const match = pathname.match(/^\/groups\/([^/]+)(?:\/|$)/);
  if (!match) return false;
  return match[1] !== 'create';
}

export function shouldShowGlobalBottomTab(pathname: string): boolean {
  return !isInsideGatheringGroupRoute(pathname);
}

export function activeGlobalBottomTab(pathname: string): GlobalBottomTabId | null {
  if (pathname === '/local' || pathname.startsWith('/local/')) return 'local';
  if (pathname === '/groups' || pathname === '/groups/' || pathname.startsWith('/groups/create')) {
    return 'groups';
  }
  if (pathname === '/calendar' || pathname === '/calendar/') return 'calendar';
  if (pathname === '/profile' || pathname.startsWith('/profile/')) return 'profile';
  return null;
}