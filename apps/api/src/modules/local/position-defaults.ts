import type { PositionCategory, PositionOrganization } from '@prisma/client';

export type DefaultPositionDefinition = {
  name: string;
  organization: PositionOrganization;
  category: PositionCategory;
  defaultCapacity: number;
  sortOrder: number;
};

const presidium = 'PRESIDIUM' as const;
const secretariat = 'SECRETARIAT' as const;

export const DEFAULT_POSITIONS_ACTIVE: readonly DefaultPositionDefinition[] = [
  { name: '회장', organization: 'ACTIVE', category: presidium, defaultCapacity: 1, sortOrder: 10 },
  { name: '직전회장', organization: 'ACTIVE', category: presidium, defaultCapacity: 1, sortOrder: 20 },
  { name: '상임부회장', organization: 'ACTIVE', category: presidium, defaultCapacity: 1, sortOrder: 30 },
  { name: '내무부회장', organization: 'ACTIVE', category: presidium, defaultCapacity: 1, sortOrder: 40 },
  { name: '외무부회장', organization: 'ACTIVE', category: presidium, defaultCapacity: 1, sortOrder: 50 },
  { name: '감사 1', organization: 'ACTIVE', category: presidium, defaultCapacity: 1, sortOrder: 60 },
  { name: '감사 2', organization: 'ACTIVE', category: presidium, defaultCapacity: 1, sortOrder: 70 },
  { name: '사무국장', organization: 'ACTIVE', category: secretariat, defaultCapacity: 1, sortOrder: 10 },
] as const;

export const DEFAULT_POSITIONS_OB: readonly DefaultPositionDefinition[] = [
  { name: '회장', organization: 'OB', category: presidium, defaultCapacity: 1, sortOrder: 10 },
  { name: '직전회장', organization: 'OB', category: presidium, defaultCapacity: 1, sortOrder: 20 },
  { name: '부회장', organization: 'OB', category: presidium, defaultCapacity: 2, sortOrder: 30 },
  { name: '감사 1', organization: 'OB', category: presidium, defaultCapacity: 1, sortOrder: 40 },
  { name: '감사 2', organization: 'OB', category: presidium, defaultCapacity: 1, sortOrder: 50 },
  { name: '사무국장', organization: 'OB', category: secretariat, defaultCapacity: 1, sortOrder: 10 },
] as const;

export const DEFAULT_POSITIONS_BY_ORGANIZATION: Record<
  PositionOrganization,
  readonly DefaultPositionDefinition[]
> = {
  ACTIVE: DEFAULT_POSITIONS_ACTIVE,
  OB: DEFAULT_POSITIONS_OB,
};

export const ALL_DEFAULT_POSITIONS: readonly DefaultPositionDefinition[] = [
  ...DEFAULT_POSITIONS_ACTIVE,
  ...DEFAULT_POSITIONS_OB,
];