import type {
  LocalPositionAssignmentSlotItem,
  LocalPositionHistoryEntry,
  LocalPositionMaster,
} from '../../api/client';

export type PositionShape = {
  name: string;
  category: 'PRESIDIUM' | 'SECRETARIAT' | 'OFFICER';
  sortOrder: number;
};

/** 서버 president-master.isPresidentPosition 과 동일 규칙 */
export function isPresidentPosition(position: PositionShape): boolean {
  if (position.name === '회장') return true;
  return position.category === 'PRESIDIUM' && position.sortOrder === 10;
}

export function shouldShowTermNumberField(position: PositionShape): boolean {
  return isPresidentPosition(position);
}

export type PositionMasterShape = Pick<LocalPositionMaster, 'id' | 'name' | 'category' | 'sortOrder'>;

export function findPositionMasterById(
  positionId: string,
  masters: PositionMasterShape[],
): PositionShape | null {
  const master = masters.find((m) => m.id === positionId);
  if (!master) return null;
  return { name: master.name, category: master.category, sortOrder: master.sortOrder };
}

/** 연도 슬롯이 아닌 직책 마스터 기준으로 대수 필드 노출 여부 */
export function shouldShowTermNumberFieldForPositionId(
  positionId: string,
  masters: PositionMasterShape[],
): boolean {
  const shape = findPositionMasterById(positionId, masters);
  if (!shape) return false;
  return isPresidentPosition(shape);
}

export type EditAssignmentTermDecision =
  | { action: 'omit' }
  | { action: 'set'; value: number | null };

/** 배정 수정 시 대수 전송 규칙: 회원 교체 시 명시 입력 전까지 termNumber 생략 */
export function resolveEditAssignmentTermNumber(params: {
  showTermField: boolean;
  memberChanged: boolean;
  parsed: TermNumberParseResult;
}): EditAssignmentTermDecision {
  if (!params.showTermField) return { action: 'omit' };
  if (!params.parsed.ok) return { action: 'omit' };
  if (params.memberChanged) {
    if (params.parsed.value === null) return { action: 'omit' };
    return { action: 'set', value: params.parsed.value };
  }
  return { action: 'set', value: params.parsed.value };
}

export type TermNumberParseResult =
  | { ok: true; value: number | null }
  | { ok: false; message: string };

export function parseTermNumberInput(raw: string): TermNumberParseResult {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, message: '대수는 1~999 사이 정수만 입력할 수 있습니다.' };
  }
  const n = Number(trimmed);
  if (!Number.isInteger(n) || n < 1 || n > 999) {
    return { ok: false, message: '대수는 1~999 사이 정수만 입력할 수 있습니다.' };
  }
  return { ok: true, value: n };
}

export function formatTermNumberSuffix(termNumber: number | null): string {
  if (termNumber == null) return '';
  return ` · ${termNumber}대`;
}

const CATEGORY_ORDER: Record<PositionShape['category'], number> = {
  PRESIDIUM: 0,
  SECRETARIAT: 1,
  OFFICER: 2,
};

export function compareAssignmentSlots(
  a: LocalPositionAssignmentSlotItem,
  b: LocalPositionAssignmentSlotItem,
): number {
  const sa = a.slot;
  const sb = b.slot;
  if (sa.organization !== sb.organization) {
    return sa.organization < sb.organization ? -1 : 1;
  }
  const ca = CATEGORY_ORDER[sa.category];
  const cb = CATEGORY_ORDER[sb.category];
  if (ca !== cb) return ca - cb;
  if (sa.sortOrder !== sb.sortOrder) return sa.sortOrder - sb.sortOrder;
  return sa.name.localeCompare(sb.name, 'ko');
}

export function filterAssignmentsByOrganization(
  items: LocalPositionAssignmentSlotItem[],
  organization: 'ACTIVE' | 'OB',
): LocalPositionAssignmentSlotItem[] {
  return items
    .filter((item) => item.slot.organization === organization)
    .sort(compareAssignmentSlots);
}

export function defaultAdminPositionsYear(now: Date = new Date()): number {
  return now.getFullYear();
}

const YEAR_MIN = 1900;
const YEAR_MAX = 2200;

export function stepPositionYear(year: number, delta: -1 | 1): number {
  const next = year + delta;
  if (next < YEAR_MIN) return YEAR_MIN;
  if (next > YEAR_MAX) return YEAR_MAX;
  return next;
}

export function positionAdminErrorMessage(code: string | undefined, fallback: string): string {
  switch (code) {
    case 'POSITION_TERM_NUMBER_NOT_ALLOWED':
      return '대수는 회장 직책 배정에만 설정할 수 있습니다.';
    case 'POSITION_YEAR_INVALID':
      return '연도는 1900~2200 사이 정수여야 합니다.';
    case 'POSITION_SLOT_MISSING':
      return '해당 연도에 활성 직책 슬롯이 없습니다.';
    case 'POSITION_ASSIGNMENT_DUPLICATE':
      return '이미 같은 직책에 배정된 회원입니다.';
    case 'POSITION_CAPACITY_FULL':
      return '직책 정원이 가득 찼습니다.';
    case 'POSITION_ASSIGNMENT_NOT_FOUND':
      return '직책 배정을 찾을 수 없습니다.';
    case 'POSITION_NOT_FOUND':
      return '직책을 찾을 수 없습니다.';
    case 'POSITION_DUPLICATE':
      return '같은 조직에 동일한 직책명이 이미 있습니다.';
    case 'POSITION_SLOT_DUPLICATE':
      return '같은 연도에 직책이 중복되었습니다.';
    case 'POSITION_COPY_SOURCE_EMPTY':
      return '복사할 활성 직책 슬롯이 없습니다.';
    case 'MEMBER_PROFILE_NOT_FOUND':
      return '회원 프로필을 찾을 수 없습니다.';
    case 'LOCAL_FORBIDDEN':
      return '관리자 권한이 없습니다.';
    default:
      return fallback;
  }
}

export function resolvePositionAdminError(error: unknown, fallback: string): string {
  if (error instanceof Error && 'code' in error) {
    const code = (error as Error & { code?: string }).code;
    return positionAdminErrorMessage(code, error.message || fallback);
  }
  if (error instanceof Error) return error.message;
  return fallback;
}

export function copyYearConfirmMessage(
  fromYear: number,
  toYear: number,
  includeAssignments: boolean,
): string {
  const assignmentNote = includeAssignments
    ? ' 활성 회원 배정도 가능한 범위에서 함께 복사합니다.'
    : ' 직책 슬롯만 복사합니다.';
  return `${fromYear}년 구성을 ${toYear}년으로 복사할까요?${assignmentNote} 기존 슬롯은 덮어쓰지 않습니다.`;
}

export function removeAssignmentConfirmMessage(memberName: string, positionName: string): string {
  return `${positionName} 직책에서 ${memberName} 님 배정을 해임할까요?`;
}

export function positionHistoryActionLabel(action: string): string {
  switch (action) {
    case 'LOCAL_POSITION_ASSIGNED':
      return '배정';
    case 'LOCAL_POSITION_ASSIGNMENT_UPDATED':
      return '변경';
    case 'LOCAL_POSITION_ASSIGNMENT_REMOVED':
      return '해임';
    case 'LOCAL_POSITION_YEAR_COPIED':
      return '연도 복사';
    default:
      return '기록';
  }
}

export function formatPositionAuditHistoryLine(params: {
  action: string;
  createdAt: string;
  year: number | null;
  positionName: string | null;
  memberName: string | null;
}): string {
  const when = formatHistoryTimestamp(params.createdAt);
  const yearPart = params.year != null ? `${params.year}년` : '연도 미상';
  const positionPart = params.positionName?.trim() || '직책 미상';
  const memberPart = params.memberName?.trim() || '이름 미상';
  const verb = positionHistoryActionLabel(params.action);
  return `${when} · ${verb} · ${yearPart} · ${positionPart} · ${memberPart}`;
}

function formatHistoryTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${h}:${min}`;
}

export function masterPositionLabel(master: Pick<LocalPositionMaster, 'name' | 'category' | 'sortOrder'>): string {
  return master.name;
}

export function assignmentRowLabel(
  positionName: string,
  assigneeName: string | null,
  termNumber: number | null,
): string {
  const term = formatTermNumberSuffix(termNumber);
  if (!assigneeName) return `${positionName} · 공석`;
  return `${positionName}${term} · ${assigneeName}`;
}

export function needsEnsureDefaults(
  mastersForOrg: LocalPositionMaster[],
  slotsForOrg: number,
): boolean {
  return mastersForOrg.length === 0 || slotsForOrg === 0;
}

export function enrichHistoryEntry(
  entry: LocalPositionHistoryEntry,
  positionNameById: Map<string, string>,
  memberNameById: Map<string, string>,
): { positionName: string | null; memberName: string | null } {
  const positionName = entry.positionId ? positionNameById.get(entry.positionId) ?? null : null;
  const memberName = entry.memberProfileId ? memberNameById.get(entry.memberProfileId) ?? null : null;
  return { positionName, memberName };
}