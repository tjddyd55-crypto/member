import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const homePane = readFileSync(
  new URL('../../../gathering-mobile/src/features/group/HomePane.tsx', import.meta.url),
  'utf8',
);
const homeView = readFileSync(
  new URL('../../../gathering-mobile/src/features/group/home-view.ts', import.meta.url),
  'utf8',
);

describe('모바일 홈 화면 구조 (HA-11)', () => {
  it('큰 연도 선택 칩(FiscalYearTabs)을 사용하지 않는다', () => {
    expect(homePane).not.toContain('FiscalYearTabs');
    expect(homePane).not.toMatch(/연도\s*선택/);
  });

  it('문구 "집행부"를 사용하고 "회장단"·"임원단"을 쓰지 않는다', () => {
    expect(homePane).toContain('올해 집행부');
    expect(homeView).toContain('집행부');
    expect(homePane).not.toContain('회장단');
    expect(homeView).not.toContain('회장단');
    expect(homePane).not.toContain('임원단');
  });

  it('섹션 라벨을 노출한다', () => {
    expect(homePane).toContain('한눈에 보는 올해');
    expect(homeView).toContain('다가오는 행사');
    expect(homeView).toContain('최근 행사');
    expect(homePane).not.toContain('빠른 실행');
  });

  it('지난 기록 버튼은 hasArchive일 때만 렌더한다', () => {
    expect(homePane).toContain('home.hasArchive');
    expect(homePane).toContain('finance/archive');
  });

  it('모임명 중복 없이 같은 배경의 두 열로 지표를 보여 준다', () => {
    expect(homePane).not.toContain('{group.name}');
    expect(homePane).not.toContain('quickActionTiles');
    expect(homePane).not.toContain('statNavy');
    expect(homePane).toContain("flexBasis: '46%'");
    expect(homePane).toContain("openTab('finance')");
  });

  it('회계 연도가 없을 때는 잔액 카드를 숨기고, 연도가 있는데 잔액이 null이면 권한 없음을 보여 준다', () => {
    expect(homePane).toContain('Boolean(home.year)');
    expect(homePane).toContain("mode === 'hidden'");
    expect(homePane).toContain('권한 없음');
  });
});
