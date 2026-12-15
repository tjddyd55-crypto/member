/** 승인(D) 홈 그리드 타일 — Figma 01 (6개, 내 정보 제외) */
export const LOCAL_HOME_GRID_TILES = [
  { id: 'handbook', title: '회원수첩', subtitle: '전체 / 현역 / 특우' },
  { id: 'presidents', title: '역대회장', subtitle: '현역 / 특우' },
  { id: 'bylaws', title: '정관 · 규정', subtitle: '조항 검색 / 원본' },
  { id: 'schedule', title: '일정 · 공지', subtitle: '공통 일정과 소식' },
  { id: 'documents', title: '자료실', subtitle: '로컬 공통 파일' },
  { id: 'about', title: '로컬 안내', subtitle: '연혁 · 조직 · 우호JC' },
] as const;

export type LocalHomeGridTileId = (typeof LOCAL_HOME_GRID_TILES)[number]['id'];

export const LOCAL_MY_INFO_EDIT_ROUTE = '/(app)/local/me/edit' as const;

/** 타일별 내비게이션 — 경로 또는 준비 중. 역대회장 등은 한 줄 수정으로 연결 */
const TILE_ROUTE_BY_ID: Record<LocalHomeGridTileId, string | 'coming-soon'> = {
  handbook: '/(app)/local/members',
  presidents: '/(app)/local/presidents',
  bylaws: '/(app)/local/bylaws',
  schedule: '/(app)/local/schedule',
  documents: '/(app)/local/library',
  about: 'coming-soon',
};

export type LocalHomeTileTarget =
  | { kind: 'route'; href: string }
  | { kind: 'coming-soon' };

export function resolveLocalHomeTileTarget(tileId: LocalHomeGridTileId): LocalHomeTileTarget {
  const href = TILE_ROUTE_BY_ID[tileId];
  if (href === 'coming-soon') return { kind: 'coming-soon' };
  return { kind: 'route', href };
}