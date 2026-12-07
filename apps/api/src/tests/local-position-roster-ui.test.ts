import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../gathering-mobile/src/api/client', () => ({
  api: {
    localMemberPositionHistory: vi.fn().mockResolvedValue({ items: [] }),
    localPositionRoster: vi.fn().mockResolvedValue({
      organization: 'ACTIVE',
      year: null,
      availableYears: [],
      groups: [],
    }),
  },
  ApiError: class ApiError extends Error {},
}));

import {
  formatPositionHistoryLine,
  loadMemberPositionHistory,
  organizationDisplayLabel,
  positionCategoryGroupLabel,
} from '../../../gathering-mobile/src/features/local/position-history';

import { hardwareBackDestination, routeHeaderTitle } from '../../../gathering-mobile/src/features/group/app-menu';

const mobileRoot = new URL('../../../gathering-mobile/', import.meta.url);

describe('position-history · 순수 표시', () => {
  it('조직·그룹 라벨', () => {
    expect(organizationDisplayLabel('ACTIVE')).toBe('현역');
    expect(organizationDisplayLabel('OB')).toBe('특우');
    expect(positionCategoryGroupLabel('PRESIDIUM')).toBe('회장단');
    expect(positionCategoryGroupLabel('SECRETARIAT')).toBe('사무국');
    expect(positionCategoryGroupLabel('OFFICER')).toBe('임원');
  });

  it('이력 한 줄 포맷 — 대수 null 생략', () => {
    expect(
      formatPositionHistoryLine({
        assignmentId: 'a1',
        year: 2026,
        organization: 'ACTIVE',
        category: 'PRESIDIUM',
        positionId: 'p1',
        positionName: '회장',
        termNumber: 12,
      }),
    ).toBe('2026 · 현역 · 회장 · 12대');
    expect(
      formatPositionHistoryLine({
        assignmentId: 'a2',
        year: 2020,
        organization: 'OB',
        category: 'SECRETARIAT',
        positionId: 'p2',
        positionName: '사무국장',
        termNumber: null,
      }),
    ).toBe('2020 · 특우 · 사무국장');
  });

  it('loadMemberPositionHistory — API 위임', () => {
    const source = readFileSync(new URL('src/features/local/position-history.ts', mobileRoot), 'utf8');
    expect(source).toContain('api.localMemberPositionHistory');
    return expect(loadMemberPositionHistory('local-fictional', 'profile-fictional')).resolves.toEqual([]);
  });
});

describe('position-roster · 모바일 라우트·가드', () => {
  it('연도별 명부 화면 — 가드·빈 상태·새로 고침', () => {
    const route = readFileSync(new URL('app/(app)/local/members/roster.tsx', mobileRoot), 'utf8');
    expect(route).toContain('PositionRosterPane');

    const pane = readFileSync(new URL('src/features/local/PositionRosterPane.tsx', mobileRoot), 'utf8');
    expect(pane).toContain('resolveLocalScreenView');
    expect(pane).toContain("view.phase !== 'D'");
    expect(pane).toContain('승인된 로컬 회원만 직책 명부를 볼 수 있습니다.');
    expect(pane).toContain('accessibilityLabel="새로 고침"');
    expect(pane).toContain('등록된 직책 명부가 없습니다.');
    expect(pane).toContain('api.localPositionRoster');
    expect(pane).toContain('rosterRequestSeq');
    expect(pane).toContain('organizationRef');
    expect(pane).toContain('LOCAL_COLORS');
    expect(pane).not.toMatch(/#[0-9a-fA-F]{6}/);

    const list = readFileSync(new URL('src/features/local/MemberBookListPane.tsx', mobileRoot), 'utf8');
    expect(list).toContain('연도별 명부');
    expect(list).toContain('/(app)/local/members/roster');
  });

  it('회원 상세 — 직책 이력 분리 로드·갱신', () => {
    const detail = readFileSync(new URL('src/features/local/MemberBookDetailPane.tsx', mobileRoot), 'utf8');
    expect(detail).toContain('loadMemberPositionHistory');
    expect(detail).toContain('loadPositionHistory');
    expect(detail).toContain('profileRequestSeq');
    expect(detail).toContain('positionHistoryRequestSeq');
    expect(detail).toContain('formatPositionHistoryLine');
    expect(detail).toContain('직책 이력');
    expect(detail).toMatch(/void loadPositionHistory\(\)/);
  });

  it('헤더·하드웨어 뒤로가기', () => {
    expect(routeHeaderTitle('/local/members/roster')).toBe('연도별 명부');
    expect(hardwareBackDestination('/local/members/roster', false)).toBe('/(app)/local/members');
  });
});