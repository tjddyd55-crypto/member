import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  LOCAL_HOME_GRID_TILES,
  LOCAL_MY_INFO_EDIT_ROUTE,
  resolveLocalHomeTileTarget,
  type LocalHomeGridTileId,
} from '../../../gathering-mobile/src/features/local/local-home-tiles';

const mobileRoot = new URL('../../../gathering-mobile/', import.meta.url);

describe('local-home-tiles · 승인 홈 그리드', () => {
  it('그리드 타일은 Figma 01 기준 6개', () => {
    expect(LOCAL_HOME_GRID_TILES).toHaveLength(6);
    expect(LOCAL_HOME_GRID_TILES.map((t) => t.id)).toEqual([
      'handbook',
      'presidents',
      'bylaws',
      'schedule',
      'documents',
      'about',
    ]);
    expect(LOCAL_HOME_GRID_TILES.map((t) => t.title)).toEqual([
      '회원수첩',
      '역대회장',
      '정관 · 규정',
      '일정 · 공지',
      '자료실',
      '로컬 안내',
    ]);
    expect(LOCAL_HOME_GRID_TILES.map((t) => t.subtitle)).toEqual([
      '전체 / 현역 / 특우',
      '현역 / 특우',
      '조항 검색 / 원본',
      '공통 일정과 소식',
      '로컬 공통 파일',
      '연혁 · 조직 · 우호JC',
    ]);
  });

  it('그리드에 my-info 타일 id가 없다', () => {
    const ids = LOCAL_HOME_GRID_TILES.map((t) => t.id);
    expect(ids).not.toContain('my-info');
  });

  it('회원수첩·역대회장·정관·일정·자료실은 경로, 로컬 안내는 준비 중', () => {
    expect(resolveLocalHomeTileTarget('handbook')).toEqual({
      kind: 'route',
      href: '/(app)/local/members',
    });
    expect(resolveLocalHomeTileTarget('presidents')).toEqual({
      kind: 'route',
      href: '/(app)/local/presidents',
    });
    expect(resolveLocalHomeTileTarget('bylaws')).toEqual({
      kind: 'route',
      href: '/(app)/local/bylaws',
    });
    expect(resolveLocalHomeTileTarget('schedule')).toEqual({
      kind: 'route',
      href: '/(app)/local/schedule',
    });
    expect(resolveLocalHomeTileTarget('documents')).toEqual({
      kind: 'route',
      href: '/(app)/local/library',
    });
    expect(resolveLocalHomeTileTarget('about')).toEqual({ kind: 'coming-soon' });
  });

  it('내 정보 편집 링크 경로가 정의되어 있다', () => {
    expect(LOCAL_MY_INFO_EDIT_ROUTE).toBe('/(app)/local/me/edit');
  });
});

describe('LocalHomePane · local-home-tiles 연동', () => {
  it('승인 홈이 그리드 테이블과 LOCAL_COLORS를 사용한다', () => {
    const pane = readFileSync(new URL('src/features/local/LocalHomePane.tsx', mobileRoot), 'utf8');
    expect(pane).toMatch(/local-home-tiles/);
    expect(pane).toMatch(/LOCAL_HOME_GRID_TILES/);
    expect(pane).toMatch(/resolveLocalHomeTileTarget/);
    expect(pane).toMatch(/LOCAL_MY_INFO_EDIT_ROUTE/);
    expect(pane).toMatch(/LOCAL_COLORS/);
    expect(pane).toContain('내 정보 편집');
    expect(pane).toContain('로컬 가입 승인 완료');
    expect(pane).toContain('로컬 회원 공통 공간');
    expect(pane).toContain('회원명부 · 역대회장 · 연도별 임원');
  });
});