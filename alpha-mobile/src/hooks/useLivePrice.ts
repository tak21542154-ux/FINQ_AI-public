// 실시세 폴링 훅 — 백엔드 실데이터 전용 (7초 주기)
// ⚠️ 가짜/랜덤 데이터 생성 금지 (정직 원칙). 연결 실패 시 status='error' 로만 알리고
//    화면이 빈상태 + 재시도 버튼을 보여준다 — 가짜 폴백 없음.
//
// 자산군별 실데이터 소스 (alpha-backend):
//   stock   : GET /api/market/orderbook/{code}   현재가 + 실호가 (bridge/FDR)
//             GET /api/market/chart/{code}?period=1W  전일종가 → 등락 계산 (종목당 1회)
//   crypto  : GET /api/crypto/ticker/{market}?exchange= + /api/crypto/orderbook/{sym}?exchange=
//             고객이 코인 홈에서 고른 거래소(`lib/cryptoKrVenue`). 고른 적이 없으면
//             쿼리를 안 실어 서버가 업비트로 둔다(종전 동작).
//   futures : GET /api/futures/ticker/{symbol}?exchange=binance  source=public 일 때만 신뢰
//             + GET /api/futures/orderbook/{symbol}?exchange=  같은 거래소의 공개 실호가
//   spot    : 같은 두 라우트를 **콜론 없는** 현물 심볼로 부른다(BTC/USDT).
//             `market_type === 'spot'` 인 응답만 화면에 쓴다 — 아래 fetchSpotQuote 참고.
//   us_stock : GET /api/market/quote?asset=us_stock&symbol=  Yahoo 근실시간 → FDR 일봉 폴백
//             호가 라우트는 없다 — 현재가만 그린다(`lib/usStockQuote`).

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSelectedStock, type SelectedStock } from '../store/selected';
import { isAwake, pollAction } from '../lib/pollingGate';
import { toSpotCcxtSymbol } from '../lib/spotSymbol';
import { exchangeDisplayName, exchangeTryOrder } from '../lib/quoteExchange';
// 국내 코인(원화)은 고객이 코인 홈에서 고른 거래소를 따라간다 — 잔고가 쓰는 기억 한 벌.
import { getRememberedVenue } from '../lib/coinBalanceVenueMemory';
import { cryptoKrQuotePath, cryptoKrVenueName } from '../lib/cryptoKrVenue';
import {
  orderbookFailReason, ORDERBOOK_EMPTY_NOTE, stockOrderbookEmptyNote,
  type QuotePriceSource,
} from '../lib/orderbookFailNote';
import { dailyFallbackPrice, stockQuotePatch } from '../lib/stockQuoteFallback';
import {
  judgeGlobalOrderbook, globalOrderbookFailNote, type GlobalOrderbookResp,
} from '../lib/globalOrderbook';
import { quoteFailNote, type QuoteRoute } from '../lib/quoteFailNote';
import {
  judgeUsQuote, US_ORDERBOOK_NOTE, type UsQuoteResp,
} from '../lib/usStockQuote';
// ★관심종목 목록과 **같은 잣대**를 쓴다(조각 ㉠-10)★ 규칙을 두 벌 두면 같은
//   응답을 한 화면은 그리고 다른 화면은 버린다.
import { acceptGlobalTicker } from '../lib/globalWatchQuote';
import { staleOrderbookNote } from '../lib/staleOrderbookNote';
import { stockPriceSource } from '../lib/stockPriceSource';
import api, { fetchMarketQuote } from '../api/client';

export type QuoteStatus = 'loading' | 'live' | 'error' | 'unsupported';

export interface OrderbookRowUi {
  price: number;
  qty: number;
}

// ── 백엔드 응답 계약 ────────────────────────────────────────────────────────
interface BackendLevel { price: number; quantity: number }

interface StockOrderbookResp {
  stock_code: string;
  stock_name: string;
  current_price: number;
  asks: BackendLevel[];
  bids: BackendLevel[];
  /** 단계가 0 일 때 «왜» 비었는지. 값이 있으면 `null`. (백엔드 2026-09-17) */
  orderbook_notice?: string | null;
  /** `bridge` · `kis` · `snapshot` · `none` — 어디서 온 호가인가. */
  orderbook_source?: string;
  /** 단계는 있는데 **지금 값이 아닌** 회(마지막 정규장 호가 스냅샷). (`market.py:260`) */
  stale?: boolean;
  /** 그 스냅샷을 담은 시각(UTC ISO-8601). 이 칸이 생기기 전 스냅샷은 없다. */
  orderbook_saved_at?: string | null;
  /**
   * **현재가**가 어디서 왔는가 — `bridge`(실시간 체결가) · `fdr_daily`(일봉 종가).
   * 호가 출처(`orderbook_source`)와 **다른 칸**이다. 이 칸이 없는 옛 서버면
   * `undefined` — 그때는 종전대로 둔다(`lib/stockPriceSource`).
   */
  price_source?: string | null;
}

interface StockChartCandle {
  date: string;   // 'YYYY-MM-DD'
  open: number; high: number; low: number; close: number; volume: number;
}

interface CoinTickerResp {
  symbol: string; name: string;
  price: number; change24h: number; volume24h: number;
}

interface CoinOrderbookResp {
  symbol: string;
  bids: BackendLevel[];
  asks: BackendLevel[];
  timestamp: string;
}

interface FuturesTickerResp {
  exchange: string;
  source?: string;   // 'public'(실시세) | 'mock' — mock 은 절대 화면에 쓰지 않는다
  // 백엔드가 **실제로 읽은 시장**('spot' | 'future'). 화면이 라벨을 추측하지 않게
  // 응답에 실려 온다(`futures.py` get_ticker). 없으면 그 갈래가 없는 옛 서버다.
  market_type?: string;
  ticker?: {
    last?: number | null;
    change?: number | null;
    percentage?: number | null;
    open?: number | null;
    high?: number | null;
    low?: number | null;
    quoteVolume?: number | null;
  };
}

const POLL_MS = 7000; // 5~10초 폴링 요구사항

function localDateIso(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dd}`;
}

export interface LiveQuote {
  status: QuoteStatus;
  asks: OrderbookRowUi[];
  bids: OrderbookRowUi[];
  updatedAt: Date | null;
  // 글로벌 코인 시세를 **실제로 준 거래소**의 표기 이름('Binance'·'OKX'…).
  // 그 외 자산군이거나 아직 값이 없으면 null — 모르면 화면이 말하지 않는다.
  quoteExchange: string | null;
  // 호가를 못 받았을 때 **백엔드가 밝힌 사유**(503 `detail`). 모르면 null —
  // 화면은 그때만 예전의 '준비 중' 문구로 돌아간다(`lib/orderbookFailNote`).
  orderbookNote: string | null;
  // 단계는 떠 있는데 **지금 값이 아닌** 회(마지막 정규장 호가 스냅샷)에 호가창
  // 머리에 적을 한 줄. 지금 호가면 null — 모르면 화면이 말하지 않는다(§178).
  // 판정은 `lib/staleOrderbookNote` 한 벌이고 문구는 PC 와 같다.
  orderbookStaleNote: string | null;
  // 티커까지 실패했을 때(`status === 'error'`) 화면에 적을 사유 + 어느 요청이
  // 막혔는지. 아직 실패한 적이 없으면 null (`lib/quoteFailNote`).
  quoteNote: string | null;
  // 지금 화면에 떠 있는 **현재가를 어디서 얻었는가**. 국내주식은 현재가도 호가
  // 라우트에서 오는데, 그게 막히면 일봉 오늘 행의 종가로 대신 채운다 — 그때만
  // 'daily' 다. 화면은 이 값이 'daily' 면 「실시세」 배지를 달지 않는다(§178).
  priceSource: QuotePriceSource;
  // 현재가 출처를 한 줄로 밝힌 배지 문구. 지금은 해외주식만 싣는다 — 통화(USD)와
  // Yahoo 근실시간 / 장마감 최근가 / 일봉 종가를 가른다(`lib/usStockQuote`).
  // 그 밖의 갈래는 null — 모르면 화면이 아무 말도 하지 않는다(§178).
  priceNote: string | null;
  refresh: () => void;
}

export function useLiveQuote(): LiveQuote {
  const isFocused = useIsFocused();
  const { stock, setStock } = useSelectedStock();
  const [status, setStatus] = useState<QuoteStatus>('loading');
  const [asks, setAsks] = useState<OrderbookRowUi[]>([]);
  const [bids, setBids] = useState<OrderbookRowUi[]>([]);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [quoteExchange, setQuoteExchange] = useState<string | null>(null);
  const [orderbookNote, setOrderbookNote] = useState<string | null>(null);
  const [orderbookStaleNote, setOrderbookStaleNote] = useState<string | null>(null);
  const [quoteNote, setQuoteNote] = useState<string | null>(null);
  const [priceSource, setPriceSource] = useState<QuotePriceSource>('realtime');
  const [priceNote, setPriceNote] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // 폴링 콜백에서 stale closure 방지
  const stockRef = useRef(stock);
  stockRef.current = stock;

  // 국내주식 전일종가/당일 시고저 캐시 — 종목당 1회 조회 (일중 불변)
  const dailyRef = useRef<{ code: string; prevClose: number; today?: StockChartCandle } | null>(null);

  // 직전에 글로벌 시세를 준 거래소 — 다음 폴링은 여기부터 두드린다.
  // 종목이 바뀌어도 유지한다(거래소가 살았는지는 종목과 무관하다).
  const preferredExRef = useRef<string | null>(null);

  const assetClass = stock.assetClass ?? 'stock';
  const code = stock.code;

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    // ★화면을 떠나면 폴링 자체를 걸지 않는다★ 탭 내비게이터는 다른 탭으로
    //   옮겨도 이 화면을 언마운트하지 않는다. 7초 주기라 폴링 중 가장 잦은데,
    //   시세 탭을 벗어난 뒤에도 계속 돌며 배터리와 데이터를 먹었다.
    //   다시 돌아오면 이 이펙트가 재실행되어 즉시 한 번 받고 재개한다.
    //
    // ★화면 포커스만으로는 모자란다★ `useIsFocused` 는 **내비게이터 안에서의
    //   포커스**다. 앱을 홈 버튼으로 내려 주머니에 넣어도 시세 탭은 계속
    //   '포커스된 화면' 이라 이 7초 폴링이 그대로 돌았다. 폴링 훅들 중 이것만
    //   `AppState` 를 보지 않았다(`useFocusInterval` 은 본다). 아래에서 함께 본다.
    //
    // ★멈출지 말지는 `lib/pollingGate` 가 정한다★ 두 훅이 같은 규칙을 쓴다.
    //   예전엔 `'active'` 가 아니면 전부 멈췄는데, iOS 는 알림센터를 반쯤
    //   내리거나 앱 전환기를 훑는 **화면이 그대로 보이는 순간**에도 `'inactive'`
    //   를 보낸다. 그것을 백그라운드로 치는 바람에, 고객이 알림을 잠깐 보고
    //   돌아올 때마다 아래 `refresh()` 가 돌아 **10호가가 통째로 비고 배지가
    //   '불러오는 중' 으로 되돌아갔다.**
    if (!isFocused) return;

    let cancelled = false;
    let inFlight = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    // ★코인 현물(spot)은 2026-08-28 부터 여기서 빠졌다★ 백엔드가 현물 심볼을
    //   받으면 현물 시세를 내주게 됐다(`9d619f88`). 그 전에는 소스가 없어
    //   'unsupported' 였는데, 종목 검색에는 글로벌 현물이 25종 떠 있어
    //   고객이 고를 수는 있고 고르면 가격이 `—` 였다. 아래 fetchSpotQuote 로 간다.
    // ★해외주식(us_stock)도 2026-09-07 에 같은 이유로 빠졌다★ 여기서 곧장
    //   'unsupported' 로 잘라 「해외주식 시세 준비 중」을 그렸는데, 백엔드에는
    //   `/api/market/quote?asset=us_stock` 이 있고 실제로 값을 준다. 아래
    //   fetchUsQuote 로 간다. 이 상태값 자체는 남겨 둔다(다른 갈래가 다시 쓸 수 있다).

    setStatus('loading');
    setAsks([]);
    setBids([]);
    setQuoteExchange(null);
    setQuoteNote(null);
    // 지난 종목의 「지난 호가」 배지를 새 종목 위에 남기지 않는다 — 그것도 거짓이다.
    setOrderbookStaleNote(null);
    // 대체 표시는 종목·갈래가 바뀌면 따라가지 않는다 — 지난 종목의 '일봉 종가'
    // 배지가 새 종목의 실시세 위에 남으면 그것도 거짓이다.
    setPriceSource('realtime');
    setPriceNote(null);

    // 마지막으로 두드린 라우트 — 실패 사유를 적을 때 **어느 요청이** 막혔는지
    // 같이 말한다. 갈래가 넷(국내주식·코인·선물·현물)이라 사유만으로는
    // 어디가 끊겼는지 읽히지 않는다. `inFlight` 가 틱을 하나로 묶으므로
    // 이 변수에는 지금 도는 요청 하나만 들어온다.
    let lastRoute: QuoteRoute | null = null;

    // 시세 필드 일괄 갱신 — 모르는 값은 undefined 로 명시해 이전 화면의
    // 파생/추정치가 시세 탭에 남지 않게 한다.
    const applyStock = (patch: Partial<SelectedStock>) => {
      if (cancelled) return;
      setStock({
        ...stockRef.current,
        open: undefined, high: undefined, low: undefined,
        base: undefined, upper: undefined, lower: undefined,
        per: undefined, pbr: undefined,
        // ★출처도 매 회차 비운다★ 이 값은 주문 화면이 지정가 칸을 채우기 전에 읽는다
        //   (`lib/phoneOrderTarget`). 지난 회차의 'daily' 가 남으면 실시세로 돌아온
        //   뒤에도 주문 화면이 「일봉 종가」라고 말한다. 채우는 것은 아래 국내주식
        //   갈래뿐이고, 나머지 자산군은 `undefined`(모른다)로 둔다 — 이 폼은 국내주식
        //   전용이라 다른 자산군에는 할 말이 없다(§178).
        priceSource: undefined,
        ...patch,
      });
    };

    // ── 국내주식 ──────────────────────────────────────────────────────────
    const fetchStockQuote = async () => {
      if (!dailyRef.current || dailyRef.current.code !== code) {
        lastRoute = { label: '국내주식 일봉', path: `/api/market/chart/${code}?period=1W` };
        const candles = (await api.getChart(code, '1W')).data as StockChartCandle[];
        if (!candles || candles.length === 0) throw new Error('일봉 데이터 없음');
        const last = candles[candles.length - 1];
        const isToday = last.date === localDateIso();
        const prevClose = isToday
          ? (candles.length >= 2 ? candles[candles.length - 2].close : last.close)
          : last.close;
        dailyRef.current = { code, prevClose, today: isToday ? last : undefined };
      }
      lastRoute = { label: '국내주식 호가', path: `/api/market/orderbook/${code}` };
      // ★호가는 부가 정보다 — 실패해도 시세를 죽이지 않는다★ 여태 이 호출이
      //   try 밖에 있어서, 호가가 한 번 막히면 예외가 `tick()` 까지 올라가
      //   `status='error'` 가 됐다. 일봉으로 이미 받아 둔 시가·고가·저가·거래량·
      //   전일종가까지 화면에서 통째로 사라지고 가격은 `—` 였다. 코인 갈래는
      //   같은 상황에서 시세를 살려 둔다(아래 `fetchCryptoQuote`) — 국내주식만
      //   달랐다. 다만 국내주식은 **현재가도 이 라우트에서** 오므로, 살려 두려면
      //   대신할 값이 필요하다(일봉 오늘 행의 종가 — 실시간 값이 아니다).
      let ob: StockOrderbookResp | null = null;
      let obErr: unknown = null;
      try {
        ob = (await api.getOrderbook(code)).data as StockOrderbookResp;
      } catch (e) {
        obErr = e;
      }
      const d = dailyRef.current;
      const prev = d?.prevClose ?? 0;

      if (!ob) {
        const fallback = dailyFallbackPrice(d?.today);
        // 오늘 행이 없으면 현재가를 대신할 **실제로 받은 값**이 하나도 없다.
        // 어제 종가를 오늘 현재가라고 말하지 않는다 — 예전처럼 실패로 간다.
        if (fallback === null) throw obErr;
        applyStock({ ...stockQuotePatch(fallback, prev, d?.today), priceSource: 'daily' });
        if (cancelled) return;
        setPriceSource('daily');
        setOrderbookNote(orderbookFailReason(obErr));
        setOrderbookStaleNote(null);
        setAsks([]);
        setBids([]);
        // ★대체 값을 굳히지 않는다★ 일봉 캐시는 종목당 1회라, 그대로 두면 화면을
        //   연 순간의 종가가 계속 남는다. 비워 두면 다음 틱이 일봉을 다시 받아
        //   («일봉이 주는 만큼» 은) 갱신된다. 그 요청마저 실패하면 시세는 정직하게
        //   실패로 간다.
        dailyRef.current = null;
        return;
      }

      const price = ob.current_price;
      // ★200 이라고 해서 그 값이 «실시간» 인 것은 아니다★ 국내주식 현재가는 브리지가
      //   없으면 **FDR 일봉 종가**다. 여태 여기서 무조건 'realtime' 을 세워, 브리지가
      //   영영 없는 클라우드 고객에게는 **어제 종가 위에 초록 「실시세」** 배지가 붙었다.
      //   판정은 `lib/stockPriceSource` 한 벌 — 서버가 말해 준 회에만 가른다.
      const src = stockPriceSource(ob.price_source);
      applyStock({ ...stockQuotePatch(price, prev, d?.today), priceSource: src });
      if (cancelled) return;
      setPriceSource(src);
      const asks = (ob.asks ?? []).map((l) => ({ price: l.price, qty: l.quantity }));
      const bids = (ob.bids ?? []).map((l) => ({ price: l.price, qty: l.quantity }));
      // ★200 인데 단계가 0 인 것을 「미연결」이라 하지 않는다★ 여기서 null 을 두면
      //   화면은 「호가 소스 미연결」로 돌아가, 답을 준 소스를 아직 안 붙였다고
      //   말한다(§178). 글로벌 갈래가 쓰는 그 문장을 그대로 쓴다.
      setOrderbookNote(
        asks.length === 0 && bids.length === 0
          ? stockOrderbookEmptyNote(ob.orderbook_notice)
          : null,
      );
      // ★단계가 «있는데» 지금 값이 아닌 회★ 위 사유는 단계가 0 일 때만 쓰이므로
      //   스냅샷 회는 여태 한 글자도 안 남았다 — 며칠 묵은 호가가 방금 받은 것과
      //   같은 얼굴로 떴다. 판정·문구는 `lib/staleOrderbookNote`(PC 와 한 벌).
      setOrderbookStaleNote(
        staleOrderbookNote({
          stale: ob.stale,
          source: ob.orderbook_source,
          savedAt: ob.orderbook_saved_at,
          hasLevels: asks.length > 0 || bids.length > 0,
        }),
      );
      setAsks(asks);
      setBids(bids);
    };

    // ── 코인 KR (고객이 코인 홈에서 고른 거래소 · 없으면 서버가 업비트로 둔다) ──
    //
    // ★2026-09-11 까지는 «언제나 업비트» 였다★ 두 라우트를 쿼리 없이 불렀고,
    //   백엔드는 쿼리가 없으면 업비트 공개 API 로 간다. 빗썸·코인원만 연결한
    //   고객은 제 거래소가 아닌 곳의 가격과 호가를 보고 지정가를 넣고 있었다.
    //   근거와 판단은 `lib/cryptoKrVenue.ts` 에 적었다.
    //
    // ★기기 저장을 매 틱마다 읽지 않는다★ 폴링은 7초 주기다. 이 이펙트가 도는
    //   동안 한 번만 읽고 지역 변수에 둔다 — 고객이 코인 홈에서 거래소를 바꾸고
    //   돌아오면 포커스가 이 이펙트를 다시 걸어 그때 새로 읽는다.
    let krVenue: string | null = null;
    let krVenueRead = false;

    const fetchCryptoQuote = async () => {
      if (!krVenueRead) {
        krVenue = await getRememberedVenue();
        krVenueRead = true;
      }
      const market = code.startsWith('KRW-') ? code : `KRW-${code}`;
      const sym = market.replace('KRW-', '');
      const tickerPath = cryptoKrQuotePath(`/api/crypto/ticker/${market}`, krVenue);
      lastRoute = { label: '코인 시세', path: tickerPath };
      const t = (await api.get<CoinTickerResp>(tickerPath)).data;
      const price = t.price;
      const pct = t.change24h;
      const prevClose = pct > -100 ? price / (1 + pct / 100) : 0;
      const rawChange = prevClose ? price - prevClose : 0;
      const change = price >= 1000 ? Math.round(rawChange) : Math.round(rawChange * 100) / 100;
      applyStock({
        price,
        change,
        changePct: pct,
        volume: t.volume24h,
        base: prevClose ? (price >= 1000 ? Math.round(prevClose) : prevClose) : undefined,
      });
      // ★값을 준 곳을 화면이 그대로 적는다★ 글로벌 갈래가 이미 세운 규칙이다
      //   (`quoteExchange.ts` — 값과 라벨이 늘 같은 거래소를 가리키게 한다).
      //   기억이 없으면 `null` 이라 배지를 안 그린다 — 그때 업비트인 것은 서버
      //   기본값이지 우리가 확인한 것이 아니다(§178).
      setQuoteExchange(cryptoKrVenueName(krVenue));
      // 호가는 부가 정보 — 실패해도 시세는 유지 (빈 호가)
      try {
        const ob = (await api.get<CoinOrderbookResp>(
          cryptoKrQuotePath(`/api/crypto/orderbook/${sym}`, krVenue),
        )).data;
        if (cancelled) return;
        setOrderbookNote(null);
        setAsks((ob.asks ?? []).map((l) => ({ price: l.price, qty: l.quantity })));
        setBids((ob.bids ?? []).map((l) => ({ price: l.price, qty: l.quantity })));
      } catch (e) {
        if (!cancelled) {
          // ★사유를 버리지 않는다(§178)★ 백엔드는 503 `detail` 로 왜 못 받았는지를
          // 이미 말한다(상장 폐지 / HTTP 429 / 타임아웃 / 빈 호가). 여태 여기서
          // 그 말을 버려서, 화면은 어느 경우든 '호가는 준비 중' 이라고 했다.
          // 서버에 **닿지도 못한** 실패도 여기로 온다(상태코드가 없어 사유가 비었다) —
          // 그때도 '준비 중' 이라 말하면 인터넷이 끊긴 것을 미구현 기능이라 하는 것이다.
          setOrderbookNote(orderbookFailReason(e));
          setOrderbookStaleNote(null);
          setAsks([]);
          setBids([]);
        }
      }
    };

    // ── 글로벌 코인 공통 — 후보 거래소를 순서대로 두드린다 ────────────────
    // ★운영 실측(2026-08-28 09:4x KST)★ 바이낸스 공개 호출은 `BTC/USDT`·
    //   `BTC/USDT:USDT`·`SOL/USDT:USDT` 전부 **HTTP 500**("공개 API 응답 없음")이고,
    //   같은 시각 OKX 는 셋 다 200 · source `public` 로 값을 준다. 여기가 거래소를
    //   하나로 못 박고 있어서 **글로벌 종목 45종이 통째로 '시세 연결 실패'** 였다.
    // ★응답이 스스로 밝힌 것만 믿는다★ 무엇을 받아들일지는 갈래마다 다르므로
    //   `accept` 로 받는다(현물은 `market_type === 'spot'` 까지 요구한다).
    //   그리고 화면에 적을 거래소는 **물어본 것이 아니라 응답이 밝힌 것**이다.
    const fetchGlobalTicker = async (
      symbol: string,
      accept: (r: FuturesTickerResp) => boolean,
    ): Promise<{ resp: FuturesTickerResp; exchange: string }> => {
      let lastErr: unknown = null;
      for (const ex of exchangeTryOrder(preferredExRef.current)) {
        try {
          lastRoute = {
            label: assetClass === 'spot' ? '글로벌 현물 시세' : '글로벌 선물 시세',
            path: `/api/futures/ticker/${symbol}?exchange=${ex}`,
          };
          const resp = (await api.get<FuturesTickerResp>(
            `/api/futures/ticker/${symbol}?exchange=${ex}`,
          )).data;
          if (!accept(resp)) {
            lastErr = new Error(`${ex}: 실시세 아님`);
            continue;
          }
          preferredExRef.current = ex;
          return { resp, exchange: resp.exchange || ex };
        } catch (e) {
          lastErr = e;
        }
      }
      throw lastErr ?? new Error('실시세 미연결');
    };

    // ── 글로벌 코인 호가 — 티커를 준 그 거래소에 그대로 물어본다 ──────────
    // ★여태 폰은 이 요청을 아예 안 보냈다★ 백엔드 `/api/futures/orderbook` 은
    //   있고 데스크톱은 이미 쓴다(`coinmarket.ts fetchGlobalOrderbookResult`).
    //   폰만 빈 배열을 그린 채 '호가는 준비 중' 이라고 말했다 — 만들어져 있는
    //   기능을 안 만들었다고 말하는 것이라 고객이 기다린다(§178).
    // ★호가는 부가 정보다★ 실패해도 시세는 그대로 둔다(코인 KR 갈래와 같다).
    // ★거래소를 바꿔 묻지 않는다★ 값을 준 거래소를 화면이 이미 적고 있으므로,
    //   호가만 다른 거래소에서 받아 오면 라벨과 호가가 갈린다.
    const fetchGlobalOrderbook = async (ccxtSymbol: string, exchange: string) => {
      try {
        const resp = (await api.get<GlobalOrderbookResp>(
          `/api/futures/orderbook/${encodeURIComponent(ccxtSymbol)}`
          + `?exchange=${encodeURIComponent(exchange)}&limit=15`,
        )).data;
        if (cancelled) return;
        const v = judgeGlobalOrderbook(ccxtSymbol, resp);
        if (v.ok) {
          setOrderbookNote(null);
          setAsks(v.asks);
          setBids(v.bids);
        } else {
          setOrderbookNote(v.note);
          setAsks([]);
          setBids([]);
        }
      } catch (e) {
        if (cancelled) return;
        setOrderbookNote(globalOrderbookFailNote(e));
        setOrderbookStaleNote(null);
        setAsks([]);
        setBids([]);
      }
    };

    // ── 코인 선물 (글로벌 거래소 공개 실시세) ─────────────────────────────
    const fetchFuturesQuote = async () => {
      // 2026-07: 무기한 선물 심볼 정규화 — 'BTC/USDT'(현물형)를 그대로 보내면
      // ccxt가 현물 마켓으로 해석해 '선물 탭에 현물 시세'가 표시됐음.
      // 데스크톱 coinmarket.ts toCcxtSymbol과 동일하게 ':USDT'를 붙여 perp 조회.
      const perp = code.includes(':') ? code : `${code}:USDT`;
      // source=public 실시세만 사용 — mock 폴백은 화면에 절대 노출하지 않는다
      const { resp, exchange } = await fetchGlobalTicker(
        perp,
        (r) => acceptGlobalTicker('futures', r),
      );
      const t = resp.ticker!;
      applyStock({
        price: t.last ?? 0,
        change: t.change ?? 0,
        changePct: t.percentage ?? 0,
        volume: t.quoteVolume ?? 0,
        open: t.open ?? undefined,
        high: t.high ?? undefined,
        low: t.low ?? undefined,
      });
      if (cancelled) return;
      // ★값을 준 거래소를 화면이 그대로 적는다★ 종목 목록은 'Binance Futures' 인데
      //   값이 OKX 면 라벨과 값이 갈린다 — 그것을 화면이 밝히게 한다(§178).
      setQuoteExchange(exchangeDisplayName(exchange));
      await fetchGlobalOrderbook(perp, exchange);
    };

    // ── 코인 현물 (글로벌 거래소 공개 실시세) ─────────────────────────────
    const fetchSpotQuote = async () => {
      // ★선물 갈래와 정확히 반대다★ 저쪽은 ':USDT' 를 **붙이는** 것이 일이고,
      //   여기는 **붙으면 안 된다**. 백엔드(`futures.py:market_type_for`)가
      //   콜론 유무로 시장을 고르기 때문에, 붙이면 현물 라벨 아래 선물 값이 온다.
      const sym = toSpotCcxtSymbol(code);
      if (!sym) throw new Error('현물 심볼을 알 수 없음');
      // ★서버가 '현물을 읽었다' 고 밝힌 응답만 쓴다★ 운영 서버가 아직 현물
      //   갈래 없는 버전이면 `market_type` 이 없거나 'future' 로 온다 — 그때
      //   값을 그리면 **선물 가격에 현물 라벨**을 다는 셈이라(§178) 차라리
      //   '시세 연결 실패' 로 남긴다. mock 폴백도 화면에 절대 쓰지 않는다.
      //   ★거래소를 바꿔 가며 두드려도 이 잣대는 그대로다★ — OKX 가 값을 줘도
      //   그 응답이 현물이라고 밝히지 않으면 쓰지 않는다.
      const { resp, exchange } = await fetchGlobalTicker(sym, (r) =>
        acceptGlobalTicker('spot', r),
      );
      const t = resp.ticker!;
      applyStock({
        price: t.last ?? 0,
        change: t.change ?? 0,
        changePct: t.percentage ?? 0,
        volume: t.quoteVolume ?? 0,
        open: t.open ?? undefined,
        high: t.high ?? undefined,
        low: t.low ?? undefined,
      });
      if (cancelled) return;
      setQuoteExchange(exchangeDisplayName(exchange));
      // 티커 라우트는 호가를 주지 않는다 — 합성하지 않고 **호가 라우트에 따로 묻는다**.
      await fetchGlobalOrderbook(sym, exchange);
    };

    // ── 해외주식 ──────────────────────────────────────────────────────────
    // ★한 라우트가 전부다★ 백엔드가 Yahoo 근실시간 → FDR 일봉 순으로 이미 폴백하고,
    //   무엇으로 답했는지를 `source`·`market_state` 로 밝힌다. 폰은 고르지 않고
    //   **받은 대로** 배지를 가른다(`lib/usStockQuote`).
    // ★호가는 묻지 않는다★ 해외주식 호가 라우트는 백엔드에 없다(grep 0건).
    //   없는 것을 두드려 놓고 「연결 실패」라 말하지 않고, 없다고 적는다.
    const fetchUsQuote = async () => {
      lastRoute = {
        label: '해외주식 시세',
        path: `/api/market/quote?asset=us_stock&symbol=${encodeURIComponent(code)}`,
      };
      const resp = (await fetchMarketQuote('us_stock', code)).data as UsQuoteResp;
      const v = judgeUsQuote(code, resp);
      if (cancelled) return;
      // 200 으로 왔지만 쓸 수 없는 응답이다 — 사유를 들고 실패로 간다.
      // (`tick` 의 catch 가 `quoteFailNote` 로 화면 문장을 만든다.)
      if (!v.ok) throw new Error(v.reason);
      applyStock({
        price: v.price,
        change: v.change,
        changePct: v.changePct,
        volume: v.volume,
        // ★store 에는 출처를 싣지 않는다★ 이 칸은 주문 폼(`lib/phoneOrderTarget`)이
        //   지정가 씨앗값에 단서를 붙이려고 읽는 것인데, 그 폼은 국내주식 전용이라
        //   해외주식에는 할 말이 없다(`cls !== 'stock'` 에서 이미 막는다).
        //   `applyStock` 기본값 `undefined`(모른다) 를 그대로 둔다.
      });
      setPriceSource(v.priceSource);
      setPriceNote(v.priceNote);
      setOrderbookNote(US_ORDERBOOK_NOTE);
      setOrderbookStaleNote(null);
      setAsks([]);
      setBids([]);
    };

    const tick = async () => {
      if (inFlight) return;
      inFlight = true;
      lastRoute = null;
      try {
        if (assetClass === 'crypto') await fetchCryptoQuote();
        else if (assetClass === 'futures') await fetchFuturesQuote();
        else if (assetClass === 'spot') await fetchSpotQuote();
        else if (assetClass === 'us_stock') await fetchUsQuote();
        else await fetchStockQuote();
        if (!cancelled) {
          setStatus('live');
          setUpdatedAt(new Date());
          setQuoteNote(null);
        }
      } catch (e) {
        if (!cancelled) {
          setStatus('error');
          // ★사유를 버리지 않는다(§178)★ 여태 이 catch 가 예외를 통째로 버려서,
          // 세션이 만료됐든 서버가 절전에서 깨어나는 중이든 화면은 늘
          // '백엔드 연결을 확인해 주세요' 였다.
          setQuoteNote(quoteFailNote(lastRoute, e));
          // 값이 없으면 거래소도 말하지 않는다 — 낡은 거래소 이름이 실패 화면에
          // 남으면 '저 거래소에서 받고 있다' 로 읽힌다. 출처 배지도 같은 이유로 지운다.
          setQuoteExchange(null);
          setPriceNote(null);
        }
      } finally {
        inFlight = false;
      }
    };

    // 이펙트가 다시 도는 순간 앱이 이미 백그라운드일 수 있다(예: 뒤로 간 채
    // 종목이 바뀐 경우). 그때 타이머를 걸면 멈출 이벤트가 더 오지 않는다.
    let last: AppStateStatus = AppState.currentState;
    if (isAwake(last)) {
      tick();
      timer = setInterval(tick, POLL_MS);
    }

    const onAppState = (s: AppStateStatus) => {
      const action = pollAction(last, s);
      last = s;
      if (action === 'stop') {
        // 앱이 뒤로 갔다 — 아무도 안 보는 화면에 7초마다 시세를 받지 않는다.
        if (timer) { clearInterval(timer); timer = null; }
        return;
      }
      if (action === 'poll') {
        // 잠깐 'inactive' 였을 뿐이다 — 화면은 계속 보였고 값도 계속 들어왔다.
        // 여기서 refresh() 를 하면 멀쩡한 호가창을 비우게 된다.
        if (timer === null) timer = setInterval(tick, POLL_MS);
        return;
      }
      // 'restart' — 백그라운드에서 돌아왔다.
      // ★이펙트를 통째로 다시 돌린다★ 타이머만 다시 걸면 안 된다.
      //   뒤로 가는 순간 요청이 날아가 있었다면 그 응답은 영영 오지 않을 수도
      //   있고(JS 정지), 그러면 `inFlight` 가 true 로 굳어 **이후 모든 틱이
      //   조용히 건너뛰어진다** — 화면은 낡은 값에 '실시세' 배지를 단 채 멈춘다.
      //   `refresh()` 는 정리 함수를 태워 그 요청을 버리고(`cancelled`) 새
      //   상태로 다시 시작한다 — 배지도 '불러오는 중'으로 정직하게 돌아간다.
      refresh();
    };
    const sub = AppState.addEventListener('change', onAppState);

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      sub.remove();
    };
    // setStock 은 Provider 의 useState setter — 안정 참조
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, assetClass, refreshKey, isFocused, refresh]);

  return {
    status, asks, bids, updatedAt, quoteExchange, orderbookNote, orderbookStaleNote,
    quoteNote, priceSource, priceNote, refresh,
  };
}
