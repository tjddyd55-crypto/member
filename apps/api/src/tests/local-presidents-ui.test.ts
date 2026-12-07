import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../gathering-mobile/src/api/client', () => ({
  api: {
    localPresidents: vi.fn().mockResolvedValue({ kind: 'active', items: [] }),
  },
  ApiError: class ApiError extends Error {},
}));
import {
  chunkRows,
  formatTermLabel,
  formatYearLabel,
  gridCaption,
  loadPresidents,
  obGridCellWidth,
  officersLines,
  presidentAccessibilityLabel,
  sortByTerm,
  type PresidentEntry,
} from '../../../gathering-mobile/src/features/local/presidents';

import { hardwareBackDestination, routeHeaderTitle } from '../../../gathering-mobile/src/features/group/app-menu';

const mobileRoot = new URL('../../../gathering-mobile/', import.meta.url);

const fictional = {
  singleTerm: {
    termStart: 1,
    name: '가상일호',
    yearStart: 1979,
  } satisfies PresidentEntry,
  consecutiveTerm: {
    termStart: 3,
    termEnd: 4,
    name: '가상이호',
    yearStart: 1990,
    yearEnd: 1991,
  } satisfies PresidentEntry,
  centuryBoundary: {
    termStart: 20,
    termEnd: 21,
    name: '가상삼호',
    yearStart: 1999,
    yearEnd: 2001,
  } satisfies PresidentEntry,
  officersMixed: {
    termStart: 5,
    name: '가상사호',
    yearStart: 1995,
    officers: [
      { roleLabel: '  ', names: ['가상무효'] },
      { roleLabel: '감사', names: ['', '가상감사'] },
      { roleLabel: '사무국장', names: ['가상국장'] },
    ],
  } satisfies PresidentEntry,
};

describe('presidents · 순수 표시/목록 로직', () => {
  it('대수 라벨 — 단일·연임', () => {
    expect(formatTermLabel(fictional.singleTerm)).toBe('1대');
    expect(formatTermLabel(fictional.consecutiveTerm)).toBe('3·4대');
    expect(formatTermLabel({ termStart: 2, termEnd: 2, name: 'x', yearStart: 1980 })).toBe('2대');
  });

  it('연도 라벨 — 단일·동세기·세기 경계', () => {
    expect(formatYearLabel(fictional.singleTerm)).toBe('1979');
    expect(formatYearLabel(fictional.consecutiveTerm)).toBe('1990~91');
    expect(formatYearLabel(fictional.centuryBoundary)).toBe('1999~2001');
    expect(formatYearLabel({ yearStart: 2011, yearEnd: 2012 })).toBe('2011~12');
  });

  it('그리드 캡션·접근성 라벨', () => {
    expect(gridCaption(fictional.consecutiveTerm)).toBe('3·4대 가상이호');
    expect(presidentAccessibilityLabel(fictional.consecutiveTerm)).toBe('3·4대 가상이호 1990~91');
  });

  it('officersLines — 빈 역할·이름 생략, undefined 없음', () => {
    const lines = officersLines(fictional.officersMixed);
    expect(lines).toEqual(['감사 : 가상감사', '사무국장 : 가상국장']);
    expect(JSON.stringify(lines)).not.toContain('undefined');
    expect(officersLines({ termStart: 1, name: 'x', yearStart: 2000 })).toEqual([]);
    expect(
      officersLines({
        termStart: 1,
        name: 'x',
        yearStart: 2000,
        officers: [{ roleLabel: '회장단', names: [] }],
      }),
    ).toEqual([]);
  });

  it('sortByTerm — 대수 오름차순', () => {
    const sorted = sortByTerm([
      { termStart: 10, name: 'b', yearStart: 1990 },
      { termStart: 3, name: 'c', yearStart: 1990 },
      { termStart: 1, name: 'a', yearStart: 1990 },
    ]);
    expect(sorted.map((e) => e.termStart)).toEqual([1, 3, 10]);
  });

  it('sortByTerm — 대수 일부만 있을 때 연도 우선', () => {
    const sorted = sortByTerm([
      { termStart: 42, name: '가상최근', yearStart: 2026 },
      { termStart: null, name: '가상과거', yearStart: 1990 },
    ]);
    expect(sorted.map((e) => e.yearStart)).toEqual([1990, 2026]);
  });

  it('chunkRows — 4열 분할·나머지', () => {
    const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    expect(chunkRows(ids, 4)).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
      [9],
    ]);
    expect(chunkRows([], 4)).toEqual([]);
    expect(chunkRows([1], 0)).toEqual([]);
  });

  it('obGridCellWidth — 360/390/430 폭에서 4열', () => {
    expect(obGridCellWidth(360, 12, 8)).toBeCloseTo(78, 5);
    expect(obGridCellWidth(390, 12, 8)).toBeCloseTo(85.5, 5);
    expect(obGridCellWidth(430, 12, 8)).toBeCloseTo(95.5, 5);
  });

  it('loadPresidents — API 위임·빈 배열', () => {
    const source = readFileSync(new URL('src/features/local/presidents.ts', mobileRoot), 'utf8');
    expect(source).toContain('api.localPresidents');
    return expect(loadPresidents('local-fictional', 'active')).resolves.toEqual([]);
  });

  it('대수 null — 라벨 생략·정렬은 연도 기준', () => {
    expect(formatTermLabel({ termStart: null, name: 'x', yearStart: 2000 } as PresidentEntry)).toBe('');
    expect(gridCaption({ termStart: null, name: '가상', yearStart: 2000 })).toBe('가상');
    expect(presidentAccessibilityLabel({ termStart: null, name: '가상', yearStart: 2000 })).toBe('가상 2000');
    const sorted = sortByTerm([
      { termStart: null, name: 'b', yearStart: 2010 },
      { termStart: 1, name: 'a', yearStart: 1990 },
    ]);
    expect(sorted[0]?.yearStart).toBe(1990);
    expect(sorted[1]?.yearStart).toBe(2010);
  });
});

describe('presidents · 모바일 라우트·컴포넌트 소스', () => {
  it('경로 존재, 승인 회원 가드, 새로 고침', () => {
    const route = readFileSync(new URL('app/(app)/local/presidents/index.tsx', mobileRoot), 'utf8');
    expect(route).toContain('PresidentsPane');
    expect(route).toContain("router.replace('/(app)/local')");

    const pane = readFileSync(new URL('src/features/local/PresidentsPane.tsx', mobileRoot), 'utf8');
    expect(pane).toContain('resolveLocalScreenView');
    expect(pane).toContain("view.phase !== 'D'");
    expect(pane).toContain('승인된 로컬 회원만 역대회장 목록을 볼 수 있습니다.');
    expect(pane).toContain('accessibilityLabel="새로 고침"');
    expect(pane).toContain('loadPresidents');
    expect(pane).toContain('등록된 역대회장이 아직 없습니다.');
    expect(pane).toContain('로컬 관리자가 등록하면 이곳에 표시됩니다.');
    expect(pane).toContain('emptyWrap');
    expect(pane).toMatch(/emptyWrap:[\s\S]*?paddingHorizontal:\s*theme\.layout\.horizontalGutter/);
  });

  it('IdPhoto3x4·MemberPhoto·LOCAL_PHOTO_SIZES·LOCAL_COLORS, 민감 필드 없음', () => {
    const row = readFileSync(new URL('src/features/local/PresidentRow.tsx', mobileRoot), 'utf8');
    const cell = readFileSync(new URL('src/features/local/PresidentGridCell.tsx', mobileRoot), 'utf8');
    const pane = readFileSync(new URL('src/features/local/PresidentsPane.tsx', mobileRoot), 'utf8');
    const combined = row + cell + pane;

    expect(row).toContain('IdPhoto3x4');
    expect(row).toContain('MemberPhoto');
    expect(row).toContain('LOCAL_PHOTO_SIZES.presidentsActiveYb');
    expect(row).toContain('LOCAL_COLORS');

    expect(cell).toContain('IdPhoto3x4');
    expect(cell).toContain('MemberPhoto');
    expect(cell).toContain('LOCAL_PHOTO_SIZES.presidentsOb');
    expect(cell).toContain('LOCAL_COLORS');

    expect(pane).toContain('LOCAL_COLORS.navy');
    expect(pane).not.toMatch(/#[0-9a-fA-F]{6}/);

    expect(combined).not.toContain('결혼기념일');
    expect(combined).not.toContain('배우자 생일');
    expect(combined).not.toContain('weddingAnniversary');
  });

  it('로컬 홈 역대회장 타일 연결', () => {
    const tiles = readFileSync(new URL('src/features/local/local-home-tiles.ts', mobileRoot), 'utf8');
    expect(tiles).toContain("/(app)/local/presidents");
  });

  it('역대회장 화면은 헤더 제목과 하드웨어 뒤로가기가 내 로컬로 돌아간다', () => {
    expect(routeHeaderTitle('/local/presidents')).toBe('역대회장');
    expect(hardwareBackDestination('/local/presidents', false)).toBe('/(app)/local');
  });
});