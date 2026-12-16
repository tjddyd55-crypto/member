import { assertAspect3x4 } from './member-photo-crop';

/** Figma 확정 로컬 UI 색상(§3) 및 화면에서 공통으로 쓰는 칩·상태 색 */
export const LOCAL_COLORS = {
  navy: '#17315b',
  ink: '#1e2b3d',
  subtle: '#66768a',
  line: '#d9e0e7',
  light: '#edf2f6',
  bg: '#f2f5f8',
  paper: '#ffffff',
  gold: '#d6ac60',
  teal: '#1f7469',
  green: '#e7f6ee',
  chipSelectedBg: '#e8edf5',
  chipMutedBg: '#eef2f7',
  linkedBadgeBg: '#e8f5ee',
  linkedBadgeInk: '#1b6b3a',
  confidenceChipBg: '#e8eef8',
  errorChipBg: '#fde8e8',
  errorChipInk: '#b42318',
  warningChipBg: '#fff4e0',
  warningChipInk: '#9a6700',
  ttlExpired: '#ffb4a8',
} as const;

/** 증명사진 3:4 박스 — 목록·상세는 기존 픽셀 유지, Figma 변형은 §3 명세 */
export const LOCAL_PHOTO_SIZES = {
  list: { width: 68, height: 91 },
  detail: { width: 120, height: 160 },
  /** Figma 컴포넌트 `증명사진 자리 3:4` */
  figmaSlot: { width: 72, height: 96 },
  /** 화면 03 현역 역대회장 행 */
  presidentsActiveYb: { width: 80, height: 104 },
  /** 화면 04 특우 역대회장 그리드 */
  presidentsOb: { width: 68, height: 88 },
} as const;

/** 너비 기준 3:4 높이(반올림). `assertAspect3x4` 허용 오차를 만족한다. */
export function localPhotoBox3x4(width: number): { width: number; height: number } {
  const height = Math.round((width * 4) / 3);
  const box = { width, height };
  assertAspect3x4(box.width, box.height);
  return box;
}