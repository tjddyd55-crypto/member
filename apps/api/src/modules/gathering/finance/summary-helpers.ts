import { prisma } from '../../../lib/prisma.js';

export async function duesCountInBalance(financeYearId: string, status: string) {
  if (status !== 'CLOSED') return true;
  const snapshot = await prisma.gatheringFinanceCloseSnapshot.findUnique({ where: { financeYearId } });
  if (!snapshot) return false;
  const payload = JSON.parse(snapshot.payloadJson) as { duesInClosingBalance?: boolean };
  return payload.duesInClosingBalance === true;
}