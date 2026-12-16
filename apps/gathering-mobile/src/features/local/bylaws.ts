import { api } from '../../api/client';

export type BylawOrganization = 'ACTIVE' | 'OB';

export type BylawNodeKind = 'CHAPTER' | 'ARTICLE' | 'PARAGRAPH' | 'ITEM' | 'SUPPLEMENT';

export type BylawNode = {
  id: string;
  parentId: string | null;
  nodeKind: BylawNodeKind;
  sortOrder: number;
  chapter: string | null;
  articleNo: string | null;
  title: string | null;
  body: string | null;
  pageNo: number | null;
  children: BylawNode[];
};

export type BylawDocumentSummary = {
  id: string;
  title: string;
  organization: BylawOrganization;
  version: { id: string; version: string; hasOriginalFile: boolean };
};

export type BylawEffectiveDate = {
  id: string;
  effectiveOn: string;
  isTransitional: boolean;
  note: string | null;
};

export type BylawCurrent = {
  document: BylawDocumentSummary | null;
  tree: BylawNode[];
  effectiveDates: BylawEffectiveDate[];
};

export type BylawSearchItem = {
  id: string;
  nodeKind: BylawNodeKind;
  articleNo: string | null;
  title: string | null;
  body: string | null;
  pageNo: number | null;
  articleId: string | null;
  articleTitle: string | null;
  chapterLabel: string | null;
};

export type BylawSearchResult = {
  document: BylawDocumentSummary | null;
  q: string;
  items: BylawSearchItem[];
};

export const BYLAW_TABS: { id: BylawOrganization; label: string }[] = [
  { id: 'ACTIVE', label: '현역 정관' },
  { id: 'OB', label: '특우회 정관' },
];

export const BYLAW_ROUTE = '/(app)/local/bylaws' as const;

export function loadCurrentBylaw(localId: string, organization: BylawOrganization): Promise<BylawCurrent> {
  return api.localBylawCurrent(localId, organization);
}

export function searchBylaw(localId: string, organization: BylawOrganization, q: string): Promise<BylawSearchResult> {
  return api.localBylawSearch(localId, organization, q);
}

export function chapterHeading(node: Pick<BylawNode, 'nodeKind' | 'chapter' | 'title'>): string {
  if (node.nodeKind === 'SUPPLEMENT') return node.title?.trim() || '부칙';
  const no = node.chapter?.trim() ? '제' + node.chapter.trim() + '장' : '';
  return [no, node.title?.trim() ?? ''].filter(Boolean).join(' ') || '장';
}

export function articleHeading(node: Pick<BylawNode, 'articleNo' | 'title'>): string {
  const no = node.articleNo?.trim() ? '제' + node.articleNo.trim() + '조' : '';
  const title = node.title?.trim() ? '(' + node.title.trim() + ')' : '';
  return (no + title) || '조';
}

export function formatEffectiveDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value;
  return m[1] + '.' + m[2] + '.' + m[3];
}

/** 조 아래 항·호를 표시 순서대로 펼친다 */
export function flattenDescendants(node: BylawNode): BylawNode[] {
  const out: BylawNode[] = [];
  const walk = (list: BylawNode[]) => {
    for (const child of list) {
      out.push(child);
      if (child.children?.length) walk(child.children);
    }
  };
  walk(node.children ?? []);
  return out;
}
