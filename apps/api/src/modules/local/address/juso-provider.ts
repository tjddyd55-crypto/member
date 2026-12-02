import { AppError } from '../../../lib/errors.js';
import type { AddressSearchProvider, AddressSearchItem } from './types.js';

const JUSO_ENDPOINT = 'https://business.juso.go.kr/addrlink/addrLinkApi.do';
const JUSO_TIMEOUT_MS = 5_000;

type JusoCommon = { errorCode: string; errorMessage?: string; totalCount?: string; countPerPage?: string };
type JusoRow = { zipNo?: string; roadAddr?: string; jibunAddr?: string; bdNm?: string };
type JusoPayload = { results?: { common?: JusoCommon; juso?: JusoRow[] } };

function mapRow(row: JusoRow): AddressSearchItem | null {
  const postalCode = row.zipNo?.trim() ?? '';
  const roadAddress = row.roadAddr?.trim() ?? '';
  const jibunAddress = row.jibunAddr?.trim() ?? '';
  if (!postalCode || !roadAddress) return null;
  const buildingName = row.bdNm?.trim();
  return {
    postalCode,
    roadAddress,
    jibunAddress,
    ...(buildingName ? { buildingName } : {}),
  };
}

export class JusoAddressSearchProvider implements AddressSearchProvider {
  constructor(private readonly confmKey: string) {}

  async search(keyword: string, page: number, size: number) {
    const url = new URL(JUSO_ENDPOINT);
    url.searchParams.set('confmKey', this.confmKey);
    url.searchParams.set('resultType', 'json');
    url.searchParams.set('currentPage', String(page));
    url.searchParams.set('countPerPage', String(size));
    url.searchParams.set('keyword', keyword);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), JUSO_TIMEOUT_MS);
    try {
      const response = await fetch(url.toString(), { signal: controller.signal });
      if (!response.ok) {
        throw new AppError(502, 'ADDRESS_SEARCH_UNAVAILABLE', '주소 검색을 일시적으로 사용할 수 없습니다.');
      }
      const payload = (await response.json()) as JusoPayload;
      const common = payload.results?.common;
      if (!common) {
        throw new AppError(502, 'ADDRESS_SEARCH_UNAVAILABLE', '주소 검색을 일시적으로 사용할 수 없습니다.');
      }
      if (common.errorCode !== '0') {
        throw new AppError(502, 'ADDRESS_SEARCH_UNAVAILABLE', '주소 검색을 일시적으로 사용할 수 없습니다.');
      }
      const rows = payload.results?.juso ?? [];
      const items = rows.map(mapRow).filter((row): row is AddressSearchItem => row != null);
      const total = Number.parseInt(common.totalCount ?? String(items.length), 10);
      return { total: Number.isFinite(total) ? total : items.length, items };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(502, 'ADDRESS_SEARCH_UNAVAILABLE', '주소 검색을 일시적으로 사용할 수 없습니다.');
    } finally {
      clearTimeout(timer);
    }
  }
}