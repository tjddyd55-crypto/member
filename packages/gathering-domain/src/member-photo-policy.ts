export const MEMBER_PHOTO_MAX_BYTES = 10_000_000;

/** 증명사진 원본 업로드 허용 MIME(피커 반환 형식). 크롭본은 클라이언트에서 JPEG로 생성한다. */
export const MEMBER_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/heif',
  'image/webp',
] as const;

export type MemberPhotoRejectionCode = 'UNSUPPORTED_TYPE' | 'FILE_TOO_LARGE' | 'INVALID_CROP';

export type MemberPhotoValidation =
  | { ok: true }
  | { ok: false; code: MemberPhotoRejectionCode };

const MIME_SET = new Set<string>(MEMBER_PHOTO_MIME_TYPES);

const ASPECT_TARGET = 3 / 4;
const ASPECT_TOLERANCE = 0.01;

export function validateMemberPhotoUpload(mimeType: string, sizeBytes: number): MemberPhotoValidation {
  if (!MIME_SET.has(mimeType)) return { ok: false, code: 'UNSUPPORTED_TYPE' };
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > MEMBER_PHOTO_MAX_BYTES) {
    return { ok: false, code: 'FILE_TOO_LARGE' };
  }
  return { ok: true };
}

/** 크롭 사각형 비율(가로÷세로)이 3:4 ±1% 인지 검사한다. */
export function validateMemberPhotoCrop(input: {
  x: number;
  y: number;
  width: number;
  height: number;
}): MemberPhotoValidation {
  const { x, y, width, height } = input;
  if (![x, y, width, height].every((n) => Number.isInteger(n) && n >= 0)) {
    return { ok: false, code: 'INVALID_CROP' };
  }
  if (width <= 0 || height <= 0) return { ok: false, code: 'INVALID_CROP' };
  const ratio = width / height;
  const lower = ASPECT_TARGET * (1 - ASPECT_TOLERANCE);
  const upper = ASPECT_TARGET * (1 + ASPECT_TOLERANCE);
  if (ratio < lower || ratio > upper) return { ok: false, code: 'INVALID_CROP' };
  return { ok: true };
}