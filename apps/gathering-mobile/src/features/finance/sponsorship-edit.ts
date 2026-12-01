/** 찬조·협찬 수정 화면으로 가는 경로. 쓰기 가능한 행에서만 쓴다. */
export function sponsorshipEditHref(groupId: string, sponsorshipId: string): string {
  return `/(app)/groups/${groupId}/finance/add?sponsorship=1&sponsorshipId=${encodeURIComponent(sponsorshipId)}`;
}

export function canOpenSponsorshipEditor(writable: boolean): boolean {
  return writable;
}
