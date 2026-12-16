/** `GET /api/local/me` 응답 형태(서버 join-request.getLocalMe). */
export type LocalMeAffiliation = {
  localJcName: string;
  local: { id: string; name: string; districtName: string } | null;
};

export type LocalMeMembership = {
  status: string;
  role: string;
};

export type LocalMeResponse = {
  affiliation: LocalMeAffiliation | null;
  state: string;
  membership: LocalMeMembership | null;
};

/** 화면 분기용 단계(A/B/C/D 및 소속 안내). */
export type LocalScreenPhase =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'no_affiliation'
  | 'local_not_linked'
  | 'suspended';

export type LocalScreenView = {
  phase: LocalScreenPhase;
  /** B 단계에서 이전 요청이 거절된 경우(D-14). */
  rejected: boolean;
};

export function resolveLocalScreenView(payload: LocalMeResponse): LocalScreenView {
  const { affiliation, state, membership } = payload;
  if (state === 'NO_AFFILIATION') return { phase: 'no_affiliation', rejected: false };
  if (state === 'LOCAL_NOT_LINKED') return { phase: 'local_not_linked', rejected: false };
  if (state === 'SERVICE_NOT_ENABLED') return { phase: 'A', rejected: false };
  if (state === 'PENDING' || membership?.status === 'PENDING') {
    return { phase: 'C', rejected: false };
  }
  if (state === 'ACTIVE' || membership?.status === 'ACTIVE') {
    return { phase: 'D', rejected: false };
  }
  if (state === 'SUSPENDED' || membership?.status === 'SUSPENDED') {
    return { phase: 'suspended', rejected: false };
  }
  const rejected = state === 'REJECTED' || membership?.status === 'REJECTED';
  if (
    state === 'NOT_REQUESTED' ||
    state === 'WITHDRAWN' ||
    rejected ||
    membership?.status === 'WITHDRAWN'
  ) {
    return { phase: 'B', rejected };
  }
  if (!affiliation?.local) return { phase: 'local_not_linked', rejected: false };
  return { phase: 'B', rejected: false };
}

export function localJoinRequestLabel(rejected: boolean) {
  return rejected ? '다시 가입 요청' : '가입 요청';
}

export function localDisplayName(payload: LocalMeResponse) {
  return payload.affiliation?.local?.name ?? payload.affiliation?.localJcName ?? '';
}

/** 프로필·요약 화면용 로컬 회원 상태 문구 (서버 state·membership 기준). */
export function localMembershipStatusLabel(payload: LocalMeResponse): string {
  const view = resolveLocalScreenView(payload);
  switch (view.phase) {
    case 'D':
      return '승인';
    case 'C':
      return '승인 대기';
    case 'suspended':
      return '이용 제한';
    case 'no_affiliation':
      return '소속 없음';
    case 'local_not_linked':
      return '로컬 미연결';
    case 'A':
      return '서비스 미개시';
    case 'B':
      return view.rejected ? '가입 거절' : '미가입';
    default:
      return payload.state || '확인 필요';
  }
}