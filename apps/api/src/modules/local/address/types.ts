export type AddressSearchItem = {
  postalCode: string;
  roadAddress: string;
  jibunAddress: string;
  buildingName?: string;
};

export type AddressSearchResult = {
  provider: 'juso' | 'mock';
  total: number;
  items: AddressSearchItem[];
};

export interface AddressSearchProvider {
  search(keyword: string, page: number, size: number): Promise<Omit<AddressSearchResult, 'provider'>>;
}