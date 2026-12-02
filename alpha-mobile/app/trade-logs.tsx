// 📒 매매일지 — 내 주문이 «왜» 거절·실패했는지 폰에서 읽는 자리 (2026-09-14)
//
// ★왜 생겼나★ 서버는 사유(`message`)를 이미 보내고 있었는데(`GET /api/trade-logs`)
// 폰에는 이 화면이 **통째로 없었다**. 폰만 쓰는 고객은 자기 주문이 거절됐다는 사실
// 자체를 앱 안에서 볼 수 없어 같은 주문을 또 냈다. PC 는 「내 로그 › 매매」가 이미 있다.
// ★「실주문 감사 로그」와 다른 기록이다★ 그쪽(`/api/audit/my-orders`)은 BUY·SELL·CANCEL
// 세 동작만 싣는다 — 엔진이 남긴 `reject`·`fail` 은 오직 이쪽에만 있다.
// ★§178★ 조회가 실패하면 지어내지 않는다. 실패는 실패로 적고 사유를 그대로 전한다.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  TextInput,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { EmptyState, Skeleton } from '@/src/ui';
import api, { type TradeLogItem } from '../src/api/client';
import { tradeLogsFailNote, TRADE_LOGS_FAIL_TITLE } from '@/src/lib/recordsFailNote';
import { scaledLineHeight } from '@/src/lib/scaledLineHeight';
import { TRADE_LOGS_NOTE_LINE_HEIGHTS } from '@/src/lib/tradeLogsNoteLineHeights';
import {
  tradeEventLabel,
  tradeEventTone,
  tradeLogReasonLine,
  tradeLogQtyPriceLine,
  tradeLogSideLabel,
  type TradeLogSideTone,
  tradeLogMarketAccountLine,
  tradeLogMoreView,
  appendTradeLogs,
  refreshTradeLogs,
  tradeEventFilters,
  tradeAssetFilters,
  tradeAssetParam,
  tradeLogsEmptyState,
  TRADE_LOG_DAY_OPTIONS,
  TRADE_LOG_PAGE_SIZE,
} from '@/src/lib/tradeLogView';
import { applyLogsPage } from '@/src/lib/logsPaging';
// ★칩 줄을 그릴 회인지는 이웃 [접속 기록] 과 «같은 함수» 가 든다★ 같은 규칙을 손으로
// 두 번 적으면 갈린다 — PC 의 [기기] 칸이 갈린 채 남았던 까닭이 그것이었다.
import { accessFilterVisible } from '@/src/lib/accessLogView';
import { serverLogTime } from '@/src/lib/serverLogTime';
import { saveTradeLogView, restoreTradeLogView } from '@/src/lib/tradeLogCache';

/** 이벤트 강조 갈래 → 색. 규칙 자체는 `tradeLogView` 가 들고 있다. */
function toneColor(ev: string): string {
  switch (tradeEventTone(ev)) {
    case 'bad': return Colors.warning;
    case 'good': return Colors.primary;
    default: return Colors.textMuted;
  }
}

/**
 * 방향 갈래 → 색. KRX 관례대로 매수 빨강 · 매도 파랑이며, 이는 PC 표
 * (`MyLogsPanel.tsx` `sideLabel` — `text-profit`·`text-loss`)와 **같은 규약**이다.
 * 표에 없는 값은 색을 입히지 않는다(§178 — 모르는 방향을 빨강·파랑으로 단정하지 않는다).
 */
function sideColor(tone: TradeLogSideTone): string {
  switch (tone) {
    case 'buy': return Colors.profit;
    case 'sell': return Colors.loss;
    default: return Colors.textMuted;
  }
}

export default function TradeLogsScreen() {
  const router = useRouter();
  // ★떠난 자리로 돌아간다★ 이 화면은 나갔다 오면 통째로 다시 만들어진다. 종전에는 그때
  // [더 보기] 로 펼쳐 둔 뒷페이지가 함께 사라져 **다시 100건부터**였다. 규칙은
  // `tradeLogCache` 가 들고 있다(필터까지 같이 되살린다 — 남의 기간 목록을 그리지 않는다).
  const [restored] = useState(() => restoreTradeLogView<TradeLogItem>());
  const [items, setItems] = useState<TradeLogItem[]>(restored?.items ?? []);
  const [total, setTotal] = useState<number | null>(restored?.total ?? null);
  const [days, setDays] = useState(restored?.days ?? 7);
  const [event, setEvent] = useState(restored?.event ?? '');
  // ★자산군으로 좁히기★ 코인·국내주식·국내선물옵션을 같이 돌리는 고객이 「코인 쪽
  // 거절만」 모아 볼 수 있게 한다. 좁히는 일은 **서버가** 한다(`asset_class` — 라우트가
  // 코드 일곱을 받는다) — 손에 든 1페이지만 거르면 「없다」가 거짓이 된다(§178).
  const [assetClass, setAssetClass] = useState(restored?.assetClass ?? '');
  // ★이 고객의 기록에 실제로 있는 자산군(조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ¹)★ 서버가 준다. `undefined` 는
  // 「안 말해 줬다」(옛 백엔드·아직 한 번도 못 받았다)이고 `[]` 는 「한 건도 없다」다 —
  // 둘을 안 섞는다(§178). 되살린 목록으로 들어온 회도 아직 «안 받은» 것이라 `undefined` 다.
  const [assetClasses, setAssetClasses] = useState<string[] | undefined>(undefined);
  // ★이 고객의 기록에 실제로 있는 구분(조각 ᵈʳᵛ-ᵗˡᵉᵛᵖʳᵉˢ¹)★ 위 자산군과 **같은 규칙**이다 —
  // `undefined` 는 「안 말해 줬다」, `[]` 는 「한 건도 없다」다. 둘을 안 섞는다(§178).
  const [eventTypes, setEventTypes] = useState<string[] | undefined>(undefined);
  // ★종목으로 좁히기★ 「삼성전자가 왜 안 샀지」 를 보러 온 고객이 100건을 눈으로 훑지
  // 않게 한다. 좁히는 일은 **서버가** 한다(`search` — 코드·이름 부분일치) — 손에 든
  // 1페이지만 거르면 「없다」가 거짓이 된다(§178). 그래서 새로 조회한다.
  // ★칠 때마다 안 부른다★ 저사양 기기·모바일 데이터. [검색] 을 누르거나 키보드의
  // 검색키를 쳤을 때만 `search` 가 바뀌고, 그때 `load` 가 1페이지부터 다시 돈다.
  const [search, setSearch] = useState(restored?.search ?? '');
  const [searchInput, setSearchInput] = useState(restored?.search ?? '');
  // 되살린 목록이 있으면 뼈대를 그리지 않는다 — 이미 그릴 줄이 있다.
  const [loading, setLoading] = useState(restored === null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadFail, setLoadFail] = useState('');
  /** 마지막으로 받은 페이지의 줄 수 — 「여기가 끝인가」 판정에 쓴다. */
  const [lastPageCount, setLastPageCount] = useState<number | null>(restored?.lastPageCount ?? null);
  /**
   * ★다음 [더 보기] 가 보낼 `offset`★ = 서버가 우리에게 «준» 줄의 끝자리.
   * 화면에 그려진 줄 수(`items.length`)와 다르다 — 겹친 줄을 거르기 때문이다.
   * 왜 갈라야 하는지는 `logsPaging` 이 들고 있다.
   * ★되살린 목록은 손에 든 줄 수에서 다시 센다★ 나갔다 온 뒤 첫 조회는 1페이지부터
   * 다시 받으므로(`seedRef`) 곧 `load` 가 이 값을 덮는다.
   */
  const [served, setServed] = useState(restored?.items.length ?? 0);
  const [loadingMore, setLoadingMore] = useState(false);
  /** [더 보기] 가 던진 값. ★읽던 목록은 지우지 않는다★ */
  const [moreError, setMoreError] = useState<unknown>(null);
  /** 당겨서 새로고침이 막혔을 때의 사유. ★읽던 목록은 지우지 않고 이 줄로 알린다★ */
  const [refreshFail, setRefreshFail] = useState('');
  /** 새로고침이 앞을 못 이어 버린 줄 수. 0 이 아니면 말한다(§178 — 조용히 안 지운다). */
  const [dropped, setDropped] = useState(0);

  // ★큰글씨 고객의 줄간격★ RN 은 `fontSize` 만 배율로 곱하고 `StyleSheet` 의
  //   `lineHeight` 는 안 곱한다(`lib/scaledLineHeight`). 이 화면의 네 안내 줄은
  //   전부 «지금 보는 것이 무엇이 아닌가»를 말하는 자리라 붙으면 안 읽힌다.
  //   밑수는 `src/lib/tradeLogsNoteLineHeights` 한 곳에만 적는다.
  const { fontScale } = useWindowDimensions();
  const introLh = scaledLineHeight(TRADE_LOGS_NOTE_LINE_HEIGHTS.intro, fontScale);
  const staleLh = scaledLineHeight(TRADE_LOGS_NOTE_LINE_HEIGHTS.staleNote, fontScale);
  const reasonLh = scaledLineHeight(TRADE_LOGS_NOTE_LINE_HEIGHTS.rowReason, fontScale);
  const moreLh = scaledLineHeight(TRADE_LOGS_NOTE_LINE_HEIGHTS.moreNote, fontScale);

  // 새로고침은 `load` 를 다시 만들지 않고 «지금» 값을 읽어야 한다 — 필터가 바뀔 때만
  // 1페이지로 돌아가야 하므로 `load` 의 의존성에 목록을 넣을 수 없다.
  const itemsRef = useRef<TradeLogItem[]>(restored?.items ?? []);
  const lastPageRef = useRef<number | null>(restored?.lastPageCount ?? null);
  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => { lastPageRef.current = lastPageCount; }, [lastPageCount]);

  /**
   * 1페이지를 받는다.
   *
   * `merge` 가 켜지면 **당겨서 새로고침**이다 — 1페이지만 다시 받되 [더 보기] 로 펼쳐 둔
   * 뒷페이지는 그대로 남긴다(합치는 규칙은 `refreshTradeLogs` 가 들고 있다).
   * 필터(기간·구분)가 바뀔 때는 `merge` 없이 불러 1페이지로 되돌아간다 — 다른 목록이니 옳다.
   */
  const load = useCallback(async (merge = false) => {
    setLoadError(false);
    setLoadFail('');
    setMoreError(null);
    setRefreshFail('');
    setDropped(0);
    try {
      const r = await api.getMyTradeLogs(
        days, event || undefined, TRADE_LOG_PAGE_SIZE, 0, search, tradeAssetParam(assetClass),
      );
      const m = refreshTradeLogs({
        prev: merge ? itemsRef.current : [],
        firstPage: r.data.items,
        prevLastPageCount: merge ? lastPageRef.current : null,
      });
      // 서버는 [자산군] 으로 좁히기 «전» 기준으로 준다 — 좁혔다고 되돌아갈 칩이 사라지면
      // 안 된다. 1페이지를 받는 이 자리에서만 받는다([더 보기] 뒤 페이지는 같은 값이다).
      setAssetClasses(r.data.asset_classes);
      // [구분] 도 같은 자리에서만 받는다 — 서버가 셀렉트 두 칸으로 좁히기 «전» 기준으로
      // 주므로, 좁혔다고 되돌아갈 칩이 사라지지 않는다.
      setEventTypes(r.data.events);
      setItems(m.items);
      setTotal(r.data.total);
      setLastPageCount(m.lastPageCount);
      // 1페이지부터 다시 받았다 — 쌓인 어긋남이 여기서 끊긴다. 종전과 같은 값이다.
      setServed(m.items.length);
      setDropped(m.dropped);
      // 나갔다 와도 이 자리로 돌아올 수 있게 들어 둔다(필터까지 함께).
      saveTradeLogView({ days, event, search, assetClass, items: m.items, total: r.data.total, lastPageCount: m.lastPageCount });
    } catch (e) {
      // ★읽던 줄은 지우지 않는다★ 이미 받아 둔 목록이 있는데 갱신만 막힌 것이라면,
      // 300건을 펼쳐 둔 고객에게서 그걸 빼앗을 이유가 없다. 대신 «언제 것인지» 를 말한다(§178).
      if (merge && itemsRef.current.length > 0) {
        setRefreshFail(tradeLogsFailNote(e));
      } else {
        // ★§178★ 매매 기록은 절대 지어내지 않는다 — 실패는 실패로 적는다.
        setItems([]);
        setTotal(null);
        setLastPageCount(null);
        setServed(0);
        setLoadError(true);
        setLoadFail(tradeLogsFailNote(e));
      }
    } finally {
      setLoading(false);
    }
  }, [days, event, search, assetClass]);

  /**
   * 다음 페이지 한 번. ★고객이 누를 때만 돌난다★ 자동 무한스크롤이 아니다
   * (저사양 기기·모바일 데이터 — 이 폴더가 계속 지켜 온 선택이다).
   * 실패해도 읽던 줄은 그대로 두고 사유만 목록 아래에 붙인다.
   */
  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const r = await api.getMyTradeLogs(
        days, event || undefined, TRADE_LOG_PAGE_SIZE, served, search, tradeAssetParam(assetClass),
      );
      // ★새 주문이 끼어들어도 같은 줄을 두 번 안 그린다★ offset 페이징의 겹침을 id 로 거른다.
      // 그리고 다음 `offset` 은 «거른 뒤 남은 줄 수»가 아니라 **서버가 준 줄의 끝자리**다
      // — 안 그러면 어긋남이 쌓여 눌러도 아무 일도 안 나는 [더 보기] 가 된다(`logsPaging`).
      const p = applyLogsPage({ prev: items, offset: served, incoming: r.data.items, merge: appendTradeLogs });
      setItems(p.items);
      setTotal(r.data.total);
      setLastPageCount(p.lastPageCount);
      setServed(p.served);
      // 펼친 뒷페이지까지 들어 둔다 — 나갔다 와도 300건 그대로다.
      saveTradeLogView({ days, event, search, assetClass, items: p.items, total: r.data.total, lastPageCount: p.lastPageCount });
    } catch (e) {
      setMoreError(e);
    } finally {
      setLoadingMore(false);
    }
  }, [days, event, search, assetClass, items, served, loadingMore]);

  // ★[자산군] 줄에 실제로 세울 칩★ 화면이 인자를 손으로 이어 붙이지 않는다 — 고른
  // 갈래를 남기는 일은 `tradeAssetFilters`, 줄을 그릴지는 이웃 [접속 기록] 과 **같은**
  // `accessFilterVisible` 이 든다(같은 규칙을 손으로 두 번 적으면 갈린다).
  const assetChips = tradeAssetFilters(assetClasses, assetClass);

  // ★[구분] 줄에 실제로 세울 칩★ 위 [자산군] 과 **같은 한 벌**이다 — 화면이 인자를 손으로
  // 이어 붙이지 않고, 줄을 그릴지도 같은 `accessFilterVisible` 이 든다(새 판정 0개).
  const eventChips = tradeEventFilters(eventTypes, event);

  // 0건 문구가 「기간을 넓혀 보세요」를 적어도 되는지 가를 잣대 — 지금 고른 날수와
  // **칩이 실제로 주는 상한**이다(`tradeDaysAtMax`).
  const tradeLogsPeriod = { days, maxDays: Math.max(...TRADE_LOG_DAY_OPTIONS) };

  // 되살린 목록이 있는 첫 조회만 «합치기»다 — 1페이지를 다시 받아 앞에 끼우고 뒷페이지는
  // 남긴다. 필터를 바꿔서 다시 도는 경우(`load` 가 새로 만들어진다)는 그대로 1페이지부터다.
  const seedRef = useRef(restored !== null);
  useEffect(() => {
    const merge = seedRef.current;
    seedRef.current = false;
    load(merge);
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
        <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>📒 매매일지</Text>
      <View style={{ width: 30 }} />
    </View>
  );

  if (loading) {
    return (
      <View style={styles.container}>
        {header}
        <View style={styles.skeletonList}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.skeletonRow}>
              <View style={styles.skeletonRowHead}>
                <Skeleton width={50} height={13} />
                <Skeleton width={70} height={13} />
              </View>
              <Skeleton width="90%" height={11} style={{ marginTop: Spacing.md }} />
              <Skeleton width="60%" height={11} style={{ marginTop: Spacing.sm }} />
            </View>
          ))}
        </View>
      </View>
    );
  }

  const more = tradeLogMoreView({
    shown: items.length,
    total,
    lastPageCount,
    loadingMore,
    error: moreError,
  });

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
      }
    >
      {header}

      <Text style={[styles.intro, { lineHeight: introLh }]}>
        전략이 낸 주문이 어떻게 됐는지 — 제출·체결·거절·실패와 그 사유가 남습니다.
        주문이 안 됐다면 [거절]·[실패] 줄의 사유를 먼저 확인하세요.
      </Text>

      <View style={styles.filterRow}>
        <Text style={styles.filterLabel}>기간:</Text>
        {TRADE_LOG_DAY_OPTIONS.map((d) => (
          <TouchableOpacity
            key={d}
            style={[styles.filterChip, days === d && styles.filterChipActive]}
            onPress={() => setDays(d)}
          >
            <Text style={[styles.filterChipText, days === d && styles.filterChipTextActive]}>
              {d}일
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* ★구분으로 좁히기★ 칩은 **내 기록에 있는 갈래만** 선다(`eventChips`) — 열넷을
          박아 두면 수동 주문만 내는 고객에게 **열**이 뜨고 고를 때마다 반드시 0건이다
          (§178 · 조각 ᵈʳᵛ-ᵗˡᵉᵛᵖʳᵉˢ¹). 폰은 접히는 칩 줄이라 그 열이 줄의 폭을 먹어
          한 번에 보이는 칩이 3~5개뿐이었다(`_measure_mobevbar.cjs`).
          이름표·차례는 `tradeLogView` 의 표가 그대로 쥔다(서버는 가나다순만 준다).
          ★좁힐 것이 하나뿐이면 줄 자체를 안 그린다★ 판정은 이웃 [자산군]·[접속 기록] 과
          같은 `accessFilterVisible` 이고, 좁혀 둔 회에는 되돌아갈 칩이 남는다. */}
      {accessFilterVisible(eventChips, event) ? (
        <View style={styles.filterRow}>
          <Text style={styles.filterLabel}>구분:</Text>
          {eventChips.map((f) => (
            <TouchableOpacity
              key={f.value || 'all'}
              style={[styles.filterChip, event === f.value && styles.filterChipActive]}
              onPress={() => setEvent(f.value)}
            >
              <Text style={[styles.filterChipText, event === f.value && styles.filterChipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {/* ★자산군으로 좁히기★ 서버가 `asset_class` 로 좁힌다. 칩은 **내 기록에 있는
          갈래만** 선다(`assetChips`) — 일곱을 박아 두면 코인만 돌리는 고객에게 여섯이
          뜨고 고를 때마다 반드시 0건이다(§178 · 조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ¹). 이름표·차례는
          `TRADE_ASSET_FILTERS` 표 그대로다(폰 칩이 여덟일 때 두 줄로 접히는 실측 수치는
          `tradeLogView` 의 주석에 있다 — 갈래가 줄면 그 접힘도 줄어든다).
          ★좁힐 것이 하나뿐이면 줄 자체를 안 그린다★ 판정은 이웃 [접속 기록] 과 같은
          `accessFilterVisible` 이고, 좁혀 둔 회에는 되돌아갈 칩이 남는다. */}
      {accessFilterVisible(assetChips, assetClass) ? (
        <View style={styles.filterRow}>
          <Text style={styles.filterLabel}>자산군:</Text>
          {assetChips.map((f) => (
            <TouchableOpacity
              key={f.value || 'all'}
              style={[styles.filterChip, assetClass === f.value && styles.filterChipActive]}
              onPress={() => setAssetClass(f.value)}
            >
              <Text style={[styles.filterChipText, assetClass === f.value && styles.filterChipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {/* ★종목으로 좁히기★ 서버가 코드·이름 부분일치로 좁힌다(`search`). 칠 때마다
          부르지 않고 [검색] 또는 키보드 검색키에서만 다시 조회한다 — 저사양 기기·모바일
          데이터. 비우고 [검색] 하면 원래 목록으로 돌아온다. */}
      <View style={styles.filterRow}>
        <Text style={styles.filterLabel}>종목:</Text>
        <TextInput
          style={styles.searchInput}
          value={searchInput}
          onChangeText={setSearchInput}
          onSubmitEditing={() => setSearch(searchInput.trim())}
          placeholder="종목명 또는 코드"
          placeholderTextColor={Colors.textMuted}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={40}
        />
        <TouchableOpacity
          style={styles.searchBtn}
          onPress={() => setSearch(searchInput.trim())}
        >
          <Text style={styles.searchBtnText}>검색</Text>
        </TouchableOpacity>
        {search ? (
          <TouchableOpacity
            style={styles.searchClearBtn}
            onPress={() => { setSearchInput(''); setSearch(''); }}
          >
            <Text style={styles.searchClearText}>해제</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* ★§178★ 조회가 실패했으면 건수를 세지 않는다 — `0` 은 '없다' 는 사실이다.
          더 있다는 말은 목록 끝의 [더 보기] 가 한다 — 여기서 또 말하지 않는다. */}
      <Text style={styles.countNote}>
        {loadError
          ? '⚠️ 조회가 실패해 건수를 셀 수 없습니다.'
          : total === null
            ? ''
            : `${items.length.toLocaleString()}건`}
      </Text>

      {/* ★읽던 목록을 지우지 않는 대신, 이게 «언제 것인지» 를 말한다(§178). */}
      {refreshFail ? (
        <Text style={[styles.staleNote, { lineHeight: staleLh }]}>
          ⚠️ 새로고침이 실패했습니다 — 아래는 이전에 받아 둔 목록입니다. {refreshFail}
        </Text>
      ) : null}
      {dropped > 0 ? (
        <Text style={[styles.staleNote, { lineHeight: staleLh }]}>
          기록이 많이 바뀌어 목록을 처음부터 다시 불러왔습니다 —
          펼쳐 두셨던 {dropped.toLocaleString()}건은 [더 보기] 로 다시 읽어 주세요.
        </Text>
      ) : null}

      {items.length === 0 ? (
        // ★0건의 «이유» 에 걸어 둔 것을 되읊는다(§178)★ 「코인 현물」만 골라 둔 것을 잊고
        //   ★「기간을 넓혀 보세요」는 넓힐 칩이 있을 때만 적는다★ 가장 긴 칩(`90일`)에 서서
        //   0건을 본 고객에게 그 말을 적으면 **없는 손잡이**를 찾게 만든다. 상한은 칩이 실제로
        //   주는 값에서 뽑는다(`Math.max` — 표 순서에 안 기댄다).
        //   0건을 보면 고객은 다시 '내 전략이 안 돌았다' 로 읽는다. 문장은 `tradeLogView`
        //   한 벌이 짓는다(시험이 못 박는다).
        <EmptyState
          icon={loadError ? 'cloud-offline-outline' : 'document-text-outline'}
          title={loadError ? TRADE_LOGS_FAIL_TITLE : tradeLogsEmptyState(search, assetClass, tradeLogsPeriod).title}
          description={loadError ? loadFail : tradeLogsEmptyState(search, assetClass, tradeLogsPeriod).description}
        />
      ) : (
        items.map((it) => {
          const tone = tradeEventTone(it.event);
          // ★그 줄을 «누가 냈는가»★ 「사유:」 줄의 머리에 경로 + **전략 이름**을 붙인다 —
          //   종전에는 폰에서 `source` 를 읽는 자리가 0곳이라 손으로 낸 주문과 전략이 낸
          //   주문을 가릴 수 없었고, 경로를 세운 뒤에도 「예약매매」가 **셋 중 어느 것인지**
          //   말하는 자리가 0곳이었다(`instance_name`). 이 자리를 고른 실측 근거는
          //   `tradeLogReasonLine`·`tradeLogInstanceName` 주석에 있다(머리 줄에 넣으면
          //   종목 이름이 잘리고, 계좌 줄에 넣으면 계좌번호가 먼저 사라진다).
          const reasonLine = tradeLogReasonLine(it);
          const qtyLine = tradeLogQtyPriceLine(it);
          // ★어느 시장 · 어느 계좌 줄인지★ 자산군을 계좌 줄의 머리에 붙인다 —
          //   `broker` 는 자산군과 1:1 이 아니라(`kis` 가 국내주식·국내선물옵션 둘 다)
          //   증권사 이름만으로는 그 줄이 어느 시장 것인지 정해지지 않는다.
          const accountLine = tradeLogMarketAccountLine(it);
          // ★이 줄이 매수인가 매도인가★ `event` 열넷 중 방향을 말하는 값은 0개라
          //   (`tradeEventLabel`) 이것이 없으면 폰에서는 산 것인지 판 것인지 볼 곳이
          //   한 군데도 없다. 값이 없는 회는 `null` 이라 알약을 안 세운다(§178).
          const side = tradeLogSideLabel(it.side);
          return (
            <View key={it.id} style={[styles.row, tone === 'bad' && styles.rowBad]}>
              <View style={styles.rowHead}>
                <Text style={[styles.rowEvent, { color: toneColor(it.event) }]}>
                  {tradeEventLabel(it.event)}
                </Text>
                <Text style={styles.rowSymbol} numberOfLines={1}>
                  {it.symbol_name || it.symbol || '-'}
                </Text>
                {/* ★KST 로 적는다★ 서버는 UTC 오프셋을 붙여 주는데 종전에는
                    ISO 문자열을 잘라 써서 아홉 시간 이른 시각을 그렸고, 그 다음에는
                    기기 시간대로 찍었다 — 접속 탭과 같은 한 벌을 쓴다(`serverLogTime`). */}
                <Text style={styles.rowTime}>{serverLogTime(it.created_at)}</Text>
              </View>
              <View style={styles.rowBody}>
                {/* ★어느 계좌 줄인지★ 계좌가 둘 이상인 고객은 이것이 없으면 국내 계좌의
                    거절을 코인 계좌 문제로 오해한다. 계좌번호는 서버가 마스킹한 값이다. */}
                {side || accountLine || it.is_mock ? (
                  <View style={styles.rowAccountRow}>
                    {side ? (
                      <Text
                        style={[
                          styles.sideBadge,
                          { color: sideColor(side.tone), borderColor: sideColor(side.tone) },
                        ]}
                        numberOfLines={1}
                      >
                        {side.label}
                      </Text>
                    ) : null}
                    {accountLine ? (
                      // ★한 줄에 안 가두는 이유★ 자산군이 앞에 붙어 길어졌다. 한 줄로
                      //   자르면 꼬리(=마스킹된 계좌번호)가 먼저 사라져, 계좌가 여럿인
                      //   고객이 「어느 계좌」를 다시 못 읽는다. 두 줄까지 접어 쓴다.
                      <Text style={styles.rowAccount} numberOfLines={2}>{accountLine}</Text>
                    ) : null}
                    {it.is_mock ? <Text style={styles.mockBadge}>모의</Text> : null}
                  </View>
                ) : null}
                {qtyLine ? <Text style={styles.rowDetail}>{qtyLine}</Text> : null}
                {/* ★§178★ 사유가 없으면 지어내지 않고 `-` 를 적는다. 경로가 없는
                    회는 머리를 아예 안 붙인다(단정하지 않는다). */}
                <Text style={[styles.rowReason, { lineHeight: reasonLh }, tone === 'bad' && { color: Colors.warning }]}>
                  {reasonLine}
                </Text>
                {it.order_no ? (
                  <Text style={styles.rowOrderNo}>주문번호: {it.order_no}</Text>
                ) : null}
              </View>
            </View>
          );
        })
      )}

      {/* 목록 끝의 [더 보기] — 종전에는 여기가 비어 있어 101번째 줄부터는
          어떤 길로도 못 봤다(조각 ㎐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ³ᵃ²). */}
      {more.stage === 'hidden' ? null : (
        <View style={styles.moreWrap}>
          {more.stage === 'loading' ? (
            <ActivityIndicator color={Colors.primary} />
          ) : more.stage === 'end' ? (
            <Text style={styles.moreEnd}>{more.label}</Text>
          ) : (
            <>
              {more.note ? (
                <Text style={[styles.moreNote, { lineHeight: moreLh }]}>{more.note}</Text>
              ) : null}
              <TouchableOpacity style={styles.moreBtn} activeOpacity={0.8} onPress={loadMore}>
                <Text style={styles.moreBtnText}>{more.label}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: 12, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: Colors.borderDark,
  },
  backBtn: { width: 30 },
  headerTitle: {
    flex: 1, textAlign: 'center',
    color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold,
  },
  // ★`lineHeight` 는 여기 적지 않는다★ 밑수는 `TRADE_LOGS_NOTE_LINE_HEIGHTS.intro` 한 곳에 있고,
  //   화면이 `scaledLineHeight(..., fontScale)` 로 먹인다.
  intro: { color: Colors.textMuted, fontSize: FontSize.sm, padding: Spacing.lg },

  filterRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: Spacing.lg, paddingBottom: 8, flexWrap: 'wrap',
  },
  filterLabel: { color: Colors.textMuted, fontSize: FontSize.xs, marginRight: 4 },
  filterChip: {
    paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: Colors.inputBg, borderRadius: Radius.pill,
  },
  filterChipActive: { backgroundColor: Colors.primary },
  filterChipText: { color: Colors.textMuted, fontSize: FontSize.xs },
  filterChipTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.semibold },

  searchInput: {
    flex: 1, minWidth: 120,
    paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: Colors.inputBg, borderRadius: Radius.pill,
    color: Colors.textPrimary, fontSize: FontSize.xs,
  },
  searchBtn: {
    paddingHorizontal: 12, paddingVertical: 5,
    backgroundColor: Colors.primary, borderRadius: Radius.pill,
  },
  searchBtnText: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  searchClearBtn: {
    paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: Colors.inputBg, borderRadius: Radius.pill,
  },
  searchClearText: { color: Colors.textMuted, fontSize: FontSize.xs },

  staleNote: {
    color: Colors.warning,
    fontSize: FontSize.xs,
    // ★`lineHeight` 는 `TRADE_LOGS_NOTE_LINE_HEIGHTS.staleNote` 한 곳에 있다.
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  countNote: {
    paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm,
    color: Colors.textMuted, fontSize: FontSize.xs,
  },

  row: {
    marginHorizontal: Spacing.lg, marginBottom: 8,
    padding: 12, backgroundColor: Colors.surface, borderRadius: Radius.sm,
  },
  rowBad: { borderLeftWidth: 3, borderLeftColor: Colors.warning },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowEvent: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, width: 74 },
  rowSymbol: { flex: 1, color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  rowTime: { color: Colors.textMuted, fontSize: FontSize.xs },
  rowBody: { marginTop: 6, gap: 3 },
  rowAccountRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowAccount: { flexShrink: 1, color: Colors.textMuted, fontSize: FontSize.xs },
  // 방향 알약 — 「모의」 알약과 같은 모양·크기이고 색만 갈린다(테두리형이라
  // 라이트 테마에서도 배경 대비에 기대지 않는다). 글자가 커져도 두 글자라 안 깨진다.
  sideBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6, paddingVertical: 1,
    borderRadius: Radius.pill,
    borderWidth: 1,
    fontSize: FontSize.xs, fontWeight: FontWeight.bold,
  },
  mockBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6, paddingVertical: 1,
    borderRadius: Radius.pill,
    backgroundColor: Colors.inputBg,
    color: Colors.textMuted, fontSize: FontSize.xs,
  },
  rowDetail: { color: Colors.textSecondary, fontSize: FontSize.xs },
  // ★`lineHeight` 는 `TRADE_LOGS_NOTE_LINE_HEIGHTS.rowReason` 한 곳에 있다.
  rowReason: { color: Colors.textSecondary, fontSize: FontSize.xs },
  rowOrderNo: { color: Colors.textMuted, fontSize: FontSize.xs },

  // 목록 끝의 [더 보기] 한 벌 — 형제 화면 `community.tsx` 와 같은 꼴이다.
  moreWrap: { alignItems: 'center', paddingTop: 6, paddingBottom: 8, gap: 8 },
  moreBtn: {
    paddingHorizontal: 20, paddingVertical: 11, borderRadius: Radius.pill,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
  },
  moreBtnText: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  moreEnd: { color: Colors.textMuted, fontSize: FontSize.xs },
  moreNote: {
    // ★`lineHeight` 는 `TRADE_LOGS_NOTE_LINE_HEIGHTS.moreNote` 한 곳에 있다.
    color: Colors.loss, fontSize: FontSize.xs,
    textAlign: 'center', paddingHorizontal: Spacing.md,
  },

  skeletonList: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
  skeletonRow: {
    marginBottom: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  skeletonRowHead: { flexDirection: 'row', justifyContent: 'space-between' },
});
