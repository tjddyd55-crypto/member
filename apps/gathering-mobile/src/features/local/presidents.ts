import { api } from '../../api/client';

export type PresidentEntry = {
  termStart: number | null;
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
  if (termStart == null) return '';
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
  const term = formatTermLabel(entry).trim();
  return term ? `${term} ${entry.name}` : entry.name;
}

export function presidentAccessibilityLabel(entry: PresidentEntry): string {
  const term = formatTermLabel(entry).trim();
  const year = formatYearLabel(entry);
  return term ? `${term} ${entry.name} ${year}` : `${entry.name} ${year}`;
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
    if (a.yearStart !== b.yearStart) return a.yearStart - b.yearStart;
    const aYearEnd = a.yearEnd ?? a.yearStart;
    const bYearEnd = b.yearEnd ?? b.yearStart;
    if (aYearEnd !== bYearEnd) return aYearEnd - bYearEnd;
    if (a.termStart != null && b.termStart != null && a.termStart !== b.termStart) {
      return a.termStart - b.termStart;
    }
    return 0;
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

export async function loadPresidents(localId: string, kind: PresidentsKind): Promise<PresidentEntry[]> {
  const { items } = await api.localPresidents(localId, kind);
  return items;
}