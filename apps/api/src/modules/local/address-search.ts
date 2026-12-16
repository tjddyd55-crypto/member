import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { resolveAddressSearchProvider } from './address/index.js';

const KEYWORD_MIN = 2;
const KEYWORD_MAX = 80;
const SIZE_MAX = 20;

const querySchema = z.object({
  keyword: z.string(),
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(SIZE_MAX).default(10),
});

/** 행안부 API가 거절하는 특수문자·구분자를 제거하고 공백을 정리한다. */
export function sanitizeAddressKeyword(raw: string): string {
  const stripped = raw
    .trim()
  // 한글·영문·숫자·공백만 허용
    .replace(/[^0-9a-zA-Z가-힣\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped;
}

export function parseAddressSearchQuery(input: { keyword?: string; page?: string; size?: string }) {
  const parsed = querySchema.parse({
    keyword: input.keyword ?? '',
    page: input.page,
    size: input.size,
  });
  const keyword = sanitizeAddressKeyword(parsed.keyword);
  if (keyword.length < KEYWORD_MIN || keyword.length > KEYWORD_MAX) {
    throw new AppError(400, 'INVALID_KEYWORD', '검색어는 2자 이상 80자 이하로 입력하세요.');
  }
  return { keyword, page: parsed.page, size: parsed.size };
}

export async function searchAddresses(query: ReturnType<typeof parseAddressSearchQuery>) {
  const { provider, providerName } = resolveAddressSearchProvider();
  const result = await provider.search(query.keyword, query.page, query.size);
  return { provider: providerName, ...result };
}