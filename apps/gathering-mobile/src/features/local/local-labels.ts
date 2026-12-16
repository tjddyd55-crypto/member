/**
 * 로컬JC 화면 표시 명칭(D-23). 일반 모임 명칭(`src/copy.ts` ROLE_LABEL: 집행부·협의회장·총무·재무)과 분리한다.
 * 표시 문자열만 정의한다. DB enum(MembershipRole)·권한 키·직책 식별자는 바꾸지 않는다.
 */
export const LOCAL_BOARD_LABEL = '회장단';

/** 로컬 직책 표시명(PHASE 4 직책 마스터 기본값과 같은 이름). */
export const LOCAL_POSITION_LABEL = {
  PRESIDENT: '회장',
  SECRETARY_GENERAL: '사무국장',
  OFFICER: '임원',
} as const;

/** 로컬 권한 역할 표시명. 권한은 서버가 역할로 검사하며 직책 이름으로 부여하지 않는다. */
export const LOCAL_ROLE_LABEL: Record<string, string> = {
  LOCAL_OWNER: '로컬 관리자',
  LOCAL_ADMIN: '로컬 운영 담당',
  MEMBER: '회원',
};

export function localRoleLabel(role: string) {
  return LOCAL_ROLE_LABEL[role] ?? '회원';
}
