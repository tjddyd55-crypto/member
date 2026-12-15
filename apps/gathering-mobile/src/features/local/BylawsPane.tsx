import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ApiError, api } from '../../api/client';
import { EmptyState, ErrorState, LoadingState } from '../../design/ui';
import { LOCAL_COLORS } from './local-tokens';
import { resolveLocalScreenView } from './state';
import {
  BYLAW_TABS,
  articleHeading,
  chapterHeading,
  flattenDescendants,
  formatEffectiveDate,
  loadCurrentBylaw,
  searchBylaw,
  type BylawCurrent,
  type BylawNode,
  type BylawOrganization,
  type BylawSearchItem,
} from './bylaws';

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : '정관을 불러오지 못했습니다.';
}

function NodeText({ node, nested = false }: { node: BylawNode; nested?: boolean }) {
  const text = [node.title, node.body].filter(Boolean).join(' ');
  const children = node.children ?? [];
  if (!text && children.length === 0) return null;
  return (
    <View style={nested ? styles.nested : undefined}>
      {text ? <Text style={styles.paragraph}>{text}</Text> : null}
      {children.map((child) => (
        <NodeText key={child.id} node={child} nested />
      ))}
    </View>
  );
}

function ArticleBlock({ article }: { article: BylawNode }) {
  return (
    <View style={styles.article}>
      <Text style={styles.articleTitle}>{articleHeading(article)}</Text>
      {article.body ? <Text style={styles.paragraph}>{article.body}</Text> : null}
      {flattenDescendants(article).map((child) => (
        <NodeText key={child.id} node={child} />
      ))}
    </View>
  );
}

function ChapterCard({ chapter }: { chapter: BylawNode }) {
  const articles = chapter.nodeKind === 'ARTICLE' ? [chapter] : chapter.children ?? [];
  return (
    <View style={styles.chapterCard}>
      <View style={styles.chapterBar} />
      <View style={styles.chapterBody}>
        {chapter.nodeKind !== 'ARTICLE' ? <Text style={styles.chapterTitle}>{chapterHeading(chapter)}</Text> : null}
        {chapter.body ? <Text style={styles.paragraph}>{chapter.body}</Text> : null}
        {articles.map((article) =>
          article.nodeKind === 'ARTICLE' ? (
            <ArticleBlock key={article.id} article={article} />
          ) : (
            <NodeText key={article.id} node={article} />
          ),
        )}
      </View>
    </View>
  );
}

function SearchHit({ item }: { item: BylawSearchItem }) {
  const location = [item.chapterLabel, item.articleNo ? '제' + item.articleNo + '조' : null].filter(Boolean).join(' · ');
  const text =
    item.nodeKind === 'ARTICLE'
      ? [item.title ? '(' + item.title + ')' : '', item.body ?? ''].filter(Boolean).join(' ')
      : [item.title, item.body].filter(Boolean).join(' ');
  return (
    <View style={styles.hit}>
      {location ? <Text style={styles.hitLocation}>{location}</Text> : null}
      {item.nodeKind !== 'ARTICLE' && item.articleTitle ? (
        <Text style={styles.hitArticle}>({item.articleTitle})</Text>
      ) : null}
      {text ? <Text style={styles.paragraph}>{text}</Text> : null}
      {item.pageNo ? <Text style={styles.hitPage}>원문 {item.pageNo}쪽</Text> : null}
    </View>
  );
}

export function BylawsPane() {
  const [organization, setOrganization] = useState<BylawOrganization>('ACTIVE');
  const [localId, setLocalId] = useState<string | null>(null);
  const [gateMessage, setGateMessage] = useState<string | null>(null);
  const [gateLoading, setGateLoading] = useState(true);

  const [current, setCurrent] = useState<BylawCurrent | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [hits, setHits] = useState<BylawSearchItem[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [notice, setNotice] = useState('');
  const currentSeq = useRef(0);
  const searchSeq = useRef(0);

  const loadLocal = useCallback(async () => {
    setGateLoading(true);
    try {
      const me = await api.localMe();
      const view = resolveLocalScreenView(me);
      const id = me.affiliation?.local?.id ?? null;
      if (view.phase !== 'D') {
        setGateMessage('승인된 로컬 회원만 정관을 볼 수 있습니다.');
        setLocalId(null);
      } else if (!id) {
        setGateMessage('소속 로컬을 확인할 수 없습니다.');
        setLocalId(null);
      } else {
        setGateMessage(null);
        setLocalId(id);
      }
    } catch (error) {
      setGateMessage(errorMessage(error));
      setLocalId(null);
    } finally {
      setGateLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLocal();
  }, [loadLocal]);

  const fetchCurrent = useCallback(async () => {
    if (!localId) return;
    const seq = ++currentSeq.current;
    setStatus('loading');
    setMessage('');
    try {
      const result = await loadCurrentBylaw(localId, organization);
      if (seq !== currentSeq.current) return;
      setCurrent(result);
      setStatus('ready');
    } catch (error) {
      if (seq !== currentSeq.current) return;
      setMessage(errorMessage(error));
      setStatus('error');
      setCurrent(null);
    }
  }, [localId, organization]);

  useEffect(() => {
    if (gateLoading || gateMessage || !localId) return;
    searchSeq.current += 1;
    setSearching(false);
    setHits(null);
    setSubmitted('');
    setQuery('');
    setShowHistory(false);
    setNotice('');
    void fetchCurrent();
  }, [fetchCurrent, gateLoading, gateMessage, localId]);

  const runSearch = useCallback(async () => {
    const q = query.trim();
    if (!localId) return;
    if (!q) {
      searchSeq.current += 1;
      setSearching(false);
      setHits(null);
      setSubmitted('');
      return;
    }
    const seq = ++searchSeq.current;
    setSearching(true);
    setNotice('');
    try {
      const result = await searchBylaw(localId, organization, q);
      if (seq !== searchSeq.current) return;
      setHits(result.items);
      setSubmitted(q);
    } catch (error) {
      if (seq !== searchSeq.current) return;
      setNotice(errorMessage(error));
    } finally {
      if (seq === searchSeq.current) setSearching(false);
    }
  }, [localId, organization, query]);

  const tabBar = (
    <View style={styles.tabRow}>
      {BYLAW_TABS.map((tab) => (
        <Pressable
          key={tab.id}
          accessibilityRole="button"
          accessibilityState={{ selected: organization === tab.id }}
          onPress={() => setOrganization(tab.id)}
          style={[styles.tab, organization === tab.id && styles.tabOn]}
        >
          <Text style={[styles.tabLabel, organization === tab.id && styles.tabLabelOn]}>{tab.label}</Text>
        </Pressable>
      ))}
    </View>
  );

  if (gateLoading) return <LoadingState />;
  if (gateMessage) {
    return (
      <View style={styles.gate}>
        <ErrorState message={gateMessage} onRetry={() => void loadLocal()} />
        <Pressable accessibilityRole="button" onPress={() => router.replace('/(app)/local')} style={styles.backLink}>
          <Text style={styles.backLinkLabel}>내 로컬으로</Text>
        </Pressable>
      </View>
    );
  }

  const hasDocument = Boolean(current?.document);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {tabBar}
      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="조항 검색"
          placeholder="조항 검색 (예: 제1조, 목적)"
          placeholderTextColor={LOCAL_COLORS.subtle}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => void runSearch()}
          returnKeyType="search"
          style={styles.searchInput}
        />
        <Pressable accessibilityRole="button" onPress={() => void runSearch()} style={styles.searchButton}>
          <Text style={styles.searchButtonLabel}>{searching ? '검색 중' : '검색'}</Text>
        </Pressable>
      </View>
      <Text style={styles.notice}>원본 기반 · 검수 후 게시</Text>
      {notice ? <Text style={styles.errorText}>{notice}</Text> : null}

      {status === 'loading' ? <LoadingState /> : null}
      {status === 'error' ? <ErrorState message={message} onRetry={() => void fetchCurrent()} /> : null}

      {status === 'ready' && !hasDocument ? (
        <EmptyState title="게시된 정관이 아직 없습니다." description="로컬 관리자가 검수 후 게시하면 이곳에 표시됩니다." />
      ) : null}

      {status === 'ready' && hasDocument && hits ? (
        <View>
          <View style={styles.resultHeader}>
            <Text style={styles.resultLabel}>
              ‘{submitted}’ 검색 결과 {hits.length}건
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                searchSeq.current += 1;
                setSearching(false);
                setHits(null);
                setSubmitted('');
                setQuery('');
              }}
            >
              <Text style={styles.linkLabel}>전체 보기</Text>
            </Pressable>
          </View>
          {hits.length === 0 ? <EmptyState title="검색 결과가 없습니다." /> : null}
          {hits.map((item) => (
            <SearchHit key={item.id} item={item} />
          ))}
        </View>
      ) : null}

      {status === 'ready' && hasDocument && !hits ? (
        <View>
          {current!.tree.length === 0 ? <EmptyState title="등록된 조항이 없습니다." /> : null}
          {current!.tree.map((chapter) => (
            <ChapterCard key={chapter.id} chapter={chapter} />
          ))}
        </View>
      ) : null}

      {status === 'ready' && hasDocument ? (
        <View style={styles.footer}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (!localId) return;
              void (async () => {
                if (!current?.document?.version.hasOriginalFile) {
                  setNotice('원본 PDF가 등록되지 않았습니다.');
                  return;
                }
                setNotice('');
                try {
                  const { url } = await api.localBylawOriginal(localId, organization);
                  await Linking.openURL(url);
                } catch (error) {
                  setNotice(errorMessage(error));
                }
              })();
            }}
          >
            <Text style={styles.linkLabel}>원본 PDF 보기</Text>
          </Pressable>
          <Text style={styles.footerDot}> · </Text>
          <Pressable accessibilityRole="button" onPress={() => setShowHistory((v) => !v)}>
            <Text style={styles.linkLabel}>개정 이력 확인</Text>
          </Pressable>
        </View>
      ) : null}

      {showHistory && current?.document ? (
        <View style={styles.history}>
          <Text style={styles.historyTitle}>현행 버전 {current.document.version.version}</Text>
          {current.effectiveDates.length === 0 ? <Text style={styles.paragraph}>등록된 시행일이 없습니다.</Text> : null}
          {current.effectiveDates.map((d) => (
            <Text key={d.id} style={styles.paragraph}>
              시행일 {formatEffectiveDate(d.effectiveOn)}
              {d.isTransitional ? ' (경과 규정)' : ''}
              {d.note ? ' · ' + d.note : ''}
            </Text>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LOCAL_COLORS.bg },
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  gate: { flex: 1, justifyContent: 'center', padding: 16 },
  backLink: { alignSelf: 'center', padding: 12 },
  backLinkLabel: { color: LOCAL_COLORS.navy, fontWeight: '600' },
  tabRow: { flexDirection: 'row', backgroundColor: LOCAL_COLORS.chipMutedBg, borderRadius: 10, padding: 4 },
  tab: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  tabOn: { backgroundColor: LOCAL_COLORS.paper },
  tabLabel: { color: LOCAL_COLORS.subtle, fontWeight: '600' },
  tabLabelOn: { color: LOCAL_COLORS.navy },
  searchRow: { flexDirection: 'row', gap: 8 },
  searchInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: LOCAL_COLORS.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: LOCAL_COLORS.paper,
    color: LOCAL_COLORS.ink,
  },
  searchButton: {
    minWidth: 64,
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: LOCAL_COLORS.navy,
  },
  searchButtonLabel: { color: LOCAL_COLORS.paper, fontWeight: '700' },
  notice: { color: LOCAL_COLORS.subtle, fontSize: 12 },
  errorText: { color: LOCAL_COLORS.errorChipInk, fontSize: 13 },
  chapterCard: {
    flexDirection: 'row',
    backgroundColor: LOCAL_COLORS.paper,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: LOCAL_COLORS.line,
  },
  chapterBar: { width: 5, backgroundColor: LOCAL_COLORS.navy },
  chapterBody: { flex: 1, padding: 14, gap: 8 },
  chapterTitle: { color: LOCAL_COLORS.navy, fontSize: 16, fontWeight: '700' },
  article: { gap: 4, paddingTop: 6 },
  articleTitle: { color: LOCAL_COLORS.ink, fontWeight: '700' },
  paragraph: { color: LOCAL_COLORS.ink, lineHeight: 20 },
  nested: { paddingLeft: 12, gap: 4 },
  resultHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  resultLabel: { color: LOCAL_COLORS.ink, fontWeight: '600' },
  hit: {
    backgroundColor: LOCAL_COLORS.paper,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: LOCAL_COLORS.line,
    gap: 4,
  },
  hitLocation: { color: LOCAL_COLORS.teal, fontSize: 12, fontWeight: '600' },
  hitArticle: { color: LOCAL_COLORS.subtle, fontSize: 12 },
  hitPage: { color: LOCAL_COLORS.subtle, fontSize: 11 },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 8 },
  footerDot: { color: LOCAL_COLORS.subtle },
  linkLabel: { color: LOCAL_COLORS.navy, fontWeight: '600' },
  history: { backgroundColor: LOCAL_COLORS.paper, borderRadius: 10, padding: 12, gap: 4 },
  historyTitle: { color: LOCAL_COLORS.ink, fontWeight: '700' },
});
