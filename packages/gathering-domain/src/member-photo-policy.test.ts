import { describe, expect, it } from 'vitest';
import { validateMemberPhotoCrop, validateMemberPhotoUpload } from './member-photo-policy.js';

describe('로컬 증명사진 업로드 정책', () => {
  it('MIME·크기를 검사한다', () => {
    expect(validateMemberPhotoUpload('image/jpeg', 1024).ok).toBe(true);
    expect(validateMemberPhotoUpload('image/png', 1024).ok).toBe(true);
    expect(validateMemberPhotoUpload('image/heic', 1024).ok).toBe(true);
    expect(validateMemberPhotoUpload('image/heif', 1024).ok).toBe(true);
    expect(validateMemberPhotoUpload('image/webp', 1024).ok).toBe(true);
    expect(validateMemberPhotoUpload('image/gif', 1024).ok).toBe(false);
    expect(validateMemberPhotoUpload('image/jpeg', 10_000_001).ok).toBe(false);
  });

  it('3:4 크롭 비율 ±1% 를 검사한다', () => {
    expect(validateMemberPhotoCrop({ x: 0, y: 0, width: 300, height: 400 }).ok).toBe(true);
    expect(validateMemberPhotoCrop({ x: 0, y: 0, width: 300, height: 500 }).ok).toBe(false);
    expect(validateMemberPhotoCrop({ x: 0, y: 0, width: -1, height: 400 }).ok).toBe(false);
  });
});