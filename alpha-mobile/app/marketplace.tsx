// 전략마켓 — 회원 설정 템플릿 공유 (데스크톱 MarketplacePanel 모바일 이식, 2026-07)
//
// GET /api/marketplace/templates (라이브) 목록 + 유형/정렬 필터 + 제목 검색 + 페이징.
// 카드 탭 → /marketplace-detail?id=N (payload 미리보기·별점·복제·백테스트).
//
// ★ 컴플라이언스: 회원 간 '설정 공유'이며 투자자문·매수추천·수익보장·리딩이 아니다.
//   백엔드 notice 를 상단 배너로 상시 노출. '자동매매' 표현 금지(→ 시스템 트레이딩).
// ★ §178 정직: 로딩 스켈레톤 / 오류 / 빈 목록 전부 실제 상태 그대로 표기. 가짜 데이터 없음.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  RefreshControl, ActivityIndicator, useWindowDimensions,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Badge, EmptyState, Skeleton } from '@/src/ui';
import api, { type MarketplaceTemplateSummary, type MarketplaceTemplateType } from '../src/api/client';
import { DEFAULT_MARKET_NOTICE, TYPE_LABEL, marketAssetLabel } from '../src/lib/marketplace';
import { marketplaceListView, marketplaceFailNote } from '../src/lib/marketplaceListState';
import { marketplaceLiveOrderBlockedBadge } from '../src/lib/liveOrderBlockedNotice';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { MARKETPLACE_LIST_LINE_HEIGHTS } from '../src/lib/marketplaceDetailLineHeight';

const PAGE_SIZE = 20;

type TypeFilter = 'all' | MarketplaceTemplateType;
type SortKey = 'recent' | 'popular' | 'rating';

const SORT_LABEL: Record<SortKey, string> = { recent: '최신', popular: '인기', rating: '평점' };
const TYPE_FILTERS: { key: TypeFilter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'condition', label: '조건식' },
  { key: 'strategy', label: '전략' },
];

export default function MarketplaceScreen() {
  const router = useRouter();
  // 큰글씨 고객 — RN 은 `lineHeight` 를 배율로 곱하지 않아 상시 고지 배너가 줄끼리 붙었다
  // (`lib/marketplaceDetailLineHeight` · 상세 화면과 **같은 문장**이라 값을 한 곳에 둔다).
  // ★2026-09-29 — 목록이 «왜 전략이 한 개도 안 보이나»를 적는 두 자리도 같이 따라간다★
  //   `errorDesc`(카드 0개로 실패한 회의 본문) · `staleNote`(카드는 남기고 사유만 알리는 띠).
  //   둘 다 `quoteFailNote` 가 사유와 `요청: …` 줄을 `\n` 으로 붙여 보내 **최소 2줄**이고,
  //   비가 둘 다 정확히 1.50 이라 **130% 부터** 한글 줄상자(1.3) 아래로 떨어졌다.
  const { fontScale } = useWindowDimensions();
  const errorDescLH = {
    lineHeight: scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS.errorDesc, fontScale),
  };
  const staleNoteLH = {
    lineHeight: scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS.staleNote, fontScale),
  };
  // ★2026-09-30 — 앞 회차들이 «numberOfLines={2} 로 잘리는 칸이라» 며 빼 두었던 자리다★
  //   그 사유는 틀렸다 :: `numberOfLines` 는 «몇 줄까지 보이는가» 를 정할 뿐, 보이는 두
  //   줄이 **읽히는가** 는 줄 높이가 정한다. lh 16 고정 · 자연 줄상자 145% **24** 라
  //   두 줄 상자(32px)가 글자에 필요한 48px 보다 16px 모자라 위아래가 잘렸다.
  //   ★목록에서 «이 전략이 무엇을 하는가» 를 말하는 유일한 줄이다★ 안 읽히면 고객은
  //   전략을 하나씩 열어 봐야만 고를 수 있다.
  const cardDescLH = {
    lineHeight: scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS.cardDesc, fontScale),
  };

  const [items, setItems] = useState<MarketplaceTemplateSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // ★던져진 값을 그대로 들고 있는다★ 예전엔 `e?.message` 로 납작하게 눌러
  //   기본 문구로 덮어써서, 세션 만료도 서버 detail 도 한 마디로 뭉개졌다.
  const [error, setError] = useState<unknown>(null);
  // 실패한 페이지 — [다시 시도] 가 1페이지가 아니라 **보던 자리**로 돌아가게 한다.
  const [errorPage, setErrorPage] = useState(1);

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [sort, setSort] = useState<SortKey>('recent');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');

  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);
  // 필터 변경 직후 이전 응답이 늦게 도착해 덮어쓰는 것 방지
  const reqSeq = useRef(0);

  const load = useCallback(async (targetPage: number, append: boolean) => {
    const seq = ++reqSeq.current;
    try {
      const { data } = await api.listMarketplaceTemplates({
        type: typeFilter === 'all' ? undefined : typeFilter,
        q: q || undefined,
        sort,
        page: targetPage,
        page_size: PAGE_SIZE,
      });
      if (!mountedRef.current || seq !== reqSeq.current) return;
      setItems((prev) => (append ? [...prev, ...data.items] : data.items));
      setTotal(data.total);
      setPage(targetPage);
      if (data.notice) setNotice(data.notice);
      setError(null);
    } catch (e: unknown) {
      if (!mountedRef.current || seq !== reqSeq.current) return;
      // ★목록은 여기서 지우지 않는다★ 손에 든 카드는 그대로 두고 사유만 남긴다.
      //   지우는 판단은 `marketplaceListView` 한 곳에서만 한다.
      setError(e);
      setErrorPage(targetPage);
    } finally {
      if (mountedRef.current && seq === reqSeq.current) {
        setLoading(false); setLoadingMore(false); setRefreshing(false);
      }
    }
  }, [typeFilter, sort, q]);

  // 필터/정렬/검색어 변경 → 1페이지부터 다시
  // ★여기서만 목록을 비운다★ 필터가 바뀌면 손에 든 카드는 **다른 질문의 답**이라
  //   남겨 두면 새 필터칩 아래 옛 결과가 놓인다. 실패했을 때 목록을 지키는 것과
  //   서로 다른 일이다 — 그건 `marketplaceListView` 가 판단한다.
  useEffect(() => {
    setLoading(true);
    setItems([]);
    setTotal(0);
    load(1, false);
  }, [load]);

  const onRefresh = () => { setRefreshing(true); load(1, false); };
  const onLoadMore = () => {
    if (loadingMore || loading || items.length >= total) return;
    setLoadingMore(true);
    load(page + 1, true);
  };
  // 실패한 그 페이지를 다시 두드린다. 1페이지로 되돌려 보던 자리를 잃게 하지 않는다.
  const onRetry = () => {
    if (errorPage > 1) { setLoadingMore(true); load(errorPage, true); return; }
    setLoading(true);
    load(1, false);
  };
  const onSubmitSearch = () => setQ(qInput.trim());

  const hasMore = items.length < total;
  const view = marketplaceListView({ itemCount: items.length, loading, error });

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: '전략마켓', headerStyle: { backgroundColor: Colors.surface } }} />

      {/* ── 고지 배너 (상시 — 백엔드 notice 우선, 없으면 기본 문구) ── */}
      <View style={styles.noticeBanner}>
        <Ionicons name="information-circle" size={16} color={Colors.warning} />
        <Text style={[styles.noticeText, { lineHeight: scaledLineHeight(MARKETPLACE_LIST_LINE_HEIGHTS.noticeText, fontScale) }]}>{notice || DEFAULT_MARKET_NOTICE}</Text>
      </View>

      {/* ── 검색 + 필터 ── */}
      <View style={styles.controls}>
        <View style={styles.searchRow}>
          <Ionicons name="search" size={15} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={qInput}
            onChangeText={setQInput}
            onSubmitEditing={onSubmitSearch}
            placeholder="제목 검색"
            placeholderTextColor={Colors.textPlaceholder}
            returnKeyType="search"
          />
          {qInput.length > 0 && (
            <TouchableOpacity onPress={() => { setQInput(''); setQ(''); }}>
              <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.filterRow}>
          <View style={styles.segGroup}>
            {TYPE_FILTERS.map((f) => (
              <TouchableOpacity
                key={f.key}
                style={[styles.segBtn, typeFilter === f.key && styles.segBtnActive]}
                onPress={() => setTypeFilter(f.key)}
              >
                <Text style={[styles.segText, typeFilter === f.key && styles.segTextActive]}>{f.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.segGroup}>
            {(Object.keys(SORT_LABEL) as SortKey[]).map((s) => (
              <TouchableOpacity
                key={s}
                style={[styles.segBtn, sort === s && styles.segBtnActive]}
                onPress={() => setSort(s)}
              >
                <Text style={[styles.segText, sort === s && styles.segTextActive]}>{SORT_LABEL[s]}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 60 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
      >
        {view.stage === 'loading' ? (
          // 스켈레톤 로딩 — 레이아웃 유지
          [0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.card}>
              <Skeleton width="60%" height={16} />
              <Skeleton width="90%" height={12} style={{ marginTop: Spacing.md }} />
              <Skeleton width="45%" height={11} style={{ marginTop: Spacing.md }} />
            </View>
          ))
        ) : view.stage === 'failed' ? (
          <View style={[styles.card, styles.errorCard]}>
            <View style={styles.rowCenter}>
              <Ionicons name="cloud-offline-outline" size={20} color={Colors.warning} />
              <Text style={styles.errorTitle}>목록을 불러오지 못했습니다</Text>
            </View>
            <Text style={[styles.errorDesc, errorDescLH]}>{marketplaceFailNote(error)}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
              <Text style={styles.retryText}>다시 시도</Text>
            </TouchableOpacity>
          </View>
        ) : view.stage === 'empty' ? (
          <EmptyState
            icon="storefront-outline"
            title={q ? '검색 결과가 없습니다' : '공유된 템플릿이 없습니다'}
            description={
              q
                ? `'${q}' 제목의 공개 템플릿이 없습니다. 다른 검색어로 시도해보세요.`
                : '아직 회원이 공유한 조건식·전략 설정이 없습니다.'
            }
          />
        ) : (
          <>
            <Text style={styles.metaText}>공개 템플릿 {total}개</Text>

            {/* ★목록은 살리고 실패는 그대로 알린다(§178)★ 아래 카드들은 실제로 받아 둔
                것이고, 마지막 조회만 막혔다는 뜻이다. 지우지 않되 숨기지도 않는다. */}
            {view.stale && (
              <View style={styles.staleStrip}>
                <Ionicons name="cloud-offline-outline" size={15} color={Colors.warning} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.staleTitle}>{view.stale.title}</Text>
                  <Text style={[styles.staleNote, staleNoteLH]}>{view.stale.note}</Text>
                </View>
                <TouchableOpacity style={styles.staleRetry} onPress={onRetry}>
                  <Text style={styles.staleRetryText}>다시 시도</Text>
                </TouchableOpacity>
              </View>
            )}

            {items.map((t) => (
              <TouchableOpacity
                key={t.id}
                style={styles.card}
                activeOpacity={0.8}
                onPress={() => router.push(`/marketplace-detail?id=${t.id}` as any)}
              >
                <View style={styles.cardHead}>
                  {/* 조건식=info(파랑) / 전략=warn(노랑) — 데스크톱 sky/amber 대응 */}
                  <Badge
                    label={TYPE_LABEL[t.template_type] ?? t.template_type}
                    tone={t.template_type === 'condition' ? 'info' : 'warn'}
                    size="sm"
                  />
                  <Badge label={marketAssetLabel(t.asset_class)} tone="neutral" size="sm" />
                  {/* ★국내 선물·옵션은 담아 등록해도 주문이 전송되지 않는다★ 열어 보기 전에
                      목록에서 먼저 보이게 한다 — 판정은 계좌 목록과 같은 한 벌
                      (`isLiveOrderBlockedAssetClass`). 다른 자산군에는 아무것도 안 붙는다. */}
                  {(() => {
                    const noOrder = marketplaceLiveOrderBlockedBadge(t.asset_class);
                    return noOrder ? <Badge label={noOrder} tone="warn" size="sm" /> : null;
                  })()}
                  {t.is_mine && <Badge label="내 템플릿" tone="brand" size="sm" />}
                </View>

                <Text style={styles.cardTitle} numberOfLines={1}>{t.title}</Text>
                {t.description ? (
                  <Text style={[styles.cardDesc, cardDescLH]} numberOfLines={2}>{t.description}</Text>
                ) : null}

                <View style={styles.cardFoot}>
                  <Text style={styles.footStar}>
                    ★ {t.avg_rating != null ? t.avg_rating.toFixed(1) : '-'}
                    <Text style={styles.footMuted}> ({t.rating_count})</Text>
                  </Text>
                  <Text style={styles.footMuted}>복제 {t.clone_count}</Text>
                  <View style={{ flex: 1 }} />
                  <Text style={styles.footMuted} numberOfLines={1}>
                    {t.owner_name || '익명'}{t.created_at ? ` · ${String(t.created_at).slice(0, 10)}` : ''}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}

            {hasMore && (
              <TouchableOpacity style={styles.moreBtn} onPress={onLoadMore} disabled={loadingMore}>
                {loadingMore ? (
                  <ActivityIndicator size="small" color={Colors.textMuted} />
                ) : (
                  <Text style={styles.moreText}>더 보기 ({items.length}/{total})</Text>
                )}
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: Colors.warningBg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.warningBorder,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  noticeText: { flex: 1, color: Colors.textSecondary, fontSize: FontSize.xxs },

  controls: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    gap: Spacing.md,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, color: Colors.textPrimary, fontSize: FontSize.sm, paddingVertical: 8 },
  filterRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  segGroup: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceSunken,
    borderRadius: Radius.sm,
    padding: 2,
  },
  segBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.xs },
  segBtnActive: { backgroundColor: Colors.surface },
  segText: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.medium },
  segTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.bold },

  metaText: { color: Colors.textMuted, fontSize: FontSize.xs, marginBottom: Spacing.md },

  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: Spacing.sm },
  cardTitle: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  // 줄 높이는 `lib/marketplaceDetailLineHeight` 의 `MARKETPLACE_LIST_LINE_HEIGHTS.cardDesc`
  // 에 있다 — 두 곳에 적으면 갈린다(시험이 못 박는다).
  cardDesc: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 3 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: Spacing.md },
  footStar: { color: Colors.warning, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  footMuted: { color: Colors.textMuted, fontSize: FontSize.xs, flexShrink: 1 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  moreBtn: {
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    marginTop: Spacing.xs,
  },
  moreText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.medium },

  errorCard: { borderColor: Colors.warningBorder, backgroundColor: Colors.warningBg },
  errorTitle: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  /* ★줄 높이는 여기 안 적는다★ `MARKETPLACE_LIST_LINE_HEIGHTS.errorDesc`(18) 를
     배율만큼 키워 쓴다 — 두 곳에 적으면 갈린다. */
  errorDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: Spacing.md },
  retryBtn: {
    alignSelf: 'flex-start',
    marginTop: Spacing.lg,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  retryText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },

  // 목록을 남긴 채 붙는 실패 띠 — 카드보다 낮은 무게로, 좁은 폰에서 줄이 접히게 둔다.
  staleStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.warningBorder,
    backgroundColor: Colors.warningBg,
  },
  staleTitle: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  /* ★줄 높이는 여기 안 적는다★ `MARKETPLACE_LIST_LINE_HEIGHTS.staleNote`(15). */
  staleNote: { color: Colors.textSecondary, fontSize: FontSize.xxs, marginTop: 3 },
  staleRetry: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  staleRetryText: { color: Colors.primary, fontSize: FontSize.xxs, fontWeight: FontWeight.semibold },
});
