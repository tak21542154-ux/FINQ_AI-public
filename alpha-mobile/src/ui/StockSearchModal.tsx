// 5자산군 통합 종목 검색 모달 (v10.3 — 2026-05-14)
//
// 개선:
// - 자산군 탭 5종 (전체/국내/해외/코인 KR/현물/선물)
// - 풍부한 종목 라이브러리 (KOSPI 50 + 미국 50 + 코인 50+)
// - 중복 코드 제거
// - 최근 검색 + 인기 종목 + 백엔드 자동 검색 fallback
// - 디자인 일관성 강화

import React, { useState, useMemo, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { useSelectedStock, type SelectedStock } from '../store/selected';
import {
  recentSectionView,
  type RecentLoadState,
} from '../lib/recentSearchNote';
import {
  ASSET_TABS,
  searchSymbols,
  type AssetClass,
  type SymbolItem,
} from '../data/symbols';
import {
  paperSearchMarket,
  remoteSymbolItems,
  mergeSymbolHits,
  symbolSearchNote,
  symbolSearchPartialNote,
} from '../lib/symbolSearchRemote';
import { api } from '../api/client';
import { scaledLineHeight } from '../lib/scaledLineHeight';
import { STOCK_SEARCH_LINE_HEIGHTS } from '../lib/stockSearchLineHeights';

const RECENT_KEY = 'alpha_recent_searches_v2';
const RECENT_MAX = 12;

// ★읽기 실패를 빈 목록으로 위장하지 않는다★ 종전에는 `catch { return [] }` 라
// 저장소가 깨진 고객의 화면이 '한 번도 검색한 적 없는 새 고객' 과 같았고, 그 `[]` 를
// 받은 `saveRecentSearch` 가 담아 둔 기록을 **한 줄로 덮어썼다**. 이제 던진다 —
// 화면은 사유를 손에 쥐고, 저장은 못 읽은 목록 위에 쓰지 않는다(조각 ㊳¹³ᶠ).
async function loadRecentSearches(): Promise<SymbolItem[]> {
  const raw = await AsyncStorage.getItem(RECENT_KEY);
  return raw ? JSON.parse(raw) : [];
}

async function saveRecentSearch(symbol: SymbolItem): Promise<void> {
  try {
    const list = await loadRecentSearches();
    const next = [symbol, ...list.filter((s) => s.code !== symbol.code)].slice(0, RECENT_MAX);
    await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {}
}

// SymbolItem → SelectedStock 어댑터 — 가격은 0(미로딩)으로 두고
// 시세 탭의 실시세 폴링 훅(useLiveQuote)이 자산군에 맞는 백엔드 실데이터로 채운다.
function toSelectedStock(s: SymbolItem): SelectedStock {
  return {
    code: s.code,
    name: s.name,
    assetClass: s.assetClass,
    price: 0,
    change: 0,
    changePct: 0,
    volume: 0,
  };
}

interface Props {
  visible: boolean;
  onClose: () => void;
}

export default function StockSearchModal({ visible, onClose }: Props) {
  const { setStock } = useSelectedStock();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<AssetClass | 'all'>('all');
  const [recent, setRecent] = useState<SymbolItem[]>([]);
  const [recentState, setRecentState] = useState<RecentLoadState>('loading');
  const [recentErr, setRecentErr] = useState<unknown>(undefined);

  useEffect(() => {
    if (!visible) return;
    setRecentState('loading');
    setRecentErr(undefined);
    loadRecentSearches()
      .then((list) => {
        setRecent(Array.isArray(list) ? list : []);
        setRecentState('known');
      })
      .catch((e) => {
        setRecent([]);
        setRecentErr(e);
        setRecentState('failed');
      });
  }, [visible]);

  /*
    ★기기에 담긴 149개 밖의 종목도 찾는다★ (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ)
    종전에는 `searchSymbols` 하나뿐이라 번들 밖의 종목을 치면 「검색 결과가
    없습니다」였다 — KRX 만 약 2,900종목이라 **없다고 말한 종목의 대부분이 실제로는
    있는 종목**이었다. PC 는 이미 번들 + 전 종목 검색을 합쳐 그린다(`StockInfoBar`).
    합치는 규칙·할 말은 `lib/symbolSearchRemote` 한 벌이고 여기서 고르지 않는다.
    ★번들은 그대로 둔다★ 즉시 뜨고 비행기모드에서도 된다. 서버는 보완으로만 쓴다.
  */
  const [remote, setRemote] = useState<SymbolItem[]>([]);
  const [settled, setSettled] = useState<
    { query: string; failure: unknown; available: boolean; reason: string } | null
  >(null);

  useEffect(() => {
    const q = query.trim();
    const market = paperSearchMarket(tab);
    if (!visible || !market || q.length < 1) { setRemote([]); setSettled(null); return; }
    let alive = true;
    // 타자마다 부르지 않는다 — 저사양 폰에서 상시 요청은 그대로 비용이고,
    // 결과 도착 순서가 뒤집히면 앞 검색어의 목록이 남는다.
    const t = setTimeout(() => {
      void (async () => {
        try {
          const { data } = await api.searchMyPaperStocks(q, 30, market);
          if (!alive) return;
          setRemote(remoteSymbolItems(data?.items, tab as AssetClass));
          // 서버가 «못 물어봤다(available:false + 사유)» 와 «물어봤는데 0건» 을
          // 갈라 준다(`kr_stock_search.py`). 그 구분을 버리지 않는다.
          setSettled({ query: q, failure: null, available: data?.available !== false, reason: data?.reason ?? '' });
        } catch (e) {
          // 서버가 없어도 번들 검색은 그대로 동작해야 한다 — 목록은 비운다.
          // 다만 **왜 비었는지**는 버리지 않는다. 화면이 그 사유로 말한다(§178).
          if (!alive) return;
          setRemote([]);
          setSettled({ query: q, failure: e ?? new Error(''), available: false, reason: '' });
        }
      })();
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [visible, query, tab]);

  // 번들 결과를 따로 쥔다 — 「지금 목록이 번들뿐인가」 를 세는 재료다(아래 partialNote).
  const bundleHits = useMemo(() => searchSymbols(query, tab), [query, tab]);
  const results = useMemo(() => mergeSymbolHits(bundleHits, remote, 30), [bundleHits, remote]);
  const searchNote = symbolSearchNote({
    query,
    tab,
    settledQuery: settled?.query ?? null,
    failure: settled?.failure ?? null,
    available: settled?.available ?? true,
    reason: settled?.reason ?? '',
    matchCount: results.length,
  });
  /* ★번들에서 몇 줄은 찾아졌는데 서버 전 종목 검색이 실패한 회★ 위 `searchNote` 는
     그 갈래에서 침묵한다(찾은 줄이 있으면 목록이 곧 답이라서) — 그런데 그 목록은
     기기에 담긴 149개뿐이라 고객이 그걸 «전부» 로 읽는다. PC 는 이미 말한다
     (`stockSearchPartialNotice`) — 폰에만 그 자리가 0곳이었다(§178). */
  const partialNote = symbolSearchPartialNote({
    query,
    tab,
    settledQuery: settled?.query ?? null,
    failure: settled?.failure ?? null,
    available: settled?.available ?? true,
    reason: settled?.reason ?? '',
    matchCount: results.length,
    bundleUsed: bundleHits.length > 0,
  });
  const recentView = recentSectionView({
    hasQuery: !!query.trim(),
    state: recentState,
    count: recent.length,
    err: recentErr,
  });

  /* ★큰글씨를 쓰는 고객의 줄간격★ RN 은 `fontSize` 만 시스템 배율로 곱하고
     `StyleSheet` 의 `lineHeight` 는 안 곱한다 — 이 세 줄은 100% 에 이미 두 줄이라
     130% 부터 서로 붙었다. 밑수·폭·줄 수 실측은 `lib/stockSearchLineHeights`
     머리주석에 있다(앞 화면의 수를 베끼면 틀린다). */
  const { fontScale } = useWindowDimensions();
  const emptyNoteLH = {
    lineHeight: scaledLineHeight(STOCK_SEARCH_LINE_HEIGHTS.emptyNote, fontScale),
  };
  const partialNoteLH = {
    lineHeight: scaledLineHeight(STOCK_SEARCH_LINE_HEIGHTS.partialNote, fontScale),
  };
  const recentFailNoteLH = {
    lineHeight: scaledLineHeight(STOCK_SEARCH_LINE_HEIGHTS.recentFailNote, fontScale),
  };

  const onPick = (s: SymbolItem) => {
    setStock(toSelectedStock(s));
    saveRecentSearch(s).catch(() => {});
    setQuery('');
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          {/* 헤더 */}
          <View style={styles.header}>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="닫기"
            >
              <Ionicons name="close" size={22} color={Colors.textPrimary} />
            </TouchableOpacity>
            <Text style={styles.title}>종목 검색</Text>
            <View style={{ width: 30 }} />
          </View>

          {/* 자산군 탭 */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabBar}
            contentContainerStyle={styles.tabBarContent}
          >
            {ASSET_TABS.map((t) => {
              const active = tab === t.value;
              return (
                <TouchableOpacity
                  key={t.value}
                  onPress={() => setTab(t.value)}
                  style={[styles.tab, active && styles.tabActive]}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {t.icon} {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* 검색 인풋 */}
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={16} color={Colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="종목명·코드·섹터·시장 (예: 삼성, AAPL, 반도체, 무기한)"
              placeholderTextColor={Colors.textPlaceholder}
              value={query}
              onChangeText={setQuery}
              autoFocus
              autoCapitalize="none"
            />
            {query.length > 0 && (
              <TouchableOpacity
                onPress={() => setQuery('')}
                accessibilityRole="button"
                accessibilityLabel="검색어 지우기"
              >
                <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          {/* 결과 */}
          <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
            {recentView.kind === 'chips' && (
              <View style={styles.recentSection}>
                <Text style={styles.sectionTitle}>🕐 최근 검색</Text>
                <View style={styles.recentRow}>
                  {recent.slice(0, 8).map((s) => (
                    <TouchableOpacity
                      key={`${s.assetClass}-${s.code}`}
                      style={styles.recentChip}
                      onPress={() => onPick(s)}
                    >
                      <Text style={styles.recentChipText}>{s.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            {recentView.kind === 'note' && (
              <View style={styles.recentSection}>
                <Text style={styles.sectionTitle}>🕐 최근 검색</Text>
                <Text style={[styles.recentFailNote, recentFailNoteLH]}>{recentView.note}</Text>
              </View>
            )}

            {results.length > 0 && (
              <Text style={styles.sectionTitle}>
                {query.trim() ? `🔍 검색 결과 ${results.length}` : '🔥 인기 종목'}
              </Text>
            )}

            {results.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="search" size={32} color={Colors.textMuted} />
                {/* ★못 물어본 것을 «없다» 로 적지 않는다(§178)★ 판정·문구는
                    `lib/symbolSearchRemote` 한 벌이다. 낼 말이 없을 때만(=서버가
                    물어봤는데 정말 0건일 때) 종전 두 줄이 그대로 선다. */}
                {searchNote ? (
                  <Text style={[styles.emptyNote, emptyNoteLH]}>{searchNote.text}</Text>
                ) : (
                  <>
                    <Text style={styles.empty}>검색 결과가 없습니다</Text>
                    <Text style={styles.emptyHint}>다른 키워드로 시도해보세요</Text>
                  </>
                )}
              </View>
            ) : (
              <>
              {results.map((s) => (
                <TouchableOpacity
                  key={`${s.assetClass}-${s.code}`}
                  style={styles.row}
                  onPress={() => onPick(s)}
                >
                  <View style={{ flex: 1 }}>
                    <View style={styles.rowTopLine}>
                      <Text style={styles.name}>{s.name}</Text>
                      <AssetBadge assetClass={s.assetClass} />
                    </View>
                    <View style={styles.rowSubLine}>
                      <Text style={styles.code}>{s.code}</Text>
                      {s.market && <Text style={styles.market}>· {s.market}</Text>}
                      {s.sector && <Text style={styles.sector}>· {s.sector}</Text>}
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>
              ))}
              {/* 결과 «아래» 에 둔다 — 이미 뜬 줄이 한 픽셀도 안 움직인다(PC 와 같은 자리). */}
              {partialNote && (
                <Text style={[styles.partialNote, partialNoteLH]}>{partialNote.text}</Text>
              )}
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function AssetBadge({ assetClass }: { assetClass: AssetClass }) {
  const meta: Record<AssetClass, { label: string; color: string; bg: string }> = {
    stock: { label: 'KR', color: '#60a5fa', bg: 'rgba(96,165,250,0.15)' },
    us_stock: { label: 'US', color: '#818cf8', bg: 'rgba(129,140,248,0.15)' },
    crypto: { label: 'KRW', color: '#fbbf24', bg: 'rgba(251,191,36,0.15)' },
    spot: { label: 'SPOT', color: '#f97316', bg: 'rgba(249,115,22,0.15)' },
    futures: { label: 'PERP', color: '#a78bfa', bg: 'rgba(167,139,250,0.15)' },
  };
  const m = meta[assetClass];
  return (
    <View style={[styles.badge, { backgroundColor: m.bg }]}>
      <Text style={[styles.badgeText, { color: m.color }]}>{m.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '90%',
    backgroundColor: Colors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  closeBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
  },
  tabBar: {
    flexGrow: 0,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  tabBarContent: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: 6,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 6,
  },
  tabActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  tabText: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    fontWeight: FontWeight.semibold,
  },
  tabTextActive: {
    color: '#fff',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.md,
    marginVertical: Spacing.sm,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    padding: 0,
    ...Platform.select({ ios: { paddingVertical: 8 } }),
  },
  sectionTitle: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
    color: Colors.textSecondary,
    paddingHorizontal: Spacing.md,
    paddingTop: 12,
    paddingBottom: 6,
  },
  recentSection: {
    paddingBottom: 4,
  },
  /* ★줄 높이는 여기 안 적는다★ `STOCK_SEARCH_LINE_HEIGHTS.recentFailNote`(18) 를
     배율만큼 키워 `recentFailNoteLH` 로 먹인다 — 두 곳에 적으면 갈린다. */
  recentFailNote: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.md,
    paddingBottom: 4,
  },
  recentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.md,
    gap: 6,
  },
  recentChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  recentChipText: {
    fontSize: FontSize.xs,
    color: Colors.textPrimary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  rowTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowSubLine: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    gap: 2,
  },
  name: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.semibold,
    color: Colors.textPrimary,
  },
  code: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  market: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
  sector: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: FontWeight.bold,
  },
  empty: {
    fontSize: FontSize.md,
    color: Colors.textMuted,
    marginTop: 12,
  },
  emptyHint: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: 6,
  },
  // 결과 아래 꼬리말 — 목록 줄과 같은 좌우 여백으로 왼쪽 정렬한다(목록의 일부라서).
  /* ★줄 높이는 여기 안 적는다★ `STOCK_SEARCH_LINE_HEIGHTS.partialNote`(18) 를
     배율만큼 키워 `partialNoteLH` 로 먹인다. */
  partialNote: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.md,
    paddingTop: 8,
    paddingBottom: 4,
  },
  // 사유 한 문장은 길다 — 가운데 정렬로 여러 줄이 되게 두고 좌우 여백을 준다.
  /* ★줄 높이는 여기 안 적는다★ `STOCK_SEARCH_LINE_HEIGHTS.emptyNote`(20) 를
     배율만큼 키워 `emptyNoteLH` 로 먹인다. */
  emptyNote: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginTop: 12,
    paddingHorizontal: Spacing.lg,
    textAlign: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
  },
});
