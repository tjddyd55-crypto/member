import type { PositionOrganization } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';

/** 사무국장 직책 마스터 id. 없으면 SECRETARIAT·sortOrder 10 기본 형태로 조회한다. */
export async function findSecretaryMasterId(
  localId: string,
  organization: PositionOrganization,
): Promise<string | null> {
  const byName = await prisma.positionMaster.findFirst({
    where: { localId, organization, name: '사무국장', isActive: true },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (byName) return byName.id;

  const byDefaultShape = await prisma.positionMaster.findFirst({
    where: {
      localId,
      organization,
      category: 'SECRETARIAT',
      sortOrder: 10,
      isActive: true,
    },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  return byDefaultShape?.id ?? null;
}