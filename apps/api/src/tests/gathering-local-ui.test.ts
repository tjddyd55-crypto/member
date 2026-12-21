import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GLOBAL_MENU_ROUTES,
  hardwareBackDestination,
  routeHeaderTitle,
} from '../../../gathering-mobile/src/features/group/app-menu';
import {
  localDisplayName,
  localJoinRequestLabel,
  resolveLocalScreenView,
  type LocalMeResponse,
} from '../../../gathering-mobile/src/features/local/state';
import { GLOBAL_BOTTOM_TABS } from '../../../gathering-mobile/src/features/group/global-bottom-tab';
import { LOCAL_HOME_GRID_TILES } from '../../../gathering-mobile/src/features/local/local-home-tiles';

const affiliation = {
  localJcName: '가상 로컬JC',
  local: { id: 'loc-1', name: '가상 로컬', districtName: '가상 지구' },
};

function me(state: string, membership: LocalMeResponse['membership'] = null): LocalMeResponse {
  return { affiliation, state, membership };
}

describe('내 로컬 화면 상태 (서버 응답만 사용)', () => {
  it.each([
    ['NO_AFFILIATION', null, 'no_affiliation', false],
    ['LOCAL_NOT_LINKED', null, 'local_not_linked', false],
    ['SERVICE_NOT_ENABLED', null, 'A', false],
    ['NOT_REQUESTED', null, 'B', false],
    ['WITHDRAWN', { status: 'WITHDRAWN', role: 'MEMBER' }, 'B', false],
    ['REJECTED', { status: 'REJECTED', role: 'MEMBER' }, 'B', true],
    ['PENDING', { status: 'PENDING', role: 'MEMBER' }, 'C', false],
    ['ACTIVE', { status: 'ACTIVE', role: 'MEMBER' }, 'D', false],
    ['SUSPENDED', { status: 'SUSPENDED', role: 'MEMBER' }, 'suspended', false],
  ] as const)('state=%s → phase %s', (state, membership, phase, rejected) => {
    expect(resolveLocalScreenView(me(state, membership))).toEqual({ phase, rejected });
  });

  it('거절 이후 버튼 문구는 다시 가입 요청', () => {
    expect(localJoinRequestLabel(true)).toBe('다시 가입 요청');
    expect(localJoinRequestLabel(false)).toBe('가입 요청');
  });

  it('로컬 표시명은 API 로컬명을 우선한다', () => {
    expect(localDisplayName(me('ACTIVE', { status: 'ACTIVE', role: 'MEMBER' }))).toBe('가상 로컬');
    expect(localDisplayName({ affiliation: { localJcName: '이름만', local: null }, state: 'LOCAL_NOT_LINKED', membership: null })).toBe('이름만');
  });
});

describe('내 로컬 UI 문자열·내비게이션', () => {
  it('메뉴와 하단 탭에서 로컬을 숨긴다', () => {
    expect(GLOBAL_MENU_ROUTES.map((item) => item.label)).toEqual([
      '내 모임',
      '전체 일정',
      '내 정보 및 설정',
    ]);
    expect(GLOBAL_BOTTOM_TABS.map((tab) => tab.id)).toEqual(['groups', 'calendar', 'profile']);
  });

  it('로컬 경로 제목과 Android 뒤로 가기 상위 화면', () => {
    expect(routeHeaderTitle('/local')).toBe('내 로컬');
    expect(routeHeaderTitle('/local/members')).toBe('회원수첩');
    expect(hardwareBackDestination('/local', false)).toBe('/(app)/groups');
    expect(hardwareBackDestination('/local/members', false)).toBe('/(app)/local');
  });

  it('승인 화면 Figma 그리드 타일 6개와 안내 문구', () => {
    expect(LOCAL_HOME_GRID_TILES).toHaveLength(6);
    expect(LOCAL_HOME_GRID_TILES.map((tile) => tile.title)).toEqual([
      '회원수첩',
      '역대회장',
      '정관 · 규정',
      '일정 · 공지',
      '자료실',
      '로컬 안내',
    ]);
    const pane = readFileSync(
      new URL('../../../gathering-mobile/src/features/local/LocalHomePane.tsx', import.meta.url),
      'utf8',
    );
    expect(pane).toContain('로컬 가입 승인 완료');
    expect(pane).toContain('이전 가입 요청이 승인되지 않았습니다');
    expect(pane).toContain('아직 서비스가 열리지 않은 로컬입니다');
    expect(pane).toContain('승인 대기 중');
    expect(pane).toContain('accessibilityLabel="새로 고침"');
  });
});