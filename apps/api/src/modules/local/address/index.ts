import { JusoAddressSearchProvider } from './juso-provider.js';
import { MockAddressSearchProvider } from './mock-provider.js';
import type { AddressSearchProvider } from './types.js';

export type { AddressSearchItem, AddressSearchResult, AddressSearchProvider } from './types.js';
export { JusoAddressSearchProvider } from './juso-provider.js';
export { MockAddressSearchProvider } from './mock-provider.js';

export function resolveAddressSearchProvider(): { provider: AddressSearchProvider; providerName: 'juso' | 'mock' } {
  const key = process.env.JUSO_API_KEY?.trim();
  if (key && process.env.NODE_ENV !== 'test') {
    return { provider: new JusoAddressSearchProvider(key), providerName: 'juso' };
  }
  return { provider: new MockAddressSearchProvider(), providerName: 'mock' };
}