import type { AdminProfileLinkBody } from '../../api/client';

export const PROFILE_LINK_NOTE_MAX = 300;

export type ProfileLinkFormInput = {
  memberProfileId: string;
  identityVerified: boolean;
  verificationNote: string;
};

export function duplicateGroupReasonLabel(reason: 'memberNumber' | 'phone' | 'nameBirth'): string {
  if (reason === 'memberNumber') return '회원번호';
  if (reason === 'phone') return '연락처';
  return '이름+생일';
}

export function profileLinkMatchReasonLabel(reason: 'phone' | 'name'): string {
  return reason === 'phone' ? '연락처 일치' : '이름 일치';
}

export function profileLinkConfidenceLabel(confidence: 'HIGH' | 'MEDIUM' | 'LOW'): string {
  if (confidence === 'HIGH') return '높음';
  if (confidence === 'MEDIUM') return '보통';
  return '낮음';
}

export function formatSuggestionCountBadge(count: number): string {
  if (count <= 0) return '';
  if (count >= 11) return '10+';
  return String(count);
}

export function normalizeProfileLinkSearchQuery(raw: string): string | null {
  const q = raw.trim();
  if (q.length < 1 || q.length > 50) return null;
  return q;
}

export function canSubmitProfileLink(input: ProfileLinkFormInput): boolean {
  const note = input.verificationNote.trim();
  return (
    input.memberProfileId.length > 0 &&
    input.identityVerified === true &&
    note.length >= 1 &&
    note.length <= PROFILE_LINK_NOTE_MAX
  );
}

/** 체크·메모·후보가 모두 충족될 때만 `identityVerified: true` 본문을 만든다. */
export function buildProfileLinkBody(input: ProfileLinkFormInput): AdminProfileLinkBody | null {
  if (!canSubmitProfileLink(input)) return null;
  return {
    memberProfileId: input.memberProfileId,
    identityVerified: true,
    verificationNote: input.verificationNote.trim(),
  };
}

export function profileLinkErrorMessage(code: string | undefined, fallback: string): string {
  switch (code) {
    case 'LOCAL_MEMBER_NOT_ACTIVE':
      return '활성 로컬 회원만 연결할 수 있습니다.';
    case 'LOCAL_MEMBERSHIP_ALREADY_LINKED':
      return '이미 프로필이 연결된 계정입니다.';
    case 'LOCAL_PROFILE_ALREADY_LINKED':
      return '선택한 회원 프로필은 다른 계정에 연결되어 있습니다.';
    case 'LOCAL_MEMBERSHIP_NOT_FOUND':
    case 'LOCAL_PROFILE_NOT_FOUND':
      return '대상을 찾을 수 없습니다. 목록을 새로고침한 뒤 다시 시도하세요.';
    case 'LOCAL_FORBIDDEN':
      return '관리자 권한이 없습니다.';
    default:
      return fallback;
  }
}

export function profileLinkConfirmMessage(accountDisplayName: string, profileName: string): string {
  const account = accountDisplayName.trim() || '계정';
  return `${account} ↔ ${profileName}\n\n연결은 연결 해제를 통해서만 되돌릴 수 있습니다. 계속하시겠습니까?`;
}

export function profileLinkHistoryActionLabel(action: 'LINKED' | 'UNLINKED'): string {
  return action === 'LINKED' ? '연결' : '연결 해제';
}