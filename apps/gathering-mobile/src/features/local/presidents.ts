export type PresidentEntry = {
  termStart: number;
  termEnd?: number;
  name: string;
  yearStart: number;
  yearEnd?: number;
  memberProfileId?: string;
  officers?: { roleLabel: string; names: string[] }[];
};

export type PresidentsKind = 'active' | 'ob';

export function presidentsScreenTitle(kind: PresidentsKind): string {
  return kind === 'active' ? '현역 역대회장' : '특우회 역대회장';
}

export function formatTermLabel(entry: Pick<PresidentEntry, 'termStart' | 'termEnd'>): string {
  const { termStart, termEnd } = entry;
  if (termEnd != null && termEnd > termStart) {
    return `${termStart}·${termEnd}대`;
  }
  return `${termStart}대`;
}

export function formatYearLabel(entry: Pick<PresidentEntry, 'yearStart' | 'yearEnd'>): string {
  const { yearStart, yearEnd } = entry;
  if (yearEnd == null || yearEnd === yearStart) {
    return String(yearStart);
  }
  const startCentury = Math.floor(yearStart / 100);
  const endCentury = Math.floor(yearEnd / 100);
  if (startCentury === endCentury) {
    const endSuffix = String(yearEnd % 100).padStart(2, '0');
    return `${yearStart}~${endSuffix}`;
  }
  return `${yearStart}~${yearEnd}`;
}

export function gridCaption(entry: PresidentEntry): string {
  return `${formatTermLabel(entry)} ${entry.name}`;
}

export function presidentAccessibilityLabel(entry: PresidentEntry): string {
  return `${formatTermLabel(entry)} ${entry.name} ${formatYearLabel(entry)}`;
}

export function chunkRows<T>(entries: T[], columns: number): T[][] {
  if (columns < 1) return [];
  const rows: T[][] = [];
  for (let i = 0; i < entries.length; i += columns) {
    rows.push(entries.slice(i, i + columns));
  }
  return rows;
}

export function sortByTerm(entries: PresidentEntry[]): PresidentEntry[] {
  return [...entries].sort((a, b) => {
    const byStart = a.termStart - b.termStart;
    if (byStart !== 0) return byStart;
    const aEnd = a.termEnd ?? a.termStart;
    const bEnd = b.termEnd ?? b.termStart;
    return aEnd - bEnd;
  });
}

export function officersLines(entry: PresidentEntry): string[] {
  if (!entry.officers?.length) return [];
  const lines: string[] = [];
  for (const block of entry.officers) {
    const role = block.roleLabel?.trim();
    const names = (block.names ?? []).map((name) => name?.trim()).filter((name): name is string => Boolean(name));
    if (!role || names.length === 0) continue;
    lines.push(`${role} : ${names.join(', ')}`);
  }
  return lines;
}

/** 특우 4열 그리드 — 가로 여백·간격을 빼고 균등 분할(360/390/430 폭 대응). */
export function obGridCellWidth(screenWidth: number, horizontalGutter: number, columnGap: number): number {
  const columns = 4;
  const inner = screenWidth - horizontalGutter * 2 - columnGap * (columns - 1);
  return Math.max(0, inner / columns);
}

/**
 * 역대회장 목록 로더.
 * P4-05에서 로컬 presidents API와 연결한다. 현재는 데이터 모델·엔드포인트가 없으므로 빈 배열만 반환한다.
 */
export async function loadPresidents(_localId: string, _kind: PresidentsKind): Promise<PresidentEntry[]> {
  return [];
}