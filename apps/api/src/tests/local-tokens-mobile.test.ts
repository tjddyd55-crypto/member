import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LOCAL_COLORS,
  LOCAL_PHOTO_SIZES,
  localPhotoBox3x4,
} from '../../../gathering-mobile/src/features/local/local-tokens';
import { assertAspect3x4 } from '../../../gathering-mobile/src/features/local/member-photo-crop';

const FIGMA_CORE = {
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
} as const;

const mobileRoot = new URL('../../../gathering-mobile/', import.meta.url);

function walkLocalSource(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkLocalSource(full, acc);
    } else if (/\.(tsx?|jsx?)$/.test(name)) {
      acc.push(full);
    }
  }
  return acc;
}

describe('LOCAL_COLORS · LOCAL_PHOTO_SIZES', () => {
  it('Figma §3 핵심 hex와 일치한다', () => {
    for (const [key, hex] of Object.entries(FIGMA_CORE)) {
      expect(LOCAL_COLORS[key as keyof typeof FIGMA_CORE]).toBe(hex);
    }
  });

  it('회원수첩 목록·상세 사진 크기를 유지한다', () => {
    expect(LOCAL_PHOTO_SIZES.list).toEqual({ width: 68, height: 91 });
    expect(LOCAL_PHOTO_SIZES.detail).toEqual({ width: 120, height: 160 });
    expect(LOCAL_PHOTO_SIZES.presidentsActiveYb).toEqual({ width: 80, height: 104 });
    expect(LOCAL_PHOTO_SIZES.presidentsOb).toEqual({ width: 68, height: 88 });
  });

  it('localPhotoBox3x4는 assertAspect3x4 정책을 만족한다', () => {
    for (const w of [68, 72, 80, 120]) {
      const box = localPhotoBox3x4(w);
      assertAspect3x4(box.width, box.height);
      expect(box.width).toBe(w);
    }
    expect(localPhotoBox3x4(68)).toEqual({ width: 68, height: 91 });
    expect(localPhotoBox3x4(120)).toEqual({ width: 120, height: 160 });
  });
});

describe('IdPhoto3x4 · MemberPhoto 소스', () => {
  it('MemberPhoto가 IdPhoto3x4를 사용한다', () => {
    const photo = readFileSync(new URL('src/features/local/MemberPhoto.tsx', mobileRoot), 'utf8');
    expect(photo).toMatch(/IdPhoto3x4/);
    expect(photo).toMatch(/assertAspect3x4/);
    expect(photo).toMatch(/status === 403/);
    expect(photo).toMatch(/'cropped'/);
    expect(photo).not.toMatch(/#edf2f6/);
    const idPhoto = readFileSync(new URL('src/features/local/IdPhoto3x4.tsx', mobileRoot), 'utf8');
    expect(idPhoto).toMatch(/LOCAL_COLORS\.light/);
    expect(idPhoto).toMatch(/LOCAL_COLORS\.subtle/);
  });

  it('navy hex 리터럴은 local-tokens.ts에만 있다', () => {
    const allowlist = new Set([
      new URL('src/features/local/local-tokens.ts', mobileRoot).pathname,
    ]);
    const navyLiteral = /#17315b/i;
    const localDir = new URL('src/features/local/', mobileRoot).pathname;
    const appLocalDir = new URL('app/(app)/local/', mobileRoot).pathname;
    const offenders: string[] = [];
    for (const file of [...walkLocalSource(localDir), ...walkLocalSource(appLocalDir)]) {
      if (allowlist.has(file)) continue;
      const text = readFileSync(file, 'utf8');
      if (navyLiteral.test(text)) offenders.push(file);
    }
    // 문서·주석이 아닌 런타임 색상은 토큰 모듈 단일 정의만 허용
    expect(offenders, offenders.join('\n')).toEqual([]);
  });
});