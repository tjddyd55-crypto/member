import { requireGroupMember, assertPermission } from '../access.js';
import { prisma } from '../../../lib/prisma.js';

export async function listFinanceEntryEvents(userId: string, groupId: string) {
  const access = await requireGroupMember(userId, groupId, 'read');
  assertPermission(access, 'FINANCE_WRITE');
  const rows = await prisma.gatheringEvent.findMany({
    where: { groupId, deletedAt: null },
    select: { id: true, title: true, startsAt: true, status: true },
    orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
    take: 500,
  });
  return {
    items: rows.map((row) => ({
      id: row.id,
      title: row.title,
      startsAt: row.startsAt.toISOString(),
      status: row.status,
    })),
  };
}