import type { AddressSearchProvider } from './types.js';

const MOCK_ADDRESSES = [
  {
    postalCode: '00001',
    roadAddress: '서울특별시 예시구 예시로 1',
    jibunAddress: '서울특별시 예시구 가상동 1',
    buildingName: '예시빌딩',
  },
  {
    postalCode: '00002',
    roadAddress: '서울특별시 예시구 예시로 2',
    jibunAddress: '서울특별시 예시구 가상동 2',
  },
  {
    postalCode: '00003',
    roadAddress: '가상특별시 데모구 데모대로 10',
    jibunAddress: '가상특별시 데모구 데모리 10',
    buildingName: '데모타워',
  },
  {
    postalCode: '00004',
    roadAddress: '가상특별시 데모구 예시로 99',
    jibunAddress: '가상특별시 데모구 가상리 99',
  },
];

type MockRow = (typeof MOCK_ADDRESSES)[number] & { buildingName?: string };

function matchesKeyword(haystack: string, keyword: string) {
  return haystack.includes(keyword);
}

function rowBuildingName(row: MockRow) {
  return 'buildingName' in row ? row.buildingName : undefined;
}

export class MockAddressSearchProvider implements AddressSearchProvider {
  async search(keyword: string, page: number, size: number) {
    const needle = keyword.trim();
    const filtered = MOCK_ADDRESSES.filter((row) => {
      const buildingName = rowBuildingName(row);
      return (
        matchesKeyword(row.roadAddress, needle)
        || matchesKeyword(row.jibunAddress, needle)
        || (buildingName != null && matchesKeyword(buildingName, needle))
      );
    });
    const start = (page - 1) * size;
    const items = filtered.slice(start, start + size).map((row) => {
      const buildingName = rowBuildingName(row);
      return {
        postalCode: row.postalCode,
        roadAddress: row.roadAddress,
        jibunAddress: row.jibunAddress,
        ...(buildingName ? { buildingName } : {}),
      };
    });
    return { total: filtered.length, items };
  }
}