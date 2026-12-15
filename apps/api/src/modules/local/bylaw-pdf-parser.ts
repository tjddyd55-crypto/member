import type { DocumentArticleNodeKind } from '@prisma/client';

export type ParsedEffectiveDate = {
  effectiveOn: Date;
  isTransitional: false;
};

export type ParsedArticleDraft = {
  parentKey: string | null;
  nodeKind: DocumentArticleNodeKind;
  sortOrder: number;
  chapter: string | null;
  articleNo: string | null;
  title: string | null;
  body: string | null;
  pageNo: number;
  key: string;
};

const CHAPTER_RE = /^제(\d+)장\s*(.*)$/;
const ARTICLE_RE = /^제(\d+)조(?:\s*\(([^)]+)\))?(?:\s+(.*))?$/;
const SUPPLEMENT_RE = /^부칙\s*(.*)$/;
const PARA_CIRCLE_RE = /^([①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳])\s*(.*)$/;
const PARA_PAREN_RE = /^\((\d+)\)\s*(.*)$/;
const ITEM_DOT_RE = /^(\d+)\.\s+(.*)$/;
const ITEM_HANGUL_RE = /^([가-힣])\.\s+(.*)$/;
const EFFECTIVE_RE = /(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일부터\s*시행/;

function effectiveOnFromMatch(year: string, month: string, day: string): Date {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  return new Date(Date.UTC(y, m - 1, d));
}

type MutableNode = {
  key: string;
  parentKey: string | null;
  nodeKind: DocumentArticleNodeKind;
  sortOrder: number;
  chapter: string | null;
  articleNo: string | null;
  title: string | null;
  bodyParts: string[];
  pageNo: number;
};

export function parseBylawPages(
  pages: { pageNo: number; text: string }[],
): { articles: ParsedArticleDraft[]; effectiveDates: ParsedEffectiveDate[] } {
  const nodes: MutableNode[] = [];
  const effectiveDates: ParsedEffectiveDate[] = [];
  const counters = {
    root: 0,
    chapter: 0,
    article: 0,
    paragraph: 0,
    item: 0,
    supplement: 0,
  };

  let currentChapterKey: string | null = null;
  let currentArticleKey: string | null = null;
  let currentParagraphKey: string | null = null;
  let currentSupplementKey: string | null = null;

  const pushNode = (node: MutableNode) => {
    nodes.push(node);
    return node.key;
  };

  for (const { pageNo, text } of pages) {
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    for (const line of lines) {
      const effective = line.match(EFFECTIVE_RE);
      if (effective) {
        effectiveDates.push({
          effectiveOn: effectiveOnFromMatch(effective[1]!, effective[2]!, effective[3]!),
          isTransitional: false,
        });
        continue;
      }

      const supplement = line.match(SUPPLEMENT_RE);
      if (supplement) {
        counters.supplement += 1;
        const key = `supplement:${counters.supplement}`;
        const body = supplement[1]?.trim() ?? '';
        pushNode({
          key,
          parentKey: null,
          nodeKind: 'SUPPLEMENT',
          sortOrder: counters.root++,
          chapter: null,
          articleNo: null,
          title: '부칙',
          bodyParts: body ? [body] : [],
          pageNo,
        });
        currentSupplementKey = key;
        currentChapterKey = null;
        currentArticleKey = null;
        currentParagraphKey = null;
        continue;
      }

      const chapter = line.match(CHAPTER_RE);
      if (chapter) {
        counters.chapter += 1;
        const key = `chapter:${chapter[1]}`;
        const titleRest = chapter[2]?.trim() ?? '';
        pushNode({
          key,
          parentKey: null,
          nodeKind: 'CHAPTER',
          sortOrder: counters.root++,
          chapter: chapter[1]!,
          articleNo: null,
          title: titleRest || `제${chapter[1]}장`,
          bodyParts: [],
          pageNo,
        });
        currentChapterKey = key;
        currentArticleKey = null;
        currentParagraphKey = null;
        currentSupplementKey = null;
        continue;
      }

      const article = line.match(ARTICLE_RE);
      if (article) {
        counters.article += 1;
        const parentKey = currentSupplementKey ?? currentChapterKey;
        const key = `article:${article[1]}:${counters.article}`;
        const inlineBody = article[3]?.trim() ?? '';
        pushNode({
          key,
          parentKey,
          nodeKind: 'ARTICLE',
          sortOrder: counters.article,
          chapter: null,
          articleNo: article[1]!,
          title: article[2]?.trim() ?? null,
          bodyParts: inlineBody ? [inlineBody] : [],
          pageNo,
        });
        currentArticleKey = key;
        currentParagraphKey = null;
        continue;
      }

      const paraCircle = line.match(PARA_CIRCLE_RE);
      if (paraCircle) {
        counters.paragraph += 1;
        const parentKey = currentArticleKey ?? currentSupplementKey ?? currentChapterKey;
        const key = `paragraph:circle:${counters.paragraph}`;
        pushNode({
          key,
          parentKey,
          nodeKind: 'PARAGRAPH',
          sortOrder: counters.paragraph,
          chapter: null,
          articleNo: null,
          title: null,
          bodyParts: [paraCircle[2]?.trim() ?? ''],
          pageNo,
        });
        currentParagraphKey = key;
        continue;
      }

      const paraParen = line.match(PARA_PAREN_RE);
      if (paraParen) {
        counters.paragraph += 1;
        const parentKey = currentArticleKey ?? currentSupplementKey ?? currentChapterKey;
        const key = `paragraph:paren:${paraParen[1]}:${counters.paragraph}`;
        pushNode({
          key,
          parentKey,
          nodeKind: 'PARAGRAPH',
          sortOrder: counters.paragraph,
          chapter: null,
          articleNo: null,
          title: null,
          bodyParts: [paraParen[2]?.trim() ?? ''],
          pageNo,
        });
        currentParagraphKey = key;
        continue;
      }

      const itemDot = line.match(ITEM_DOT_RE);
      if (itemDot) {
        counters.item += 1;
        const parentKey = currentParagraphKey ?? currentArticleKey ?? currentSupplementKey ?? currentChapterKey;
        const key = `item:dot:${itemDot[1]}:${counters.item}`;
        pushNode({
          key,
          parentKey,
          nodeKind: 'ITEM',
          sortOrder: counters.item,
          chapter: null,
          articleNo: null,
          title: null,
          bodyParts: [itemDot[2]?.trim() ?? ''],
          pageNo,
        });
        continue;
      }

      const itemHangul = line.match(ITEM_HANGUL_RE);
      if (itemHangul) {
        counters.item += 1;
        const parentKey = currentParagraphKey ?? currentArticleKey ?? currentSupplementKey ?? currentChapterKey;
        const key = `item:hangul:${itemHangul[1]}:${counters.item}`;
        pushNode({
          key,
          parentKey,
          nodeKind: 'ITEM',
          sortOrder: counters.item,
          chapter: null,
          articleNo: null,
          title: null,
          bodyParts: [itemHangul[2]?.trim() ?? ''],
          pageNo,
        });
        continue;
      }

      const appendTarget =
        nodes.length > 0 ? nodes[nodes.length - 1]! : null;
      if (appendTarget) {
        appendTarget.bodyParts.push(line);
      }
    }
  }

  const articles: ParsedArticleDraft[] = nodes.map((node) => ({
    parentKey: node.parentKey,
    nodeKind: node.nodeKind,
    sortOrder: node.sortOrder,
    chapter: node.chapter,
    articleNo: node.articleNo,
    title: node.title,
    body: node.bodyParts.length ? node.bodyParts.join('\n') : null,
    pageNo: node.pageNo,
    key: node.key,
  }));

  return { articles, effectiveDates };
}