import type { LocalPermissionGrantStatus, LocalSuccessorStatus } from '../../api/client';

export const GRANTABLE_LOCAL_PERMISSION_KEYS = [
  'members.approve',
  'members.manage',
  'positions.manage',
  'notices.manage',
  'documents.manage',
  'sms.manage',
] as const;

export type GrantableLocalPermissionKey = (typeof GRANTABLE_LOCAL_PERMISSION_KEYS)[number];

export function permissionKeyLabel(key: string): string {
  switch (key) {
    case 'members.approve':
      return '가입 승인';
    case 'members.manage':
      return '회원 관리';
    case 'positions.manage':
      return '직책 관리';
    case 'notices.manage':
      return '공지 관리';
    case 'documents.manage':
      return '자료 관리';
    case 'sms.manage':
      return '문자 관리';
    default:
      return key;
  }
}

export function permissionGrantStatusLabel(status: LocalPermissionGrantStatus | string): string {
  switch (status) {
    case 'ACTIVE':
      return '유효';
    case 'SCHEDULED':
      return '예약';
    case 'EXPIRED':
      return '만료';
    case 'REVOKED':
      return '철회';
    default:
      return status;
  }
}

export function isPermissionGrantRevocable(status: LocalPermissionGrantStatus): boolean {
  return status === 'ACTIVE' || status === 'SCHEDULED';
}

export function formatMemberSearchIdentity(item: {
  memberNumber: string | null;
  position: string | null;
  memberClass: 'YB' | 'OB' | null;
  primaryCompany: { name: string | null } | null;
}): string {
  const parts = [
    item.memberNumber,
    item.memberClass === 'YB' ? '현역' : item.memberClass === 'OB' ? '특우' : null,
    item.position,
    item.primaryCompany?.name,
  ].filter((part): part is string => Boolean(part && part.trim()));
  return parts.join(' · ');
}

export function successorStatusLabel(status: LocalSuccessorStatus | string): string {
  switch (status) {
    case 'NOMINATED':
      return '지정됨';
    case 'ACCEPTED':
      return '수락됨';
    case 'DECLINED':
      return '거절됨';
    case 'CANCELLED':
      return '취소됨';
    case 'APPLIED':
      return '적용됨';
    default:
      return status;
  }
}

export function handoverOrganizationLabel(organization: 'ACTIVE' | 'OB'): string {
  return organization === 'ACTIVE' ? '현역' : '특우';
}

const SUCCESSOR_TARGET_YEAR_MAX_OFFSET = 5;

export function defaultSuccessorTargetYear(now: Date = new Date()): number {
  return now.getFullYear();
}

export function clampSuccessorTargetYear(year: number, now: Date = new Date()): number {
  const min = now.getFullYear();
  const max = min + SUCCESSOR_TARGET_YEAR_MAX_OFFSET;
  if (year < min) return min;
  if (year > max) return max;
  return year;
}

export function stepSuccessorTargetYear(year: number, delta: -1 | 1, now: Date = new Date()): number {
  return clampSuccessorTargetYear(year + delta, now);
}

const SECRETARY_YEAR_PAST_OFFSET = 1;
const SECRETARY_YEAR_FUTURE_OFFSET = 5;

export function rosterConfirmationStatusLabel(status: string): string {
  switch (status) {
    case 'CONFIRMED':
      return '확정';
    case 'REVOKED':
      return '해지';
    default:
      return status;
  }
}

export function rosterConfirmRequiresLabel(requires: 'PRESIDENT' | 'SECRETARY_GENERAL' | string): string {
  switch (requires) {
    case 'PRESIDENT':
      return '회장만 확정';
    case 'SECRETARY_GENERAL':
      return '사무국장도 확정';
    default:
      return requires;
  }
}

export function canSecretaryConfirmRoster(params: {
  isOwner: boolean;
  rosterConfirmRequires: 'PRESIDENT' | 'SECRETARY_GENERAL' | string;
  myProfileId: string | null;
  secretaryProfileIds: string[];
}): boolean {
  if (params.isOwner) return true;
  if (params.rosterConfirmRequires !== 'SECRETARY_GENERAL') return false;
  if (!params.myProfileId) return false;
  return params.secretaryProfileIds.includes(params.myProfileId);
}

export function defaultSecretaryYear(now: Date = new Date()): number {
  return now.getFullYear();
}

export function clampSecretaryYear(year: number, now: Date = new Date()): number {
  const base = now.getFullYear();
  const min = base - SECRETARY_YEAR_PAST_OFFSET;
  const max = base + SECRETARY_YEAR_FUTURE_OFFSET;
  if (year < min) return min;
  if (year > max) return max;
  return year;
}

export function stepSecretaryYear(year: number, delta: -1 | 1, now: Date = new Date()): number {
  return clampSecretaryYear(year + delta, now);
}

export function formatHandoverDateKst(iso: string | null | undefined): string {
  if (!iso) return '미설정';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '미설정';
  return d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });
}

export function parseEffectiveDateInput(raw: string): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: '' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { ok: false, message: '효력일은 YYYY-MM-DD 형식으로 입력하세요.' };
  }
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return { ok: false, message: '유효한 날짜가 아닙니다.' };
  }
  return { ok: true, value: trimmed };
}

export function isSuccessorPlanOpen(status: LocalSuccessorStatus): boolean {
  return status === 'NOMINATED' || status === 'ACCEPTED';
}

export function isLocalOwnerRole(role: string | null | undefined): boolean {
  return role === 'LOCAL_OWNER';
}

export function localHandoverErrorMessage(code: string | undefined, fallback: string): string {
  switch (code) {
    case 'SUCCESSOR_PLAN_NOT_FOUND':
      return '차기 회장 지정 기록을 찾을 수 없습니다.';
    case 'SUCCESSOR_PLAN_STATE':
      return '현재 상태에서는 이 작업을 할 수 없습니다.';
    case 'SUCCESSOR_PLAN_EXISTS':
      return '해당 연도·조직에 이미 진행 중인 차기 회장 지정이 있습니다.';
    case 'SUCCESSOR_NOT_LINKED':
      return '후보 회원이 로컬 멤버십과 연결되어 있지 않습니다.';
    case 'SUCCESSOR_NOT_ACTIVE':
      return '후보는 활성 로컬 멤버십이 있어야 합니다.';
    case 'HANDOVER_EFFECTIVE_DATE_REQUIRED':
      return '효력일이 설정되어 있어야 합니다.';
    case 'HANDOVER_NOT_DUE':
      return '아직 효력일이 도래하지 않았습니다.';
    case 'HANDOVER_ORGANIZATION_NOT_OWNER':
      return '소유권 이전은 현역 조직의 차기 회장 지정에만 적용됩니다.';
    case 'HANDOVER_OWNER_AMBIGUOUS':
      return '현재 로컬 소유자를 하나로 특정할 수 없습니다.';
    case 'PERMISSION_KEY_NOT_GRANTABLE':
      return '이 권한 키는 부여할 수 없습니다.';
    case 'PERMISSION_KEY_INVALID':
      return '지원하지 않는 권한 키입니다.';
    case 'PERMISSION_GRANT_NOT_FOUND':
      return '권한 부여 기록을 찾을 수 없습니다.';
    case 'PERMISSION_GRANT_TARGET_INELIGIBLE':
      return '일반 회원만 권한 부여 대상이 될 수 있습니다.';
    case 'PERMISSION_GRANT_SELF':
      return '본인에게 권한을 부여할 수 없습니다.';
    case 'PERMISSION_GRANT_EXISTS':
      return '동일 회원에게 이미 유효한 권한이 있습니다.';
    case 'SECRETARY_POSITION_MISSING':
      return '사무국장 직책 또는 해당 연도 슬롯이 없습니다.';
    case 'SECRETARY_NOT_LINKED':
      return '후보 회원이 로컬 멤버십과 연결되어 있지 않습니다.';
    case 'SECRETARY_SELF':
      return '소유자는 본인을 사무국장으로 지정할 수 없습니다.';
    case 'ROSTER_CONFIRMATION_NOT_FOUND':
      return '명부 확정 기록을 찾을 수 없습니다.';
    case 'EMERGENCY_HANDOVER_NOT_FOUND':
      return '비상 인계 요청을 찾을 수 없습니다.';
    case 'EMERGENCY_HANDOVER_STATE':
      return '현재 상태에서는 이 작업을 할 수 없습니다.';
    case 'EMERGENCY_HANDOVER_SELF':
      return '본인을 비상 인계 후보로 지정할 수 없습니다.';
    case 'EMERGENCY_HANDOVER_EXISTS':
      return '이미 처리 중인 비상 인계 요청이 있습니다.';
    case 'LOCAL_FORBIDDEN':
      return '이 작업을 할 권한이 없습니다.';
    case 'LOCAL_NOT_FOUND':
      return '로컬을 찾을 수 없습니다.';
    default:
      return fallback;
  }
}

export function resolveLocalHandoverError(error: unknown, fallback: string): string {
  if (error instanceof TypeError) {
    return '네트워크에 연결할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  if (
    error &&
    typeof error === 'object' &&
    'status' in error &&
    'message' in error &&
    typeof (error as { message: unknown }).message === 'string'
  ) {
    const apiErr = error as { status: number; code?: string; message: string };
    if (apiErr.status === 403) {
      return localHandoverErrorMessage('LOCAL_FORBIDDEN', apiErr.message);
    }
    return localHandoverErrorMessage(apiErr.code, apiErr.message || fallback);
  }
  if (error instanceof Error) return error.message;
  return fallback;
}

export function formatPreviewAssignmentLine(params: {
  positionName: string;
  memberNames: string[];
}): string {
  const names = params.memberNames.filter(Boolean);
  const label = names.length > 0 ? names.join(', ') : '미배정';
  return `${params.positionName}: ${label}`;
}

export function emergencyHandoverStatusLabel(status: string): string {
  switch (status) {
    case 'REQUESTED':
      return '요청됨';
    case 'APPROVED':
      return '승인됨';
    case 'REJECTED':
      return '거절됨';
    case 'CANCELLED':
      return '취소됨';
    default:
      return status;
  }
}

export function permissionGrantsEnforcedLabel(enforced: boolean): string {
  return enforced ? '권한 부여 강제 사용 중' : '전환 전';
}

export function isHandoverEffectiveDateDue(
  effectiveDate: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!effectiveDate) return false;
  const d = new Date(effectiveDate);
  if (Number.isNaN(d.getTime())) return false;
  return d.getTime() <= now.getTime();
}

export function canShowSuccessorHandoverApply(params: {
  plan: {
    status: LocalSuccessorStatus | string;
    organization: 'ACTIVE' | 'OB' | string;
    effectiveDate: string | null;
    nominee: { memberProfileId: string };
  };
  isOwner: boolean;
  myProfileId: string | null;
  now?: Date;
}): boolean {
  if (params.plan.status !== 'ACCEPTED') return false;
  if (params.plan.organization !== 'ACTIVE') return false;
  if (!isHandoverEffectiveDateDue(params.plan.effectiveDate, params.now)) return false;
  if (params.isOwner) return true;
  if (!params.myProfileId) return false;
  return params.plan.nominee.memberProfileId === params.myProfileId;
}

export function firstDueActiveHandoverPlan<T extends { id: string; organization: string; effectiveDate?: string | null }>(
  duePlans: T[],
): T | null {
  const active = duePlans.filter((plan) => plan.organization === 'ACTIVE');
  if (active.length === 0) return null;
  return [...active].sort((a, b) => {
    const aTime = a.effectiveDate ? new Date(a.effectiveDate).getTime() : Number.POSITIVE_INFINITY;
    const bTime = b.effectiveDate ? new Date(b.effectiveDate).getTime() : Number.POSITIVE_INFINITY;
    if (aTime !== bTime) return aTime - bTime;
    return a.id.localeCompare(b.id);
  })[0] ?? null;
}

export function canShowEvaluateHandovers(params: {
  isOwner: boolean;
  myProfileId: string | null;
  duePlans: Array<{ organization: 'ACTIVE' | 'OB' | string; id: string; effectiveDate?: string | null }>;
  planItems: Array<{ id: string; nominee: { memberProfileId: string } }>;
}): boolean {
  const firstDue = firstDueActiveHandoverPlan(params.duePlans);
  if (!firstDue) return false;
  if (params.isOwner) return true;
  if (!params.myProfileId) return false;
  const plan = params.planItems.find((item) => item.id === firstDue.id);
  return plan?.nominee.memberProfileId === params.myProfileId;
}
