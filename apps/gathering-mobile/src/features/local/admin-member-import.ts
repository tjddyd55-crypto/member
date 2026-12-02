export const MEMBER_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const MEMBER_IMPORT_MAX_ROWS = 1000;
export const MEMBER_IMPORT_PREVIEW_TTL_SECONDS = 15 * 60;

/** 서버 `member-import-parse.ts` HEADER_ALIASES와 동일한 한국어 헤더 안내 */
export const MEMBER_IMPORT_KOREAN_HEADERS = [
  '이름(또는 성명)',
  '회원번호',
  '휴대폰 / 연락처 / 전화',
  '생년월일',
  '입회일(가입일)',
  '구분(YB·현역 / OB·특우)',
  '직책',
  '회사명',
  '직위',
  '업종',
] as const;

export type ImportPreviewRow = {
  index: number;
  values: Record<string, string | null>;
  errors: string[];
  duplicateInFile: string[];
  duplicateExisting: string[];
};

export type ImportRowAction = 'create' | 'skip';

export function importErrorLabel(code: string): string {
  const map: Record<string, string> = {
    NAME_REQUIRED: '이름 필수',
    PHONE_INVALID: '연락처 형식',
    BIRTH_DATE_INVALID: '생년월일 형식',
    JOIN_DATE_INVALID: '입회일 형식',
    MEMBER_CLASS_INVALID: '구분(YB/OB)',
  };
  return map[code] ?? code;
}

export function duplicateReasonLabel(reason: string): string {
  const map: Record<string, string> = {
    memberNumber: '회원번호',
    phone: '연락처',
    nameBirth: '이름+생일',
  };
  return map[reason] ?? reason;
}

export function maskPhoneForPreview(phone: string | null | undefined): string {
  if (!phone?.trim()) return '—';
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return `****${digits}`;
  const last4 = digits.slice(-4);
  return `****${last4}`;
}

export function rowHasBlockingIssue(row: ImportPreviewRow): boolean {
  return row.errors.length > 0;
}

export function rowHasDuplicate(row: ImportPreviewRow): boolean {
  return row.duplicateInFile.length > 0 || row.duplicateExisting.length > 0;
}

/** 오류·중복 행은 skip, 깨끗한 행만 create 기본값 */
export function defaultImportRowAction(row: ImportPreviewRow): ImportRowAction {
  if (rowHasBlockingIssue(row) || rowHasDuplicate(row)) return 'skip';
  return 'create';
}

export function buildDefaultImportActions(rows: ImportPreviewRow[]): Record<number, ImportRowAction> {
  const map: Record<number, ImportRowAction> = {};
  for (const row of rows) {
    map[row.index] = defaultImportRowAction(row);
  }
  return map;
}

export type ImportSummaryCounts = {
  total: number;
  withErrors: number;
  withDuplicates: number;
  plannedCreate: number;
};

export function computeImportSummary(
  rows: ImportPreviewRow[],
  actions: Record<number, ImportRowAction>,
): ImportSummaryCounts {
  let withErrors = 0;
  let withDuplicates = 0;
  let plannedCreate = 0;
  for (const row of rows) {
    if (row.errors.length > 0) withErrors += 1;
    if (rowHasDuplicate(row)) withDuplicates += 1;
    if (actions[row.index] === 'create' && !rowHasBlockingIssue(row)) plannedCreate += 1;
  }
  return {
    total: rows.length,
    withErrors,
    withDuplicates,
    plannedCreate,
  };
}

export function buildImportCommitRows(
  rows: ImportPreviewRow[],
  actions: Record<number, ImportRowAction>,
): Array<{ index: number; action: ImportRowAction }> {
  return rows.map((row) => ({
    index: row.index,
    action: actions[row.index] ?? defaultImportRowAction(row),
  }));
}

export function assertImportFileSize(byteLength: number): string | null {
  if (byteLength <= 0) return '파일이 비어 있습니다.';
  if (byteLength > MEMBER_IMPORT_MAX_BYTES) {
    return '파일 크기는 2MB를 초과할 수 없습니다.';
  }
  return null;
}

export function resolveImportFormat(
  mimeType: string | undefined,
  name: string | undefined,
): 'csv' | 'xlsx' | null {
  const lower = (mimeType ?? '').toLowerCase();
  const file = (name ?? '').toLowerCase();
  if (
    lower.includes('csv') ||
    lower === 'text/comma-separated-values' ||
    lower === 'text/plain' ||
    file.endsWith('.csv')
  ) {
    return 'csv';
  }
  if (
    lower.includes('spreadsheet') ||
    lower.includes('excel') ||
    lower === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    file.endsWith('.xlsx')
  ) {
    return 'xlsx';
  }
  return null;
}

export function importPreviewRemainingSeconds(issuedAtMs: number, expiresInSeconds: number, nowMs = Date.now()): number {
  const expiresAt = issuedAtMs + expiresInSeconds * 1000;
  return Math.max(0, Math.floor((expiresAt - nowMs) / 1000));
}

export function isImportPreviewExpired(issuedAtMs: number, expiresInSeconds: number, nowMs = Date.now()): boolean {
  return importPreviewRemainingSeconds(issuedAtMs, expiresInSeconds, nowMs) <= 0;
}

export function formatImportTtlLabel(remainingSeconds: number): string {
  if (remainingSeconds <= 0) return '미리보기 만료됨';
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  return `미리보기 유효 ${minutes}분 ${String(seconds).padStart(2, '0')}초`;
}