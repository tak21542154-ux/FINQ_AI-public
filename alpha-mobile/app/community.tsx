// 커뮤니티 — 익명 + AI 애널리스트 (2026-07, 토스식 심플 피드)
// 2026-07-12: WS 실시간 갱신 추가 (new_post/new_comment/like → 조용히 재조회). 폴백=기존 focus/pull-to-refresh.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useFocusEffect } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import api, { type CommunityPost, type AiCommentary } from '../src/api/client';
import { useCommunityRealtime } from '../src/hooks/useCommunityRealtime';
import { communityLoadState, settle } from '../src/lib/communityLoadState';
import { getMyCommunityPostIds } from '../src/lib/myCommunityPosts';
import { showsMyPostBadge } from '../src/lib/myPostBadge';
import { mergeCommunityPosts, communityMoreView } from '../src/lib/communityPageState';
import { COMMUNITY_CATEGORY_ALL, COMMUNITY_CATEGORY_FILTERS } from '../src/lib/communityCategories';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { COMMUNITY_LINE_HEIGHTS } from '../src/lib/communityLineHeights';

function timeAgo(iso: string | null): string {
  if (!iso) return '';
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return '방금';
  if (d < 3600) return `${Math.floor(d / 60)}분 전`;
  if (d < 86400) return `${Math.floor(d / 3600)}시간 전`;
  return `${Math.floor(d / 86400)}일 전`;
}

export default function CommunityScreen() {
  // 큰글씨 고객의 여러 줄 자리 여섯 — RN 은 `lineHeight` 를 배율로 안 곱한다
  // (`src/lib/communityLineHeights.ts` 머리주석). 줄 높이는 StyleSheet 에 안 적고
  // 그리는 자리에서 `scaledLineHeight(COMMUNITY_LINE_HEIGHTS.…, fontScale)` 로 준다.
  const { fontScale } = useWindowDimensions();
  const [cat, setCat] = useState<string>(COMMUNITY_CATEGORY_ALL);
  // ★`null` 과 `[]` 는 다른 뜻이다★ null = 아직/못 물어봤다 · [] = 물어봤고 글이 없다.
  const [posts, setPosts] = useState<CommunityPost[] | null>(null);
  const [ai, setAi] = useState<AiCommentary | null>(null);
  const [loadError, setLoadError] = useState<{ title: string; desc: string } | null>(null);
  const [showEmpty, setShowEmpty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // 이 기기에서 쓴 글 번호 — 익명 목록에서 내 글을 고르는 유일한 단서다(조각 ㉜˟).
  // ★null = 아직 못 읽었다★ AsyncStorage 는 비동기라 첫 프레임에는 모른다.
  const [myIds, setMyIds] = useState<number[] | null>(null);
  // === 페이지 넘김 (조각 ㉞) — 예전에는 1페이지 20개가 전부였다 ===
  // 서버가 주는 전체 글 수. 20개를 그려 놓고 그게 전부인 척하지 않는다(§178).
  const [total, setTotal] = useState<number | null>(null);
  // 마지막으로 받은 페이지 번호와 그 페이지의 글 수(끝인지 가르는 데 쓴다).
  const pageRef = useRef(1);
  const [lastPageCount, setLastPageCount] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // ★[더 보기] 실패는 읽던 목록을 지우지 않는다★ 사유만 목록 아래에 붙인다.
  const [moreError, setMoreError] = useState<unknown>(null);

  /**
   * 1페이지를 읽는다.
   * `merge` 는 **조용한 갱신**(WS 이벤트·화면 재진입)용이다 — 그때 1페이지로 덮으면
   * [더 보기] 로 읽어 둔 2·3페이지가 이벤트 한 번에 사라진다(조각 ㉞).
   */
  const load = useCallback(async (category: string, opts?: { merge?: boolean }) => {
    // 두 라우트를 따로 판정한다 — 한쪽이 막혀도 받은 쪽은 버리지 않는다 (§178).
    // 어댑터는 `{ data: <본문> }` 봉투를 준다 — 형제 화면(`ai-research.tsx:44`)처럼
    // 봉투를 먼저 벗기고 `settle` 한다.
    const [p, c] = await Promise.all([
      settle(api.listCommunityPosts({ category, page: 1 }).then((r) => r.data)),
      settle(api.getAiCommentary().then((r) => r.data)),
    ]);
    const s = communityLoadState<CommunityPost, AiCommentary>({ posts: p, ai: c });
    const merge = opts?.merge === true;
    setPosts((prev) => {
      if (s.posts === null) return merge ? prev : null; // 조용한 갱신 실패는 읽던 것을 안 지운다
      return merge && prev ? mergeCommunityPosts(prev, s.posts) : s.posts;
    });
    if (s.posts !== null) {
      setTotal(s.total);
      if (!merge) {
        // 처음부터 다시 읽었다 — 페이지 자리도 1로 돌아간다.
        pageRef.current = 1;
        setLastPageCount(s.posts.length);
        setMoreError(null);
      }
    }
    setAi(s.ai);
    setShowEmpty(s.showEmptyView);
    setLoadError(s.errorTitle ? { title: s.errorTitle, desc: s.errorDesc ?? '' } : null);
    setLoading(false);
    setRefreshing(false);
  }, []);

  // 어느 카테고리를 이미 읽어 뒀는지. 카테고리가 바뀐 것과 그냥 화면에 다시 들어온 것은
  // 다르다 — 앞은 처음부터 읽어야 하고, 뒤는 읽어 둔 페이지를 지키며 합쳐야 한다(조각 ㉞).
  const loadedCatRef = useRef<string | null>(null);
  useFocusEffect(useCallback(() => {
    const fresh = loadedCatRef.current !== cat;
    loadedCatRef.current = cat;
    if (fresh) setLoading(true);
    load(cat, { merge: !fresh });
    // 글쓰기·삭제 화면에서 돌아올 때마다 다시 읽는다 — 방금 쓴 글에도 바로 표식이 붙는다.
    let alive = true;
    getMyCommunityPostIds().then((ids) => { if (alive) setMyIds(ids); });
    return () => { alive = false; };
  }, [cat, load]));

  // 당겨서 새로고침은 고객이 대놓고 '처음부터' 를 시킨 것이라 페이지를 1로 되돌린다.
  const onRefresh = () => { setRefreshing(true); load(cat); };

  // WS 실시간: 커뮤니티 이벤트 수신 시 스피너 없이 조용히 재조회 (~500ms 디바운스)
  const catRef = useRef(cat);
  catRef.current = cat;
  const wsDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  useCommunityRealtime({
    onEvent: () => {
      if (wsDebounce.current) clearTimeout(wsDebounce.current);
      wsDebounce.current = setTimeout(() => {
        wsDebounce.current = null;
        // ★덮지 않고 합친다★ 남이 글 하나 쓴 것 때문에 읽어 둔 뒷 페이지를 잃지 않는다.
        load(catRef.current, { merge: true });
      }, 500);
    },
  });
  useEffect(() => () => { if (wsDebounce.current) clearTimeout(wsDebounce.current); }, []);

  /**
   * 다음 페이지를 한 번 더 물어본다(조각 ㉞).
   * ★자동이 아니다★ 고객이 [더 보기] 를 누를 때만 돈다 — 저사양 기기·모바일 데이터
   * 때문에 이 화면이 자동 요청을 늘리지 않아 온 것과 같은 이유다.
   */
  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    const next = pageRef.current + 1;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const r = await api.listCommunityPosts({ category: catRef.current, page: next });
      const got = r.data?.posts ?? [];
      const t = r.data?.total;
      setPosts((prev) => mergeCommunityPosts(prev ?? [], got));
      setTotal(typeof t === 'number' && Number.isFinite(t) ? t : null);
      setLastPageCount(got.length);
      pageRef.current = next;
    } catch (e) {
      // ★읽던 목록은 그대로 둔다★ 실패는 목록 아래 한 줄로만 알린다.
      setMoreError(e);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore]);

  const more = communityMoreView({
    shown: posts?.length ?? 0,
    total,
    lastPageCount,
    loadingMore,
    error: moreError,
  });

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: '커뮤니티', headerBackTitle: '뒤로' }} />

      {/* 카테고리 칩 */}
      <View style={styles.chipRow}>
        {COMMUNITY_CATEGORY_FILTERS.map((c) => (
          <TouchableOpacity key={c} onPress={() => setCat(c)}
            style={[styles.chip, cat === c && styles.chipActive]}>
            <Text style={[styles.chipText, cat === c && styles.chipTextActive]}>{c}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={posts ?? []}
          keyExtractor={(p) => String(p.id)}
          contentContainerStyle={{ padding: Spacing.md, paddingBottom: 100 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
          ListHeaderComponent={
            <>
              {ai?.available && ai.text ? (
                <View style={styles.aiCard}>
                  <View style={styles.aiHead}>
                    <Text style={styles.aiBadge}>🤖 AI 시황</Text>
                    {ai.provider ? <Text style={styles.aiProvider}>{ai.provider}</Text> : null}
                  </View>
                  <Text style={[styles.aiText, { lineHeight: scaledLineHeight(COMMUNITY_LINE_HEIGHTS.aiText, fontScale) }]}>{ai.text}</Text>
                </View>
              ) : null}
              {/* §178 — 못 불러온 것을 '글이 없다' 로 말하지 않는다. 사유와 할 일을 적는다. */}
              {loadError ? (
                <View style={styles.errCard}>
                  <View style={styles.errHead}>
                    <Ionicons name="alert-circle-outline" size={16} color={Colors.loss} />
                    <Text style={styles.errTitle}>{loadError.title}</Text>
                  </View>
                  <Text style={[styles.errDesc, { lineHeight: scaledLineHeight(COMMUNITY_LINE_HEIGHTS.errDesc, fontScale) }]}>{loadError.desc}</Text>
                  <TouchableOpacity style={styles.errBtn} activeOpacity={0.8}
                    onPress={() => { setLoading(true); load(cat); }}>
                    <Text style={styles.errBtnText}>다시 시도</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </>
          }
          ListEmptyComponent={
            showEmpty ? (
              <View style={styles.empty}>
                <Ionicons name="chatbubbles-outline" size={44} color={Colors.textMuted} />
                <Text style={[styles.emptyText, { lineHeight: scaledLineHeight(COMMUNITY_LINE_HEIGHTS.emptyText, fontScale) }]}>첫 글을 남겨보세요.{'\n'}AI 애널리스트가 댓글로 함께해요.</Text>
              </View>
            ) : null
          }
          ListFooterComponent={
            /* 목록 끝 — 「전체 N개 중 M개」와 [더 보기] (조각 ㉞).
               예전에는 여기가 비어 있어서 21번째 글부터는 어떤 길로도 못 열었다. */
            more.stage === 'hidden' ? null : (
              <View style={styles.moreWrap}>
                {more.stage === 'loading' ? (
                  <ActivityIndicator color={Colors.primary} />
                ) : more.stage === 'end' ? (
                  <Text style={styles.moreEnd}>{more.label}</Text>
                ) : (
                  <>
                    {more.note ? <Text style={[styles.moreNote, { lineHeight: scaledLineHeight(COMMUNITY_LINE_HEIGHTS.moreNote, fontScale) }]}>{more.note}</Text> : null}
                    <TouchableOpacity style={styles.moreBtn} activeOpacity={0.8} onPress={loadMore}>
                      <Text style={styles.moreBtnText}>{more.label}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.postCard} activeOpacity={0.8}
              onPress={() => router.push(`/community-detail?id=${item.id}` as any)}>
              <View style={styles.postTop}>
                <Text style={styles.postNick} numberOfLines={1}>{item.nickname}</Text>
                {/* 익명이라 닉네임으로는 못 고른다 — 이 기기에서 쓴 글에만 표식을 준다.
                    ★다른 기기에서 쓴 글에는 안 붙는다★ 상세의 삭제 버튼과 같은 한계다. */}
                {showsMyPostBadge(myIds, item.id) ? (
                  <Text style={styles.mineTag}>내 글</Text>
                ) : null}
                {item.symbol ? <Text style={styles.symbolTag}>{item.symbol}</Text> : null}
                <View style={{ flex: 1 }} />
                <Text style={styles.postTime}>{timeAgo(item.created_at)}</Text>
              </View>
              {/* 제목은 200자까지 쓸 수 있는데(`community-write.tsx:59` maxLength=200 /
                  `community.py:216` `[:200]`) 여기는 1줄 `numberOfLines={1}` 이었다 —
                  카드 안쪽 폭은 360dp 기기에서 312dp(=360 − 목록 패딩 `Spacing.md` 8×2
                  − 카드 패딩 16×2), 320dp 기기에서 272dp 다. 한글은 `FontSize.lg`=16 에서
                  글자당 16dp(전각)라 **19자·17자에서 잘린다.**
                  ★PC 조각 ㉜˟″(`c3486d0a9`)는 "폰 목록은 numberOfLines 가 없어 그대로
                  줄바꿈된다" 고 적었지만 사실이 아니었다★ 그 뒤로도 폰만 1줄이라
                  같은 글이 화면마다 다르게 보였다. PC 와 같은 한 벌로 두 줄까지 펼친다
                  (바로 아래 본문도 2줄이다). 두 줄을 넘는 제목은 카드를 열면
                  상세(`community-detail.tsx`)가 자르지 않고 보여준다. */}
              <Text
                style={[
                  styles.postTitle,
                  { lineHeight: scaledLineHeight(COMMUNITY_LINE_HEIGHTS.postTitle, fontScale) },
                ]}
                numberOfLines={2}
              >
                {item.title}
              </Text>
              <Text style={[styles.postBody, { lineHeight: scaledLineHeight(COMMUNITY_LINE_HEIGHTS.postBody, fontScale) }]} numberOfLines={2}>{item.content}</Text>
              <View style={styles.postFoot}>
                <Ionicons name="heart-outline" size={15} color={Colors.textMuted} />
                <Text style={styles.footNum}>{item.like_count}</Text>
                <Ionicons name="chatbubble-outline" size={15} color={Colors.textMuted} style={{ marginLeft: 14 }} />
                <Text style={styles.footNum}>{item.comment_count}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {/* 글쓰기 FAB */}
      <TouchableOpacity style={styles.fab} onPress={() => router.push('/community-write' as any)} activeOpacity={0.85}>
        <Ionicons name="pencil" size={22} color="#fff" />
        <Text style={styles.fabText}>글쓰기</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  chipRow: { flexDirection: 'row', gap: 8, paddingHorizontal: Spacing.md, paddingVertical: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.pill, backgroundColor: Colors.surface },
  chipActive: { backgroundColor: Colors.primary },
  chipText: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.medium },
  chipTextActive: { color: '#fff', fontWeight: FontWeight.bold },
  aiCard: { backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: 16, marginBottom: 14,
    borderLeftWidth: 3, borderLeftColor: Colors.info },
  aiHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  aiBadge: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.info },
  aiProvider: { fontSize: FontSize.xxs, color: Colors.textMuted, marginLeft: 8 },
  aiText: { fontSize: FontSize.md, color: Colors.textPrimary },
  postCard: { backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: 16, marginBottom: 10 },
  postTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 8 },
  // 표식이 하나 늘어 한 줄이 길어졌다 — 닉네임이 먼저 줄어 시간(`postTime`)이 안 밀린다.
  postNick: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.semibold,
    flexShrink: 1 },
  symbolTag: { fontSize: FontSize.xxs, color: Colors.info, backgroundColor: Colors.info + '22',
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.sm, overflow: 'hidden' },
  postTime: { fontSize: FontSize.xxs, color: Colors.textMuted },
  // '내 글' 표식 — 종목 태그(`symbolTag`)와 같은 꼴이되 색만 다르다.
  // ★빨강(`primary`=`profit`=매수)·파랑(`info`=`loss`=매도)을 쓰지 않는다★ 같은 hex 라
  // 시세 방향으로 읽힌다. 방향이 없는 베이지(보조 시그니처)를 쓴다.
  mineTag: { fontSize: FontSize.xxs, color: Colors.beige, backgroundColor: Colors.beige + '22',
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.sm, overflow: 'hidden',
    fontWeight: FontWeight.bold },
  // ★줄 높이는 여기 안 적는다★ 이 화면의 여섯 자리 모두 `COMMUNITY_LINE_HEIGHTS`
  // 한 벌에 있고, 큰글씨 배율만큼 같이 키워야 해서 그리는 자리에서 준다.
  postTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary,
    marginBottom: 5 },
  postBody: { fontSize: FontSize.md, color: Colors.textSecondary },
  postFoot: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  footNum: { fontSize: FontSize.sm, color: Colors.textMuted, marginLeft: 5 },
  empty: { alignItems: 'center', paddingTop: 60, gap: 14 },
  emptyText: { fontSize: FontSize.md, color: Colors.textMuted, textAlign: 'center' },
  // 조회 실패 사유 (§178) — 형제 화면 `ai-research.tsx` 의 `noticeCard` 와 같은 어휘.
  errCard: { padding: Spacing.md, marginBottom: Spacing.md, backgroundColor: Colors.surface,
    borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.loss },
  errHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  errTitle: { color: Colors.loss, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  errDesc: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: Spacing.xs },
  errBtn: { alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 14, paddingVertical: 7,
    borderRadius: Radius.pill, backgroundColor: Colors.primary },
  errBtnText: { color: '#fff', fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  // 목록 끝의 [더 보기] 한 벌 (조각 ㉞) — 위쪽 사유 상자(`errCard`)와 어휘를 맞춘다.
  moreWrap: { alignItems: 'center', paddingTop: 6, paddingBottom: 18, gap: 8 },
  moreBtn: { paddingHorizontal: 20, paddingVertical: 11, borderRadius: Radius.pill,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  moreBtnText: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  moreEnd: { color: Colors.textMuted, fontSize: FontSize.xs },
  moreNote: { color: Colors.loss, fontSize: FontSize.xs, textAlign: 'center',
    paddingHorizontal: Spacing.md },
  fab: { position: 'absolute', right: 20, bottom: 28, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Colors.primary, paddingHorizontal: 20, paddingVertical: 14, borderRadius: Radius.pill,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  fabText: { color: '#fff', fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
