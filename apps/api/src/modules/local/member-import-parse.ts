import { unzipSync } from 'fflate';
import { normalizeKoreanMobile } from '@member/gathering-domain';
import { AppError } from '../../lib/errors.js';

export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 1000;

const HEADER_ALIASES: Record<string, string> = {
  '이름': 'name',
  '성명': 'name',
  name: 'name',
  '회원번호': 'memberNumber',
  membernumber: 'memberNumber',
  '휴대폰': 'phone',
  '연락처': 'phone',
  '전화': 'phone',
  phone: 'phone',
  '생년월일': 'birthDate',
  birthdate: 'birthDate',
  '입회일': 'joinedAt',
  '가입일': 'joinedAt',
  joinedat: 'joinedAt',
  '구분': 'memberClass',
  memberclass: 'memberClass',
  '직책': 'position',
  position: 'position',
  '회사명': 'companyName',
  companyname: 'companyName',
  '직위': 'companyPosition',
  '업종': 'industry',
  industry: 'industry',
};

type RawRow = string[];

export type ParsedImportRow = {
  index: number;
  raw: Record<string, string>;
  values: {
    name: string | null;
    memberNumber: string | null;
    phone: string | null;
    birthDate: string | null;
    joinedAt: string | null;
    memberClass: string | null;
    position: string | null;
    companyName: string | null;
    companyPosition: string | null;
    industry: string | null;
  };
  errors: string[];
};

function decodeImportBytes(fileBase64: string): Uint8Array {
  let buf: Buffer;
  try {
    buf = Buffer.from(fileBase64, 'base64');
  } catch {
    throw new AppError(400, 'IMPORT_FILE_INVALID', '파일 형식이 올바르지 않습니다.');
  }
  if (buf.length === 0 || buf.length > IMPORT_MAX_BYTES) {
    throw new AppError(400, 'IMPORT_FILE_TOO_LARGE', '파일 크기는 2MB를 초과할 수 없습니다.');
  }
  return new Uint8Array(buf);
}

function decodeUtf8Text(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new AppError(400, 'IMPORT_NOT_UTF8', 'CSV는 UTF-8 인코딩만 지원합니다.');
  }
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function parseCsv(text: string): RawRow[] {
  const rows: RawRow[] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ',') {
      row.push(field);
      field = '';
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      field = '';
      continue;
    }
    field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  if (inQuotes) {
    throw new AppError(400, 'IMPORT_CSV_INVALID', 'CSV 형식이 올바르지 않습니다.');
  }
  return rows;
}

function mapHeader(label: string): string | null {
  const key = label.trim().replace(/\s+/g, '').toLowerCase();
  const direct = HEADER_ALIASES[label.trim()] ?? HEADER_ALIASES[key];
  return direct ?? null;
}

function normalizeDateInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/);
  if (!m) return null;
  const y = m[1]!;
  const mo = m[2]!.padStart(2, '0');
  const d = m[3]!.padStart(2, '0');
  const iso = `${y}-${mo}-${d}`;
  const dt = new Date(`${iso}T12:00:00.000Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

function normalizeMemberClass(raw: string): string | null {
  const v = raw.trim().toUpperCase();
  if (!v) return null;
  if (v === 'YB' || v === '현역') return 'YB';
  if (v === 'OB' || v === '특우') return 'OB';
  return null;
}

function xmlTextContent(xml: string): string {
  const parts: string[] = [];
  const re = /<t[^>]*>([^<]*)<\/t>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    parts.push(match[1] ?? '');
  }
  if (parts.length > 0) return parts.join('');
  return xml.replace(/<[^>]+>/g, '');
}

function parseSharedStrings(xml: string): string[] {
  const list: string[] = [];
  const re = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    list.push(xmlTextContent(match[1] ?? '').trim());
  }
  return list;
}

function colLettersToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) {
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return n - 1;
}

function parseSheetXml(xml: string, shared: string[]): RawRow[] {
  const rowMap = new Map<number, Map<number, string>>();
  const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
  let match: RegExpExecArray | null;
  while ((match = cellRe.exec(xml)) !== null) {
    const attrs = match[1] ?? '';
    const inner = match[2] ?? '';
    const refMatch = /\br="([^"]+)"/.exec(attrs);
    if (!refMatch) continue;
    const ref = refMatch[1]!;
    const col = colLettersToIndex(ref);
    const rowNum = Number(ref.replace(/[A-Z]+/i, ''));
    if (!rowNum) continue;
    const typeMatch = /\bt="([^"]+)"/.exec(attrs);
    const t = typeMatch?.[1] ?? '';
    let value = '';
    if (t === 's') {
      const v = /<v>([^<]*)<\/v>/.exec(inner)?.[1];
      const idx = v ? Number(v) : NaN;
      value = Number.isFinite(idx) ? (shared[idx] ?? '') : '';
    } else if (t === 'inlineStr') {
      value = xmlTextContent(inner);
    } else {
      value = /<v>([^<]*)<\/v>/.exec(inner)?.[1] ?? '';
    }
    let rowCells = rowMap.get(rowNum);
    if (!rowCells) {
      rowCells = new Map();
      rowMap.set(rowNum, rowCells);
    }
    rowCells.set(col, value);
  }
  const rowNums = [...rowMap.keys()].sort((a, b) => a - b);
  return rowNums.map((rowNum) => {
    const cells = rowMap.get(rowNum)!;
    const maxCol = Math.max(...cells.keys(), 0);
    const out: string[] = [];
    for (let c = 0; c <= maxCol; c += 1) {
      out.push(cells.get(c) ?? '');
    }
    return out;
  });
}

function pickSheetXml(files: Record<string, Uint8Array>): string {
  const sheet = files['xl/worksheets/sheet1.xml'];
  if (!sheet) throw new AppError(400, 'IMPORT_XLSX_INVALID', '엑셀 파일의 첫 시트를 읽을 수 없습니다.');
  return new TextDecoder().decode(sheet);
}

export function parseImportTable(format: 'csv' | 'xlsx', fileBase64: string): RawRow[] {
  const bytes = decodeImportBytes(fileBase64);
  if (format === 'csv') {
    const text = stripBom(decodeUtf8Text(bytes));
    return parseCsv(text);
  }
  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(bytes);
  } catch {
    throw new AppError(400, 'IMPORT_XLSX_INVALID', '엑셀 파일 형식이 올바르지 않습니다.');
  }
  const sharedXml = unzipped['xl/sharedStrings.xml'];
  const shared = sharedXml ? parseSharedStrings(new TextDecoder().decode(sharedXml)) : [];
  return parseSheetXml(pickSheetXml(unzipped), shared);
}

export function rowsToImportRecords(table: RawRow[]): ParsedImportRow[] {
  if (table.length === 0) {
    throw new AppError(400, 'IMPORT_EMPTY', '가져올 행이 없습니다.');
  }
  const headerRow = table[0]!.map((h) => h.trim());
  const columnKeys = headerRow.map((h) => mapHeader(h));
  if (!columnKeys.some((k) => k === 'name')) {
    throw new AppError(400, 'IMPORT_HEADER_REQUIRED', '헤더에 이름(또는 성명) 열이 필요합니다.');
  }
  const body = table.slice(1);
  if (body.length > IMPORT_MAX_ROWS) {
    throw new AppError(400, 'IMPORT_TOO_MANY_ROWS', '한 번에 가져올 수 있는 행은 1000개까지입니다.');
  }
  return body.map((cells, idx) => {
    const raw: Record<string, string> = {};
    for (let c = 0; c < columnKeys.length; c += 1) {
      const key = columnKeys[c];
      if (!key) continue;
      raw[key] = (cells[c] ?? '').trim();
    }
    const errors: string[] = [];
    const name = (raw.name ?? '').trim();
    if (!name) errors.push('NAME_REQUIRED');
    let phone: string | null = null;
    if (raw.phone) {
      phone = normalizeKoreanMobile(raw.phone);
      if (!phone) errors.push('PHONE_INVALID');
    }
    const birthDate = raw.birthDate ? normalizeDateInput(raw.birthDate) : null;
    if (raw.birthDate && !birthDate) errors.push('BIRTH_DATE_INVALID');
    const joinedAt = raw.joinedAt ? normalizeDateInput(raw.joinedAt) : null;
    if (raw.joinedAt && !joinedAt) errors.push('JOIN_DATE_INVALID');
    const memberClass = raw.memberClass ? normalizeMemberClass(raw.memberClass) : null;
    if (raw.memberClass && !memberClass) errors.push('MEMBER_CLASS_INVALID');
    return {
      index: idx,
      raw,
      values: {
        name: name || null,
        memberNumber: raw.memberNumber?.trim() || null,
        phone,
        birthDate,
        joinedAt,
        memberClass,
        position: raw.position?.trim() || null,
        companyName: raw.companyName?.trim() || null,
        companyPosition: raw.companyPosition?.trim() || null,
        industry: raw.industry?.trim() || null,
      },
      errors,
    };
  });
}