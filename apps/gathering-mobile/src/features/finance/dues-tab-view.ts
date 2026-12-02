import type { GatheringDueView, GatheringMemberView } from '@member/contracts';

export type DuesListSections = {
  members: GatheringDueView[];
  manualEntries: GatheringDueView[];
  unpaidMembers: Array<{ membershipId: string; displayName: string }>;
};

export function partitionDues(
  dues: readonly GatheringDueView[],
  activeMembers: readonly GatheringMemberView[],
): DuesListSections {
  const members: GatheringDueView[] = [];
  const manualEntries: GatheringDueView[] = [];
  for (const row of dues) {
    if (row.manualPayerName) manualEntries.push(row);
    else members.push(row);
  }
  const paidMembership = new Set(
    members.filter((row) => row.paidAmountWon > 0).map((row) => row.membershipId).filter(Boolean),
  );
  const unpaidMembers = activeMembers
    .filter((row) => !paidMembership.has(row.membershipId))
    .map((row) => ({ membershipId: row.membershipId, displayName: row.displayName }));
  members.sort((a, b) => a.displayName.localeCompare(b.displayName, 'ko'));
  manualEntries.sort((a, b) => a.displayName.localeCompare(b.displayName, 'ko'));
  unpaidMembers.sort((a, b) => a.displayName.localeCompare(b.displayName, 'ko'));
  return { members, manualEntries, unpaidMembers };
}

export function duesPaidLine(due: GatheringDueView): string {
  const parts = [`납부 합계 ${due.paidAmountWon.toLocaleString('ko-KR')}원`];
  if (due.paidAt) {
    parts.push(`최근 ${new Date(due.paidAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}`);
  }
  if (due.amountWon > due.paidAmountWon) {
    parts.push(`미납 ${(due.amountWon - due.paidAmountWon).toLocaleString('ko-KR')}원`);
  }
  return parts.join(' · ');
}