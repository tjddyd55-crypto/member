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
    // 납부 목록은 실제 납부가 있는 행만. 0원 행(구형 미납·연동 삭제 후)은 미납 회원 목록에서만 보인다.
    if (row.paidAmountWon <= 0) continue;
    if (row.manualPayerName) manualEntries.push(row);
    else members.push(row);
  }
  const paidMemberKeys = new Set<string>();
  for (const row of members) {
    if (row.membershipId) paidMemberKeys.add(`m:${row.membershipId}`);
    else if (row.userId) paidMemberKeys.add(`u:${row.userId}`);
  }
  const unpaidMembers = activeMembers
    .filter((row) => {
      if (paidMemberKeys.has(`m:${row.membershipId}`)) return false;
      if (row.userId && paidMemberKeys.has(`u:${row.userId}`)) return false;
      return true;
    })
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