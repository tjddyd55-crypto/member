import type { PositionOrganization } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';

type FindPresidentOptions = { includeInactive?: boolean };

/** 회장 직책 마스터. 역대회장 조회는 includeInactive로 비활성 마스터까지 포함한다. */
export async function findPresidentMasterId(
  localId: string,
  organization: PositionOrganization,
  options: FindPresidentOptions = {},
): Promise<string | null> {
  const activeOnly = options.includeInactive ? {} : ({ isActive: true } as const);
  const byName = await prisma.positionMaster.findFirst({
    where: { localId, organization, name: '회장', ...activeOnly },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (byName) return byName.id;

  const byDefaultShape = await prisma.positionMaster.findFirst({
    where: {
      localId,
      organization,
      category: 'PRESIDIUM',
      sortOrder: 10,
      ...activeOnly,
    },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  return byDefaultShape?.id ?? null;
}

export function isPresidentPosition(position: { name: string; category: string; sortOrder: number }): boolean {
  if (position.name === '회장') return true;
  return position.category === 'PRESIDIUM' && position.sortOrder === 10;
}