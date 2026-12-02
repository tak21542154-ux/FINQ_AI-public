// 시세 화면 — 기존 ALPHA-LABEL 정밀 재현
// 상단: 종목 + 현재가 + 변동, 우측: 주문/전략 빨간 테두리 버튼
// 좌측: 보유/전략 토글
// 4개 서브탭: 호가 / 차트 / 이슈 / 메모
//
// ★ 실데이터 정책 (v21): 시세/호가/캔들/뉴스 전부 백엔드 실데이터.
//   랜덤워크·가짜 호가·데모 캔들 제거 — 연결 실패 시 빈상태 + 재시도 (가짜 폴백 금지).

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { scaledLineHeight } from '../../src/lib/scaledLineHeight';
import { SESSION_CAVEAT_LINE_HEIGHTS } from '../../src/lib/sessionCaveatLineHeight';
import { MARKET_FAIL_NOTE_LINE_HEIGHTS } from '../../src/lib/marketFailNoteLineHeights';
import { MARKET_ISSUE_LINE_HEIGHTS } from '../../src/lib/marketIssueLineHeights';
import { useIsFocused } from '@react-navigation/native';
import { router } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius, Elevation } from '@/constants/colors';
import { Card, Badge } from '@/src/ui';
import OrderBookView from '../../src/ui/OrderBookView';
import CandleChart, { type Candle } from '../../src/ui/CandleChart';
import StockSearchModal from '../../src/ui/StockSearchModal';
import AIStockAnalysisModal from '../../src/ui/AIStockAnalysisModal';
import { useSelectedStock, type SelectedAssetClass } from '../../src/store/selected';
import { marketStrategyNav } from '../../src/lib/marketStrategyRoute';
import { marketBackVisible } from '../../src/lib/marketBackAction';
import { toggleWatchlistResult, isInWatchlistResult } from '../../src/store/watchlist';
import { starIconName, starFailNote, type StarState } from '../../src/lib/watchlistStarNote';
import { useLiveQuote } from '../../src/hooks/useLivePrice';
import { useTabRefresh } from '../../src/hooks/useTabRefresh';
import { orderbookEmptyHint } from '../../src/lib/orderbookFailNote';
import { DEFAULT_QUOTE_FAIL_HINT } from '../../src/lib/quoteFailNote';
import {
  chartFailNote,
  chartEmptyMeaning,
  chartNoSourceHint,
  CHART_FAIL_TITLE,
  CHART_NO_SOURCE_TITLE,
  type ChartAsset,
} from '../../src/lib/chartFailNote';
import {
  issueFailHint,
  issueSectionNote,
  NEWS_ROUTE,
  DISCLOSURE_ROUTE,
} from '../../src/lib/issueFailNote';
import FlashText from '../../src/ui/FlashText';
import { coinPriceCurrency, formatCoinPriceIn } from '../../src/lib/coinPriceText';
import { globalWatchSymbol } from '../../src/lib/globalWatchQuote';
import { getRememberedVenue } from '../../src/lib/coinBalanceVenueMemory';
import { cryptoKrQuotePath, cryptoKrVenueChanged } from '../../src/lib/cryptoKrVenue';
import { formatVolumeText, volumeMetricLabel } from '../../src/lib/volumeText';
import api, { fetchMarketSession, type MyPaperMarketSession } from '../../src/api/client';
import { assetClassLabel } from '../../src/lib/assetClassLabel';
import {
  sessionMarketFor,
  closedPriceBadgeLabel,
  closedSessionBadgeLabel,
  closedOrderbookNotice,
  sessionCaveatNote,
} from '../../src/lib/marketSessionView';
import { useFocusInterval } from '../../src/hooks/useFocusInterval';

type SubTab = 'orderbook' | 'chart' | 'issue' | 'memo';


// ── 공통 포맷 헬퍼 ──────────────────────────────────────────────────────────
function fmtTime(d: Date | null): string {
  if (!d) return '-';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// ── 빈상태 / 로딩 공통 컴포넌트 (가짜 데이터 대신 정직한 상태 표시) ─────────
function CenterLoading() {
  return (
    <View style={styles.placeholder}>
      <ActivityIndicator color={Colors.textMuted} />
      <Text style={styles.placeholderHint}>실시세 불러오는 중…</Text>
    </View>
  );
}

function EmptyState({
  icon,
  title,
  hint,
  onRetry,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  hint?: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.placeholder}>
      <Ionicons name={icon} size={34} color={Colors.textMuted} />
      <Text style={styles.placeholderText}>{title}</Text>
      {!!hint && <Text style={styles.placeholderHint}>{hint}</Text>}
      {onRetry && (
        <TouchableOpacity style={styles.retryBtn} onPress={onRetry} activeOpacity={0.7}>
          <Ionicons name="refresh" size={14} color={Colors.textPrimary} />
          <Text style={styles.retryBtnText}>재시도</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// ── 차트 서브탭 — 백엔드 실캔들 (국내·해외주식 FDR / 코인은 고객의 거래소) ──
// 국내주식 : /api/market/chart/{code}?period=…  (일봉)
// 해외주식 : 같은 엔드포인트. FDR 이 티커(AAPL·TSLA…)를 그대로 받는다.
//            소수점이 값의 일부라 백엔드가 1,000 미만은 소수 둘째 자리까지 준다.
// 코인 KR  : crypto candles 라우트 (분/시/일/주봉). 거래소는 기억해 둔 곳을 싣는다 —
//            경로는 `cryptoKrQuotePath` 한 벌이 짓는다(시세·호가와 같은 곳).
// 그 외    : 실데이터 소스 없음 → '차트 준비 중' 빈상태 (합성 금지)

const STOCK_TFS = [
  { label: '1주', period: '1W' },
  { label: '1개월', period: '1M' },
  { label: '3개월', period: '3M' },
  { label: '1년', period: '1Y' },
] as const;

const CRYPTO_TFS = [
  { label: '1분', interval: '1m' },
  { label: '5분', interval: '5m' },
  { label: '15분', interval: '15m' },
  { label: '1시간', interval: '1h' },
  { label: '4시간', interval: '4h' },
  { label: '일', interval: '1d' },
  { label: '주', interval: '1w' },
] as const;

interface StockChartRow { date: string; open: number; high: number; low: number; close: number; volume: number }
interface CoinCandleRow { timestamp: string; open: number; high: number; low: number; close: number; volume: number }

function ChartSubtab(
  // `reloadKey` — 상단줄 [새로고침] 이 바뀔 때마다 이 서브탭도 캔들을 다시 받는다
  //   (조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²². 안 넘기면 종전 그대로 — 아래 deps 에서 `undefined` 고정).
  //   ★`key` 를 흔들지 않는다★ 그러면 고객이 골라 둔 주기(`tfIdx`)가 「1분」으로
  //   되돌아간다 — 새로고침이 고객의 선택을 지우면 안 된다.
  { code, assetClass, reloadKey }:
  { code: string; assetClass: SelectedAssetClass; reloadKey?: number },
) {
  const [tfIdx, setTfIdx] = useState(0);
  // `no_source` = 조회는 200 인데 0줄인 회차. 코인 캔들 라우트는 실패를 200+`[]` 로
  //   덮으므로(BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹‴) 「없다」가 아니라 「못 받았다」다.
  const [state, setState] = useState<'loading' | 'ready' | 'empty' | 'no_source' | 'error'>('loading');
  const [candles, setCandles] = useState<Candle[]>([]);
  // ★사유를 버리지 않는다(조각 ㊳⁹)★ 종전에는 `catch {` 가 예외를 인자로 받지도
  //   않아, 세션 만료·서버 detail·콜드스타트가 전부 「차트 데이터를 불러오지
  //   못했습니다」 한 줄로 뭉개졌다. 세션이 끊긴 고객은 재시도만 반복하게 됐다(§178).
  const [failErr, setFailErr] = useState<unknown>(null);
  const [retryKey, setRetryKey] = useState(0);
  // 지금 그려 둔 캔들이 «어느 거래소»에 물어본 것인가. `undefined` = 아직 안 받았다.
  //   (코인 홈에서 거래소를 바꾸고 돌아온 회차를 아래 포커스 이펙트가 이것으로 가른다.)
  const loadedVenueRef = useRef<string | null | undefined>(undefined);
  const isFocused = useIsFocused();

  const supported = assetClass === 'stock' || assetClass === 'us_stock' || assetClass === 'crypto';
  const tfs = assetClass === 'crypto' ? CRYPTO_TFS : STOCK_TFS;

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    setState('loading');
    setFailErr(null);   // 지난 실패 사유를 새 조회 위에 남기지 않는다

    const load = async () => {
      try {
        let rows: Candle[] = [];
        if (assetClass !== 'crypto') {
          const period = STOCK_TFS[Math.min(tfIdx, STOCK_TFS.length - 1)].period;
          const data = (await api.getChart(code, period)).data as StockChartRow[];
          rows = (data ?? []).map((c) => ({
            time: c.date?.slice(5).replace('-', '/') ?? '',
            open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume,
          }));
        } else {
          const tf = CRYPTO_TFS[Math.min(tfIdx, CRYPTO_TFS.length - 1)];
          // ★캔들도 «고객의 거래소»에 묻는다(조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹⁗ᵇ)★ 종전에는
          //   `exchange` 를 안 실어 백엔드 기본값(`upbit`)으로 갔다. 그런데 바로 위
          //   현재가·호가는 `cryptoKrQuotePath` 로 고객의 거래소를 싣고, 헤더 배지는
          //   그 이름을 「출처 빗썸」이라고 적는다 — 그 배지 아래에서 업비트 캔들이
          //   그려지고 있었다(§178). 경로를 짓는 일은 그 한 벌이 그대로 한다.
          //   기억이 없으면 아무것도 안 싣는다 = 종전 동작.
          const venue = await getRememberedVenue();
          loadedVenueRef.current = venue;
          const data = (await api.get<CoinCandleRow[]>(cryptoKrQuotePath(
            `/api/crypto/candles/${code}?interval=${tf.interval}&count=100`,
            venue,
          ))).data;
          const isIntraday = tf.interval.endsWith('m') || tf.interval.endsWith('h');
          rows = (data ?? []).map((c) => ({
            time: isIntraday
              ? (c.timestamp ?? '').slice(11, 16)
              : (c.timestamp ?? '').slice(5, 10).replace('-', '/'),
            open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume,
          }));
        }
        if (cancelled) return;
        setCandles(rows);
        if (rows.length > 0) {
          setState('ready');
        } else {
          // 0줄의 뜻은 자산군마다 다르다 — 판정은 순수 함수 한 벌이 한다.
          setState(chartEmptyMeaning(assetClass === 'crypto' ? 'crypto' : 'stock') === 'no_source'
            ? 'no_source'
            : 'empty');
        }
      } catch (err) {
        if (cancelled) return;
        setFailErr(err);
        setState('error');
      }
    };
    load();
    return () => { cancelled = true; };
  }, [code, assetClass, tfIdx, supported, retryKey, reloadKey]);

  // ── 거래소를 바꾸고 돌아오면 차트도 따라간다(조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹⁗ᵇ¹) ──
  //
  // ★왜 위 이펙트로는 안 되는가★ deps 에 포커스가 없다. 탭 내비게이터는 다른 탭으로
  //   옮겨도 이 화면을 언마운트하지 않으므로, 고객이 코인 홈에서 빗썸→코인원으로
  //   바꾸고 돌아오면 현재가·호가·배지는 코인원인데(`useLivePrice` 는 포커스마다 기억을
  //   새로 읽는다) **차트만 옛 거래소**였다. 주기 버튼을 누르거나 종목을 바꿔야 낫는데
  //   고객은 그 사실을 알 길이 없다 — 한 화면이 두 거래소를 말한다(§178).
  //
  // ★포커스마다 무조건 다시 부르지 않는다★ 기기 저장을 한 번 읽고, 판정은 순수 함수
  //   한 벌(`cryptoKrVenueChanged`)이 한다. 바뀌지 않았으면 조회가 0건이다 —
  //   저사양 폰에서 탭을 오갈 때마다 캔들 100봉을 다시 받게 두지 않는다.
  useEffect(() => {
    if (!isFocused || assetClass !== 'crypto') return;
    let cancelled = false;
    void (async () => {
      const venue = await getRememberedVenue();
      if (cancelled) return;
      if (cryptoKrVenueChanged(loadedVenueRef.current, venue)) setRetryKey((k) => k + 1);
    })();
    return () => { cancelled = true; };
  }, [isFocused, assetClass]);

  // 실패 화면에 적을 사유 — 자산군 셋이 라우트 둘로 갈리므로 어디가 막혔는지도 남긴다.
  // (`supported` 인 자산군은 셋뿐이고 주식 둘은 같은 라우트다.)
  const chartAsset: ChartAsset = assetClass === 'crypto'
    ? 'crypto'
    : assetClass === 'us_stock' ? 'us_stock' : 'stock';
  const failNote = state === 'error'
    ? chartFailNote(chartAsset, code, assetClassLabel(assetClass), failErr)
    : null;
  // 200 인데 0줄인 회차의 사유 줄 — 예외가 없으므로 `failErr` 로는 한 마디도 못 짓는다.
  const noSourceNote = state === 'no_source'
    ? chartNoSourceHint(chartAsset, code, assetClassLabel(assetClass))
    : null;

  // 실캔들 소스가 없는 자산군 — 억지로 만들지 않는다
  if (!supported) {
    return (
      <EmptyState
        icon="bar-chart-outline"
        title="차트 준비 중"
        hint={`${assetClassLabel(assetClass)} 차트 데이터는 준비 중입니다.`}
      />
    );
  }

  return (
    <ScrollView style={{ flex: 1 }}>
      <View style={styles.tfBar}>
        {tfs.map((t, i) => (
          <TouchableOpacity
            key={t.label}
            style={[styles.tfBtn, tfIdx === i && styles.tfBtnActive]}
            onPress={() => setTfIdx(i)}
          >
            <Text style={[styles.tfText, tfIdx === i && styles.tfTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {state === 'loading' && (
        <View style={styles.chartStateBox}>
          <ActivityIndicator color={Colors.textMuted} />
          <Text style={styles.placeholderHint}>차트 데이터 불러오는 중…</Text>
        </View>
      )}
      {state === 'error' && (
        <View style={styles.chartStateBox}>
          <Ionicons name="cloud-offline-outline" size={30} color={Colors.textMuted} />
          <Text style={styles.placeholderHint}>{CHART_FAIL_TITLE}</Text>
          {/* 사유를 한 마디도 못 얻었으면 `null` — 그때는 화면이 종전 그대로다. */}
          {!!failNote && <Text style={styles.chartFailNote}>{failNote}</Text>}
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => setRetryKey((k) => k + 1)}
            activeOpacity={0.7}
          >
            <Ionicons name="refresh" size={14} color={Colors.textPrimary} />
            <Text style={styles.retryBtnText}>재시도</Text>
          </TouchableOpacity>
        </View>
      )}
      {state === 'no_source' && (
        <View style={styles.chartStateBox}>
          <Ionicons name="cloud-offline-outline" size={30} color={Colors.textMuted} />
          <Text style={styles.placeholderHint}>{CHART_NO_SOURCE_TITLE}</Text>
          {!!noSourceNote && <Text style={styles.chartFailNote}>{noSourceNote}</Text>}
          {/* 종전 `empty` 빈상태에는 이 버튼이 없어, 거래소가 잠깐 막힌 고객은
              되돌아올 길이 아예 없었다. 실패로 가른 이상 다시 물을 수 있어야 한다. */}
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => setRetryKey((k) => k + 1)}
            activeOpacity={0.7}
          >
            <Ionicons name="refresh" size={14} color={Colors.textPrimary} />
            <Text style={styles.retryBtnText}>재시도</Text>
          </TouchableOpacity>
        </View>
      )}
      {state === 'empty' && (
        <View style={styles.chartStateBox}>
          <Ionicons name="bar-chart-outline" size={30} color={Colors.textMuted} />
          <Text style={styles.placeholderHint}>차트 데이터가 없습니다.</Text>
        </View>
      )}
      {state === 'ready' && (
        <View style={{ paddingHorizontal: 8 }}>
          <CandleChart data={candles} />
        </View>
      )}
    </ScrollView>
  );
}

// ── 이슈 서브탭 — 백엔드 실데이터 (/api/market/news/{code} · /api/market/disclosures/{code}) ──
// ★`/api/market/news/{code}` 응답 꼴★ — 백엔드 `StockNewsItem`
// (`app/schemas/schemas.py:442`)이다. `id` 가 없다(DB 행이 아니라 그 자리에서
// 파싱한 것이다) · `datetime` 은 **이미 사람이 읽는 글자**("YYYY-MM-DD HH:MM",
// 파싱 실패 시 원문 그대로)라 다시 포맷하지 않는다 — `new Date()` 에 넣으면
// 원문 꼴인 회가 `-` 로 지워진다(PC 한 벌도 그대로 적는다 ·
// `alpha-desktop/.../FinancePanel.tsx:533`).
interface NewsRow {
  title: string; datetime: string; source: string; url: string;
}
// ★`/api/market/disclosures/{code}` 응답 꼴★ — 백엔드 `StockDisclosureItem`
// (`app/schemas/schemas.py:450`)이다. 뉴스와 같은 까닭으로 `id` 가 없고(DB 행이
// 아니라 그 자리에서 받은 것이다) · `date` 는 **이미 사람이 읽는 글자**
// ("YYYY-MM-DD", 형식이 다르면 원문 그대로)라 다시 포맷하지 않는다.
// ★시각 칸은 출처에 있어도 싣지 않는다★ — KST/UTC 를 재지 못해 백엔드가
// 일부러 날짜만 내보낸다(§178 · `market.py` `get_stock_disclosures` 머리말).
interface DiscRow {
  title: string; date: string; source: string; url: string;
}

function IssueSubtab(
  // `reloadKey` — 상단줄 [새로고침] 이 뉴스·공시도 같이 다시 받게 한다(ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²).
  { code, assetClass, reloadKey }:
  { code: string; assetClass: SelectedAssetClass; reloadKey?: number },
) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [news, setNews] = useState<NewsRow[]>([]);
  const [disc, setDisc] = useState<DiscRow[]>([]);
  // ★예외를 버리지 않는다★ 예전에는 두 요청 모두 `.catch(() => null)` 이라
  // 사유가 화면에 닿지 못했고, 한쪽만 실패하면 그 실패가 아예 사라져 고객이
  // '없다' 로 읽었다(§178). 이제 던져진 값을 그대로 들고 온다.
  const [newsErr, setNewsErr] = useState<unknown>(null);
  const [discErr, setDiscErr] = useState<unknown>(null);
  const [retryKey, setRetryKey] = useState(0);
  // 막힌 사유 줄의 줄 높이를 큰글씨 배율만큼 같이 키운다(`lib/marketFailNoteLineHeights`).
  const { fontScale } = useWindowDimensions();

  useEffect(() => {
    if (assetClass !== 'stock') return;
    let cancelled = false;
    setState('loading');
    // 실패를 값으로 담는다 — `null` 하나로 '없음' 과 '못 물어봄' 을 겸하면
    // 둘을 다시 가를 수 없다.
    const settle = <T,>(p: Promise<T>) =>
      p.then((data) => ({ data, err: null as unknown })).catch((err: unknown) => ({ data: null, err }));
    Promise.all([
      settle(api.get<NewsRow[]>(`/api/market/news/${encodeURIComponent(code)}?limit=20`).then((r) => r.data)),
      settle(api.get<DiscRow[]>(`/api/market/disclosures/${encodeURIComponent(code)}?limit=20`).then((r) => r.data)),
    ]).then(([n, d]) => {
      if (cancelled) return;
      setNewsErr(n.err);
      setDiscErr(d.err);
      if (n.data === null && d.data === null) {
        setState('error');
        return;
      }
      setNews(n.data ?? []);
      setDisc(d.data ?? []);
      setState('ready');
    });
    return () => { cancelled = true; };
  }, [code, assetClass, retryKey, reloadKey]);

  // 국내주식 외 자산군은 뉴스/공시 소스 미구축 — 빈상태
  if (assetClass !== 'stock') {
    return (
      <EmptyState
        icon="newspaper-outline"
        title="뉴스·공시 준비 중"
        hint={`${assetClassLabel(assetClass)} 뉴스는 준비 중입니다.`}
      />
    );
  }

  if (state === 'loading') return <CenterLoading />;
  if (state === 'error') {
    return (
      <EmptyState
        icon="cloud-offline-outline"
        title="뉴스·공시 연결 실패"
        hint={issueFailHint(newsErr, discErr)}
        onRetry={() => setRetryKey((k) => k + 1)}
      />
    );
  }
  if (!newsErr && !discErr && news.length === 0 && disc.length === 0) {
    return (
      <EmptyState
        icon="newspaper-outline"
        title="뉴스·공시 데이터가 없습니다"
        hint="수집된 뉴스/공시가 아직 없습니다."
        onRetry={() => setRetryKey((k) => k + 1)}
      />
    );
  }

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: Spacing.xl, paddingBottom: 30, gap: Spacing.xl }}
    >
      {/* ★한쪽만 막힌 경우★ 예전에는 그 섹션이 통째로 안 그려져 '없음' 으로
          읽혔다. 이제 그 자리에 왜 못 받았는지를 적는다. 반대쪽이 멀쩡하면
          그 값은 그대로 보인다 — 한 쪽 실패로 화면 전체를 지우지 않는다. */}
      {!!newsErr && (
        <View>
          <Text style={styles.issueSectionTitle}>최근 뉴스</Text>
          <Card>
            <Text style={[styles.issueFailNote, { lineHeight: scaledLineHeight(MARKET_FAIL_NOTE_LINE_HEIGHTS.issueFailNote, fontScale) }]}>{issueSectionNote(NEWS_ROUTE, newsErr)}</Text>
          </Card>
        </View>
      )}
      {/* ★빈 갈래가 ⟪반대쪽 실패⟫ 에 매달려 있던 것을 끊었다(2026-10-17)★
          종전 조건은 `&& !!discErr` 였다 — 둘 다 0건인 회는 위 빈상태가 받으니
          그때만 필요했던 조건이다. 뉴스가 실데이터로 차기 시작하면서
          ⟪한쪽만 0건⟫ 인 회가 생기고, 그 회에 섹션이 ★통째로 0픽셀★ 이 되어
          고객이 ⟪묻지도 않았다⟫ 와 ⟪정말 없다⟫ 를 가를 길이 없어진다(§178). */}
      {!newsErr && news.length === 0 && (
        <View>
          <Text style={styles.issueSectionTitle}>최근 뉴스</Text>
          <Card>
            <Text style={[styles.issueFailNote, { lineHeight: scaledLineHeight(MARKET_FAIL_NOTE_LINE_HEIGHTS.issueFailNote, fontScale) }]}>수집된 뉴스가 아직 없습니다.</Text>
          </Card>
        </View>
      )}
      {news.length > 0 && (
        <View>
          <Text style={styles.issueSectionTitle}>최근 뉴스</Text>
          <Card padding={false}>
            {news.map((n, i) => (
              <View key={`${i}:${n.url}`} style={[styles.issueItem, i === news.length - 1 && styles.issueItemLast]}>
                <Text style={[styles.issueTitle, { lineHeight: scaledLineHeight(MARKET_ISSUE_LINE_HEIGHTS.issueTitle, fontScale) }]} numberOfLines={2}>{n.title}</Text>
                <View style={styles.issueRow}>
                  <Text style={styles.issueSource}>{n.source}</Text>
                  <Text style={styles.issueTime}>{n.datetime}</Text>
                </View>
              </View>
            ))}
          </Card>
        </View>
      )}
      {!!discErr && (
        <View>
          <Text style={styles.issueSectionTitle}>공시</Text>
          <Card>
            <Text style={[styles.issueFailNote, { lineHeight: scaledLineHeight(MARKET_FAIL_NOTE_LINE_HEIGHTS.issueFailNote, fontScale) }]}>{issueSectionNote(DISCLOSURE_ROUTE, discErr)}</Text>
          </Card>
        </View>
      )}
      {!discErr && disc.length === 0 && (
        <View>
          <Text style={styles.issueSectionTitle}>공시</Text>
          <Card>
            <Text style={[styles.issueFailNote, { lineHeight: scaledLineHeight(MARKET_FAIL_NOTE_LINE_HEIGHTS.issueFailNote, fontScale) }]}>수집된 공시가 아직 없습니다.</Text>
          </Card>
        </View>
      )}
      {disc.length > 0 && (
        <View>
          <Text style={styles.issueSectionTitle}>공시</Text>
          <Card padding={false}>
            {disc.map((d, i) => (
              <View key={`${i}:${d.url}`} style={[styles.issueItem, i === disc.length - 1 && styles.issueItemLast]}>
                <View style={styles.disclosureHead}>
                  <Badge label={d.source || '공시'} tone="brand" size="sm" />
                  <Text style={styles.issueTime}>{d.date}</Text>
                </View>
                <Text style={[styles.issueTitle, { lineHeight: scaledLineHeight(MARKET_ISSUE_LINE_HEIGHTS.issueTitle, fontScale) }]} numberOfLines={2}>{d.title}</Text>
              </View>
            ))}
          </Card>
        </View>
      )}
      {/* 한쪽이 막혔으면 다시 물어볼 수 있어야 한다 — 실패 빈상태에만 있던 버튼이다. */}
      {(!!newsErr || !!discErr) && (
        <TouchableOpacity
          style={[styles.retryBtn, { alignSelf: 'center' }]}
          onPress={() => setRetryKey((k) => k + 1)}
          activeOpacity={0.7}
        >
          <Ionicons name="refresh" size={14} color={Colors.textPrimary} />
          <Text style={styles.retryBtnText}>재시도</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

// ── 메인 화면 ───────────────────────────────────────────────────────────────
export default function MarketScreen() {
  // 큰글씨 고객의 세션 단서 줄 높이를 배율만큼 같이 키운다(`lib/sessionCaveatLineHeight`).
  const { fontScale } = useWindowDimensions();
  const { stock } = useSelectedStock();
  const assetClass: SelectedAssetClass = stock.assetClass ?? 'stock';
  // 실시세 폴링 (7초) — 자산군별 백엔드 실데이터. 실패 시 error 상태만 (가짜 폴백 없음)
  const quote = useLiveQuote();
  const [tab, setTab] = useState<SubTab>('orderbook');
  // 아래 `onRefresh` 가 올릴 때마다 차트·이슈 서브탭이 자기 조회를 다시 한다.
  const [reloadKey, setReloadKey] = useState(0);
  const [showSearch, setShowSearch] = useState(false);
  // 별표는 셋이다 — 담김 / 안 담김 / **모름**(폰 저장소를 못 읽었다).
  // 종전에는 읽기 실패가 `false` 로 내려와 담아 둔 종목이 꺼진 별로 그려졌고,
  // 그 상태에서 누르면 목록 전체가 덮여 사라졌다(조각 ㊳⁗).
  const [starred, setStarred] = useState<StarState>(null);
  const [starNote, setStarNote] = useState<string | null>(null);
  // 🤖 AI 종합분석 — PC `StockInfoBar.tsx` 와 짝이 되는 진입점(폰 1차 조각).
  const [aiOpen, setAiOpen] = useState(false);
  // ★ⓒ 글로벌(USDT) 코인 ccxt 심볼 배선★ 안 실으면 백엔드 `_is_global` 이 거짓이 되어
  //   조용히 업비트 KRW 마켓으로 접는다(`build_source_market` 폴백) — 관심종목 탭의
  //   `globalWatchSymbol` 과 같은 판정을 그대로 쓴다(시세 탭·관심종목·AI분석이 같은 심볼).
  const aiSymbol = assetClass === 'spot' || assetClass === 'futures'
    ? globalWatchSymbol(assetClass, stock.code)
    : null;

  // ── 장 상태 ────────────────────────────────────────────────────────────
  // ★화면이 「장이 끝났다」를 말할 수 있게 하는 유일한 근거★ 요일·시각으로 다시
  //   계산하지 않는다(그러면 평일 공휴일에 「장중」이라고 적는다). 24시간 자산군은
  //   물어보지도 않는다 — `sessionMarketFor` 가 null 을 낸다.
  //   못 받으면 null 그대로 두고 **종전 화면 그대로** 그린다(§178: 모르면 말하지 않는다).
  const [session, setSession] = useState<MyPaperMarketSession | null>(null);
  const sessionMarket = sessionMarketFor(assetClass);
  const loadSession = React.useCallback(() => {
    if (!sessionMarket) { setSession(null); return; }
    let alive = true;
    fetchMarketSession(sessionMarket).then((s) => { if (alive) setSession(s); });
    return () => { alive = false; };
  }, [sessionMarket]);
  React.useEffect(() => {
    setSession(null);   // 자산군이 바뀌면 이전 시장의 판정을 그대로 쓰지 않는다
    return loadSession();
  }, [loadSession]);
  // 개폐장은 하루 두 번이라 촘촘히 볼 이유가 없다. 화면을 떠나면 멈춘다.
  useFocusInterval(loadSession, 60_000);

  /* ★상단줄 [새로고침] 이 이 탭에서도 «실제로» 돈다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²² ★
     ★고객이 겪던 일★ 이 화면에는 다시 불러올 손잡이가 **0개**였다(당겨서-새로고침도
     없고, 상단줄 아이콘은 걸린 자리가 없어 회색으로 잠겨 있었다 — `ᵈʳᵛ-ʰᵈʳˢᵘᵖ²`).
     현재가 7초·개폐장 60초 폴링은 **화면이 깨어 있는 동안만** 돌고, 캔들·뉴스·공시는
     주기 폴링이 아예 없다. 그래서 코인 캔들이 한 번 실패로 굳으면 고객이 할 수 있는
     일은 **종목을 바꿨다 되돌아오거나 주기 버튼을 누르는 것**뿐이었다.
     ★새 조회를 0개 지었다★ 부르는 것은 이 화면이 **이미 가진** 셋이다 —
     `quote.refresh`(현재가·10호가 · 종전에는 「시세 연결 실패」 회에만 [재시도] 칩으로
     닿을 수 있었다) · `loadSession`(장 상태) · `reloadKey`(차트·이슈 서브탭). */
  const onRefresh = React.useCallback(() => {
    quote.refresh();
    loadSession();           // 정리 함수는 쓰지 않는다 — 이 한 번은 끝까지 간다
    setReloadKey((k) => k + 1);
  }, [quote.refresh, loadSession]);
  useTabRefresh(onRefresh);

  const closedPriceBadge = closedPriceBadgeLabel(session, fmtTime(quote.updatedAt));
  const closedSessionBadge = closedSessionBadgeLabel(session);
  const orderbookHint = orderbookEmptyHint(assetClass, quote.orderbookNote, quote.priceSource);
  const closedOrderbook = closedOrderbookNotice(session, orderbookHint);
  // 닫힌 회에만 적는다 — 이 앱의 모의투자 화면(`ui/MarketSessionNotice`)이 이미 그
  // 규약이다. 장중에도 매번 달면 화면만 시끄럽고, 새 규약을 지을 이유가 없다.
  const sessionCaveat = closedSessionBadge === null ? null : sessionCaveatNote(session);

  React.useEffect(() => {
    let alive = true;
    setStarNote(null);
    isInWatchlistResult(stock.code).then((r) => {
      if (!alive) return;
      setStarred(r.starred);
      setStarNote(r.starred === null ? starFailNote('load', r.error) : null);
    });
    return () => {
      alive = false;
    };
  }, [stock.code]);

  const onToggleStar = async () => {
    const res = await toggleWatchlistResult(stock);
    setStarred(res.starred);
    setStarNote(starFailNote(res.failedAt, res.error));
  };

  // ‹뒤로› 화살표 — ★여태 `onPress` 가 0개라 눌려도 아무 일이 없었다★ 「시세」 는
  // 아래 탭이면서 `router.push('/(tabs)/market')` 로 ⟪밀려서도⟫ 닿는다(조건검색·
  // 브리핑·거래소 정보 셋). 밀려 들어온 회에는 돌아갈 자리가 분명히 있고, 탭바로
  // 들어온 회에는 0개다 — 그 회에 죽은 화살표를 그려 두지 않는다(`lib/marketBackAction`).
  const showBack = marketBackVisible(router.canGoBack?.());
  const changeColor = stock.change > 0 ? Colors.profit : stock.change < 0 ? Colors.loss : Colors.textMuted;
  const priceLoaded = stock.price > 0;
  // 코인은 값의 크기로 소수 자릿수를 정한다 — 맨몸 toLocaleString 은 소수 3자리에서
  // 잘라 PEPE 0.00000393 · SHIB 0.0000075 를 `0` 으로 찍었다(§178: 있는 값을 없다고
  // 말한다). 주식은 근거가 없어 그대로 둔다(`coinPriceCurrency` 가 null 을 낸다).
  const priceCurrency = coinPriceCurrency(assetClass);
  const priceText = (v: number) =>
    priceCurrency ? formatCoinPriceIn(v, priceCurrency) : v.toLocaleString();
  // 24h 지표도 같은 통화를 따른다 — USDT 거래대금이 '13.1억' 으로만 찍히면
  // 원화 금액으로 읽힌다(실측 BTC/USDT 1,309,181,723 USDT). 라벨도 자산군을 본다:
  // 코인 셋은 금액(거래대금)이고 주식만 수량(거래량)이다.
  const volumeLabelText = volumeMetricLabel(assetClass);
  const volumeText = formatVolumeText(stock.volume, priceCurrency);

  return (
    <View style={styles.container}>
      {/* ── 종목 헤더 (back · 종목명 · 현재가) ─────────────── */}
      <View style={styles.stockHeader}>
        {showBack && (
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="이전 화면으로"
          >
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.stockNameBox}
          onPress={() => setShowSearch(true)}
          activeOpacity={0.7}
        >
          <Text style={styles.stockName}>{stock.name}</Text>
          <Ionicons name="caret-down" size={11} color={Colors.textMuted} style={{ marginLeft: 4 }} />
        </TouchableOpacity>
        <TouchableOpacity onPress={onToggleStar} style={{ paddingHorizontal: 8 }}>
          <Ionicons
            name={starIconName(starred)}
            size={20}
            color={starred ? Colors.warning : Colors.textMuted}
          />
        </TouchableOpacity>
        {/* 🤖 AI분석 — PC `StockInfoBar.tsx` 의 그 진입점과 짝(폰 1차 조각: 종합
            코멘트만. 관점 선택·기술적/기본적 그리드는 다음 조각). 종목 미선택 시 숨긴다. */}
        {stock.code ? (
          <TouchableOpacity
            onPress={() => setAiOpen(true)}
            style={styles.aiBtn}
            accessibilityRole="button"
            accessibilityLabel="AI 종합분석 보기"
          >
            <Text style={styles.aiBtnText}>🤖 AI분석</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.priceBox}>
          {priceLoaded ? (
            <>
              <FlashText
                value={priceText(stock.price)}
                baseColor={changeColor}
                style={styles.priceText}
              />
              <Text style={[styles.changeText, { color: changeColor }]}>
                {stock.change >= 0 ? '+' : ''}{priceText(stock.change)} ({stock.changePct >= 0 ? '+' : ''}{stock.changePct.toFixed(2)}%)
              </Text>
            </>
          ) : (
            <Text style={[styles.priceText, { color: Colors.textMuted }]}>—</Text>
          )}
        </View>
      </View>
      {starNote && (
        <Text
          style={[
            styles.starFailNote,
            { lineHeight: scaledLineHeight(MARKET_FAIL_NOTE_LINE_HEIGHTS.starFailNote, fontScale) },
          ]}
        >
          {starNote}
        </Text>
      )}

      {/* ── 시세 연결 상태 (실시세 / 연결 실패 — 가짜 데이터 미사용) ─────── */}
      <View style={styles.statusRow}>
        {/* ★장이 닫혀 있으면 초록 「실시세」를 달지 않는다★ 마감 뒤에도 초록 점이
            떠 있으면 고객은 지금 흐르는 값으로 읽고, 바로 아래 빈 호가를 고장으로
            읽는다. 「종가」라고 단정하지도 않는다 — 백엔드 판정은 정규장만 보므로
            시간외 체결가가 흐르는 중일 수 있다(§178 · `lib/marketSessionView`). */}
        {quote.status === 'live' && quote.priceSource === 'realtime' && (
          closedPriceBadge ? (
            <Badge label={closedPriceBadge} tone="neutral" size="sm" />
          ) : (
            <Badge label={`실시세 · ${fmtTime(quote.updatedAt)} 갱신`} tone="success" size="sm" dot />
          )
        )}
        {/* ★대체된 현재가에 '실시세' 배지를 달지 않는다★ 국내주식은 현재가도 호가
            라우트에서 오는데, 그게 막히면 일봉 오늘 행의 종가로 대신 채운다
            (`lib/stockQuoteFallback`). 그 값은 실시간 체결가가 아니다 — 여기서
            같은 초록 배지를 달면 고객은 그 값을 보고 주문을 건다(§178). */}
        {quote.status === 'live' && quote.priceSource === 'daily' && (
          <Badge
            label={`일봉 종가 · 실시간 아님 · ${fmtTime(quote.updatedAt)} 갱신`}
            tone="warn"
            size="sm"
            dot
          />
        )}
        {/* ★값을 준 거래소를 밝힌다★ 글로벌 종목의 검색 목록 라벨은 'Binance' ·
            'Binance Futures' 로 고정돼 있는데(`src/data/symbols.ts`), 바이낸스
            공개 시세가 막히면 폰은 다음 후보(OKX)에서 값을 받는다
            (`src/lib/quoteExchange.ts` — 2026-08-28 운영 실측). 그때 이 배지가
            없으면 고객은 OKX 값을 바이낸스 값으로 읽는다(§178). */}
        {/* ★해외주식은 «대체» 가 아니라 그 갈래가 주는 값이 실시간이 아닐 수 있다★
            Yahoo 가 장마감(CLOSED)이면 최근가, Yahoo 가 막히면 FDR 일봉 종가다
            (`lib/usStockQuote`). 초록 「실시세」를 달면 고객은 어제 종가를 지금
            값으로 읽고 그대로 지정가를 낸다(§178). */}
        {quote.status === 'live' && quote.priceSource === 'delayed' && (
          <Badge
            label={`실시간 아님 · ${fmtTime(quote.updatedAt)} 갱신`}
            tone="warn"
            size="sm"
            dot
          />
        )}
        {/* 통화와 출처 한 줄 — 이 화면의 현재가 칸에는 단위가 없어서 해외주식
            241.5 가 원으로 읽힌다. 모르는 갈래는 null 이라 아무것도 안 그린다. */}
        {quote.status === 'live' && quote.priceNote && (
          <Badge label={quote.priceNote} tone="neutral" size="sm" />
        )}
        {quote.status === 'live' && quote.quoteExchange && (
          <Badge label={`출처 ${quote.quoteExchange}`} tone="neutral" size="sm" />
        )}
        {/* 언제 다시 열리는지 — 백엔드 라벨(절대 시각)에 남은 시간을 덧붙인다.
            연휴 한가운데서 「다음 개장 09/28 09:00」이 나흘 뒤인지 내일인지
            고객이 직접 세지 않아도 된다(PC·예약매매 화면과 같은 계산). */}
        {!!closedSessionBadge && (
          <Badge label={closedSessionBadge} tone="neutral" size="sm" />
        )}
        {quote.status === 'loading' && (
          <Badge label="실시세 불러오는 중…" tone="neutral" size="sm" />
        )}
        {quote.status === 'error' && (
          <>
            <Badge label="시세 연결 실패" tone="warn" size="sm" dot />
            <TouchableOpacity style={styles.retryChip} onPress={quote.refresh} activeOpacity={0.7}>
              <Ionicons name="refresh" size={12} color={Colors.textPrimary} />
              <Text style={styles.retryChipText}>재시도</Text>
            </TouchableOpacity>
          </>
        )}
        {quote.status === 'unsupported' && (
          <Badge label={`${assetClassLabel(assetClass)} 시세 준비 중`} tone="neutral" size="sm" />
        )}
      </View>

      {/* ★서버가 스스로 붙인 단서를 버리지 않는다(§178)★ 휴장일 달력은 «아는 해»만
          반영한다 — 없는 해에는 평일이면 열린 것으로 보고 답하므로, 그 회의
          「장 마감」·「정규장」은 단정이 아니다. 문구는 서버 것을 **그대로** 쓴다 —
          두 벌이 되면 해가 바뀔 때 한쪽이 낡는다(PC 는 `lib/marketSessionBadge` 가 이미 읽는다). */}
      {sessionCaveat !== null && (
        <Text
          style={[
            styles.sessionCaveat,
            { lineHeight: scaledLineHeight(SESSION_CAVEAT_LINE_HEIGHTS.market, fontScale) },
          ]}
        >
          {sessionCaveat}
        </Text>
      )}

      {/* ── 보유/전략 + 주문/전략 버튼 행 ──────────────────── */}
      <View style={styles.controlRow}>
        <View style={styles.leftChips}>
          <View style={styles.chip}><Text style={styles.chipText}>보유</Text></View>
          <View style={styles.chip}><Text style={styles.chipText}>전략</Text></View>
        </View>
        <View style={styles.volumeBox}>
          <Text style={styles.volumeLabel}>{volumeLabelText}</Text>
          {/* 통화가 붙어 문자열이 길어졌다(`13.1억 USDT`). 이 칸은 주문·전략 버튼과
              한 줄을 나눠 쓰는 flex:1 이라, 자르면 하필 **단위가 먼저 사라진다** —
              그러면 고치려던 오독이 그대로 돌아온다. 자르는 대신 줄여서 다 보인다. */}
          <Text
            style={styles.volumeValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {volumeText}
          </Text>
        </View>
        <View style={styles.rightActions}>
          <TouchableOpacity
            style={styles.orderBtn}
            onPress={() => router.push('/order' as any)}
            activeOpacity={0.85}
          >
            <Text style={styles.orderBtnText}>주문</Text>
          </TouchableOpacity>
          {/* ★종전에는 `onPress` 가 0개였다 — 눌려도 0픽셀인 단추였다★
              (조각 `ᵈʳᵛ-ᵐᵏᵗˢᵗʳᵃᵗᵉᵍʸ` · 2026-10-08)
              보고 있는 종목을 그대로 들고 「예약 매매 등록」 폼으로 간다 — 같은 앱의
              조건검색·실시간 신호가 이미 쓰는 그 경로·그 프리셋 칸이다.
              ★무엇을 들고 가는지는 `lib/marketStrategyRoute` 한 벌이 정한다★
              ⟪진입 가격을 안 들고 가는 사유⟫ 까지 그 머리주석에 적혀 있다(§178) —
              이 화면의 현재가는 0(미로딩)이거나 일봉 종가일 수 있고, 폼의 그 칸은
              진입 조건이 된다. ★주문을 내지 않는다★ 폼은 고객이 동의·서명하고
              [등록] 을 눌러야 비로소 전략을 만든다. */}
          {/* ★종전에는 `onPress` 가 0개였다 — 눌려도 0픽셀인 단추였다★
              (조각 `ᵈʳᵛ-ᵐᵏᵗˢᵗʳᵃᵗᵉᵍʸ` · 2026-10-08)
              보고 있는 종목을 그대로 들고 「예약 매매 등록」 폼으로 간다 — 같은 앱의
              조건검색·실시간 신호가 이미 쓰는 그 경로·그 프리셋 칸이다.
              ★무엇을 들고 가는지는 `lib/marketStrategyRoute` 한 벌이 정한다★
              ⟪진입 가격을 안 들고 가는 사유⟫ 까지 그 머리주석에 적혀 있다(§178) —
              이 화면의 현재가는 0(미로딩)이거나 일봉 종가일 수 있고, 폼의 그 칸은
              진입 조건이 된다. ★주문을 내지 않는다★ 폼은 고객이 동의·서명하고
              [등록] 을 눌러야 비로소 전략을 만든다. */}
          <TouchableOpacity
            style={styles.outlineBtn}
            activeOpacity={0.7}
            onPress={() =>
              router.push(
                marketStrategyNav({
                  code: stock.code,
                  name: stock.name,
                  assetClass,
                }) as any,
              )
            }
          >
            <Text style={styles.outlineBtnText}>전략</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── 4개 서브탭 ────────────────────────────────────── */}
      <View style={styles.subTabBar}>
        {(['orderbook', 'chart', 'issue', 'memo'] as const).map((t) => (
          <TouchableOpacity
            key={t}
            style={[styles.subTab, tab === t && styles.subTabActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.subTabText, tab === t && styles.subTabTextActive]}>
              {t === 'orderbook' ? '호가' : t === 'chart' ? '차트' : t === 'issue' ? '이슈' : '메모'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* ── 본문 ──────────────────────────────────────────── */}
      <View style={{ flex: 1 }}>
        {tab === 'orderbook' && (
          quote.status === 'loading' ? (
            <CenterLoading />
          ) : quote.status === 'unsupported' ? (
            <EmptyState
              icon="cellular-outline"
              title="시세 준비 중"
              hint={`${assetClassLabel(assetClass)} 시세는 준비 중입니다.`}
            />
          ) : quote.status === 'error' ? (
            <EmptyState
              icon="cloud-offline-outline"
              title="시세 연결 실패"
              // ★사유와 막힌 요청을 그대로 적는다★ 예전에는 어느 경우든
              //   '백엔드 연결을 확인해 주세요' 라, 세션이 만료됐거나 서버가
              //   절전에서 깨어나는 중일 때도 통신을 의심하게 만들었다(§178).
              hint={quote.quoteNote ?? DEFAULT_QUOTE_FAIL_HINT}
              onRetry={quote.refresh}
            />
          ) : quote.asks.length === 0 && quote.bids.length === 0 ? (
            // ★장이 닫혀 있으면 [재시도]를 내밀지 않는다★ 장 마감 뒤 호가는 눌러서
            //   돌아오지 않는다. 사유를 지우지는 않는다 — 백엔드가 말한 사유(상장
            //   폐지·요청 제한·호가 소스 미연결)를 그대로 앞에 두고 장 상태를
            //   덧붙인다. 장이 열려 있거나 장 상태를 모르면 종전 그대로다.
            closedOrderbook ? (
              <EmptyState
                icon="moon-outline"
                title={closedOrderbook.title}
                hint={closedOrderbook.hint}
              />
            ) : (
            <EmptyState
              icon="layers-outline"
              title="실시간 호가 데이터 없음"
              // ★백엔드가 사유를 말했으면 그 말을 그대로 전한다★ 예전에는 어느
              //   경우든 '호가는 준비 중' 이라, 상장 폐지된 종목을 기다리게 하고
              //   요청 제한(HTTP 429)을 미구현 기능이라고 말했다(§178).
              hint={orderbookHint}
              onRetry={quote.refresh}
            />
            )
          ) : (
            <>
              {/* ★단계는 떠 있는데 «지금 값이 아닌» 회★ 백엔드는 실호가가 한 단계도
                  없으면 마지막으로 받아 둔 스냅샷을 내보낸다(`market.py:260`).
                  폰은 그 사실을 여태 한 글자도 안 적어, 며칠 묵은 호가가 방금 받은
                  것과 같은 얼굴로 떴다. 판정·문구는 `lib/staleOrderbookNote`(PC 와
                  한 벌) — 지금 호가면 이 줄 자체를 그리지 않는다. */}
              {quote.orderbookStaleNote && (
                <View style={styles.staleBookBar}>
                  <Text style={styles.staleBookText}>{quote.orderbookStaleNote}</Text>
                </View>
              )}
              {/* ★호가창 가격 글자도 같은 통화 판정을 탄다★ 종전에는 이 컴포넌트가
                  맨몸 `toLocaleString()` 이라, 위 헤더 현재가는 `0.00000393` 로 적는데
                  바로 아래 호가·시가/고가/저가는 ★`0`★ 으로 적었다(같은 값·다른 글자).
                  판정은 위 `priceCurrency` ⟪한 벌⟫ 을 그대로 넘긴다 — 주식은 `null` 이라
                  한 자도 안 바뀐다. */}
              <OrderBookView
                currentPrice={stock.price}
                asks={quote.asks}
                bids={quote.bids}
                info={stock}
                priceCurrency={priceCurrency}
              />
            </>
          )
        )}
        {tab === 'chart' && (
          <ChartSubtab code={stock.code} assetClass={assetClass} reloadKey={reloadKey} key={`${assetClass}:${stock.code}`} />
        )}
        {tab === 'issue' && (
          <IssueSubtab code={stock.code} assetClass={assetClass} reloadKey={reloadKey} key={`${assetClass}:${stock.code}`} />
        )}
        {tab === 'memo' && (
          <View style={styles.memoBox}>
            <Text style={styles.memoLabel}>이 종목에 대한 메모</Text>
            <Card variant="outline" style={styles.memoArea}>
              <Text style={[styles.memoPlaceholder, { lineHeight: scaledLineHeight(MARKET_ISSUE_LINE_HEIGHTS.memoPlaceholder, fontScale) }]}>
                관심 종목에 자유롭게 메모를 작성할 수 있습니다.{'\n\n'}
                예시:{'\n'}
                · 5월 실적 발표 일정 확인{'\n'}
                · 70,000원 이하 추가 매수 고려{'\n'}
                · 차트 골든크로스 형성 중
              </Text>
            </Card>
          </View>
        )}
      </View>

      {/* ── 하단 요약 줄 (실데이터: 거래량 · 갱신 시각 · 자산군) ─────────── */}
      <View style={styles.bottomLine}>
        <Text style={styles.bottomNum}>{volumeText}</Text>
        <Text style={styles.bottomTime}>
          {quote.updatedAt ? `${fmtTime(quote.updatedAt)} 갱신` : '-'}
        </Text>
        <Text style={styles.bottomDim}>{assetClassLabel(assetClass)}</Text>
      </View>

      {/* 종목 검색 모달 */}
      <StockSearchModal visible={showSearch} onClose={() => setShowSearch(false)} />

      {/* AI 종합분석 모달 */}
      <AIStockAnalysisModal
        visible={aiOpen}
        code={stock.code}
        name={stock.name}
        assetClass={assetClass}
        symbol={aiSymbol}
        onClose={() => setAiOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  retryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  retryChipText: {
    fontSize: FontSize.xs,
    color: Colors.textPrimary,
    fontWeight: FontWeight.semibold,
  },
  // 단서는 «우리가 모르는 것» 이라 배지보다 약하게 둔다 — 지우지는 않는다.
  // `flex` 를 주지 않는다(세로 자리에서 `flex: 1` 이 화면을 먹는 것을 앞 조각이 겪었다).
  sessionCaveat: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.xs,
    fontSize: 11,
    // ★줄 높이는 여기 적지 않는다★ 그리는 자리에서 배율만큼 키워 준다
    //   (`lib/sessionCaveatLineHeight` · 기준값 15).
    color: Colors.textMuted,
    opacity: 0.8,
  },

  stockHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  backBtn: { paddingRight: 8, paddingVertical: 4 },
  stockNameBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  stockName: {
    color: Colors.textPrimary,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.bold,
  },
  aiBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primary + '26',
    borderWidth: 1,
    borderColor: Colors.primary + '66',
    marginRight: 4,
  },
  aiBtnText: {
    fontSize: FontSize.xxs,
    fontWeight: FontWeight.semibold,
    color: Colors.primary,
  },
  priceBox: { alignItems: 'flex-end' },
  priceText: {
    fontSize: FontSize.xl,
    fontWeight: FontWeight.bold,
  },
  changeText: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.medium,
    marginTop: 2,
  },

  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  leftChips: { flexDirection: 'column', gap: 4 },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 2,
    minWidth: 44,
    alignItems: 'center',
  },
  chipText: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
  volumeBox: {
    flex: 1,
    paddingLeft: Spacing.lg,
  },
  volumeLabel: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
  volumeValue: {
    fontSize: FontSize.sm,
    color: Colors.textPrimary,
    marginTop: 2,
  },
  rightActions: {
    flexDirection: 'row',
    gap: 6,
  },
  orderBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
    ...Elevation.brand,
  },
  orderBtnText: {
    fontSize: FontSize.base,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
    letterSpacing: 0.3,
  },
  outlineBtn: {
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
  },
  outlineBtnText: {
    fontSize: FontSize.base,
    fontWeight: FontWeight.semibold,
    color: Colors.primary,
  },

  subTabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDark,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
  },
  subTab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  subTabActive: {
    borderBottomColor: Colors.primary,
  },
  subTabText: {
    fontSize: FontSize.base,
    color: Colors.textMuted,
    fontWeight: FontWeight.medium,
  },
  subTabTextActive: {
    color: Colors.textPrimary,
    fontWeight: FontWeight.bold,
  },

  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: Spacing.xl,
  },
  placeholderText: {
    color: Colors.textPrimary,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.bold,
  },
  placeholderHint: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    textAlign: 'center',
  },
  // 실패 사유 줄(조각 ㊳⁹) — 제목보다 한 단 작게, 여러 줄이 될 수 있으니 폭을 준다.
  chartFailNote: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: Spacing.lg,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginTop: 4,
  },
  retryBtnText: {
    fontSize: FontSize.sm,
    color: Colors.textPrimary,
    fontWeight: FontWeight.semibold,
  },

  chartStateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 60,
  },

  bottomLine: {
    flexDirection: 'row',
    paddingVertical: 6,
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.background,
  },
  bottomNum: { flex: 1, color: Colors.textPrimary, fontSize: FontSize.sm, textAlign: 'center' },
  bottomTime: { flex: 1, color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center' },
  bottomDim: { flex: 1, color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center' },

  // 이슈/메모
  issueSectionTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    marginBottom: Spacing.md,
    letterSpacing: -0.2,
  },
  issueItem: {
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderDark,
  },
  issueItemLast: { borderBottomWidth: 0 },
  // 섹션 하나가 막혔을 때 그 자리에 적는 사유. 두 줄(사유 / 요청)이라 줄 높이를 준다.
  // ★줄 높이는 여기 안 적는다★ 큰글씨 배율만큼 같이 커져야 하므로 그리는 자리에서
  //   `scaledLineHeight(MARKET_FAIL_NOTE_LINE_HEIGHTS.issueFailNote, fontScale)` 로 준다.
  issueFailNote: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
  },
  // 줄 높이는 `MARKET_FAIL_NOTE_LINE_HEIGHTS.starFailNote` 한 곳에만 있다(위와 같은 이유).
  starFailNote: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  // 뉴스·공시 제목 — 고객이 이 탭을 여는 까닭이 되는 글이다.
  // ★줄 높이는 여기 안 적는다★ 큰글씨 배율만큼 같이 커져야 하므로 그리는 자리에서
  //   `scaledLineHeight(MARKET_ISSUE_LINE_HEIGHTS.issueTitle, fontScale)` 로 준다.
  issueTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.base,
    fontWeight: FontWeight.medium,
  },
  issueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.md,
  },
  issueSource: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.medium,
  },
  issueTime: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
  },
  disclosureHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  // 「지난 호가」 머리띠 — 아래 호가 단계와 붙여 둔다(따로 떠 있으면 다른 종목
  // 이야기로 읽힌다). 경고색이되 빨강(매수/상승)을 쓰지 않는다.
  staleBookBar: {
    backgroundColor: Colors.warning + '22',
    borderLeftWidth: 3,
    borderLeftColor: Colors.warning,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  staleBookText: {
    color: Colors.warning,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
  memoBox: {
    flex: 1,
    padding: Spacing.xl,
  },
  memoLabel: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
    marginBottom: Spacing.md,
  },
  memoArea: {
    minHeight: 200,
  },
  // 이 칸이 무엇을 하는 칸인지 적는 안내 여섯 줄.
  // ★줄 높이는 여기 안 적는다★ 위와 같은 까닭 —
  //   `scaledLineHeight(MARKET_ISSUE_LINE_HEIGHTS.memoPlaceholder, fontScale)` 로 준다.
  memoPlaceholder: {
    color: Colors.textMuted,
    fontSize: FontSize.base,
  },

  // 차트 봉 선택
  tfBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: 6,
  },
  tfBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: Colors.inputBg,
    borderRadius: Radius.xs,
  },
  tfBtnActive: {
    backgroundColor: Colors.primary + '20',
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  tfText: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.medium,
  },
  tfTextActive: {
    color: Colors.primary,
    fontWeight: FontWeight.bold,
  },
});
