import { useState, useEffect, useCallback, useRef } from "react";
import { API_BASE, WS_BASE } from "@/lib/config";
import { appendObserved, EMPTY_SPARKS, observedSpark, type ObservedSparks } from "@/lib/observedSpark";
/* ★캔들 응답을 ⟪서버가 실제로 주는 모양⟫ 으로 읽고, 못 읽은 회에는 사유를 적는 한 벌★
   종전 이 화면은 `data.candles` 를 읽었는데 이 라우트는 ⟪껍데기 없는 배열⟫ 을 준다 —
   그래서 `setCandles` 가 한 번도 불리지 않았고 차트는 영원히 격자 세 줄이었다(§178).
   요청하는 주기와 화면에 적는 이름표도 저 한 벌이 ★같이★ 낸다(갈라지면 또 거짓이 된다). */
import {
  candleChartView,
  candleIntervalLabel,
  parseCandleList,
  CRYPTO_CANDLE_COUNT,
  CRYPTO_CANDLE_INTERVAL,
  type CandleBar,
  type CandleLoadState,
} from "@/lib/cryptoCandles";
/* ★호가·현재가가 「고객이 고른 거래소」 를 따르게 하는 한 벌★
   종전 이 화면은 ⑴ 호가 요청에 `exchange` 를 안 실어(서버 기본값=업비트) 빗썸·코인원
   고객에게 ★업비트 호가★ 를 보여 주고 ⑵ 그 호가를 `selectCoin` 안에서만 받아 거래소만
   바꾼 회에는 앞 거래소 호가를 남겼고 ⑶ 업비트 업스트림 웹소켓(`/ws/coin`)의 틱을
   ★거래소와 무관하게★ 적용해 REST 가 빗썸에서 받아 온 값을 업비트 값으로 덮었다. */
import {
  orderbookView,
  parseOrderbookSides,
  spotSourceNote,
  upbitTickApplies,
  EMPTY_SIDES,
  type OrderbookLoadState,
  type OrderbookSides,
} from "@/lib/cryptoOrderbook";
/* ★지정가 칸의 주인이 누구인지 판단하는 한 벌★
   종전 이 화면은 시세 폴링(5초)이 `setPrice(String(updated.price))` 로 칸을 ⟪조건
   없이⟫ 덮었다 — 고객이 지정가를 적어도 · 호가를 눌러 골라도 5초 안에 시세로
   되돌아갔고, 그 상태로 주문을 누르면 ⟪고객이 고르지 않은 가격⟫ 이 실주문 본문에
   실렸다(`/api/crypto/order` → `buy_limit(market, req.price or 0, qty)`). */
import {
  autoLimitPrice,
  customerLimitPrice,
  limitPriceResetOffer,
  limitPriceSubmitError,
  quoteClickLimitPrice,
  tickLimitPrice,
  EMPTY_LIMIT_PRICE,
} from "@/lib/limitPriceField";
/* ★잔고를 ⟪물어본 결과⟫ 로만 적게 하는 한 벌★
   종전 이 화면은 ⑴ `/api/crypto/balance` 에 토큰을 0건 싣고(운영 403 실측) 그 실패를
   「KRW 0원」·「보유현황 +0.00%」·수량 0 으로 바꿔 적었고 ⑵ 계약에 없는 칸(`data.krw`·
   `avg_price`)을 읽어 토큰이 실려도 ★언제나 0★ 이었다. */
import {
  balanceGap,
  balanceHttpNote,
  buyPctQuantity,
  holdingValuationText,
  holdingsView,
  krwBalanceView,
  parseCryptoBalance,
  sellPctQuantity,
  BALANCE_FAIL_NOTE,
  type BalanceAnswer,
  type CryptoAccount,
} from "@/lib/cryptoBalance";
/* 인증 fetch — 401 이면 refresh 로 한 번 재시도하고, 끝까지 실패하면 그 401 을 돌려준다. */
import { authFetch } from "@/lib/auth";
/* ★주문 자리가 ⟪할 수 없는 일⟫ 을 할 수 있는 것처럼 서 있지 않게 하는 한 벌★
   종전 이 화면은 ⑴ 주문 요청에 로그인 정보를 ★0개★ 싣고(맨 `fetch` — 라우트는
   `Depends(get_current_user)`) ⑵ 그 거절을 ★영문 「Not authenticated」★ 로 적었다 —
   ⟪주문이 안 나갔다⟫ 는 말이 0글자라 돈이 움직였는지 알 길이 없었다. 그리고
   ⑶ 첫 화면의 탭(「탭비트⭐」)은 백엔드가 주문 어댑터를 아예 모르는 거래소다.
   ★2026-10-18 — 토니 승인으로 ⑴·⑵ 가 열렸다★ `handleOrder` 가 이제 `authFetch` 를
   써서 `Authorization` 머리를 싣는다. ⑶ 은 그대로다(「탭비트⭐」 는 여전히 닫혀 있다 —
   판정은 아래 `spotOrderGate` 한 벌 그대로). */
import {
  spotOrderFailText,
  spotOrderGate,
  SPOT_ORDER_NETWORK_NOTE,
} from "@/lib/cryptoSpotOrderGate";
/* ★호가 한 줄이 ⟪쏓인 수량⟫ 을 정직하게 적게 하는 한 벌★
   종전 이 화면은 ⓑ 수량을 ⟪소수 세 자리⟫ 로 적어 BTC 처럼 한 칸이 0.001 아래인 호가를
   ★「0.000」★ 으로 보여 ⟪그 가게엔 아무것도 없다⟫ 고 읽히게 했고, 알트처럼 한 칸이
   수만~수백만 개일 때는 `2000000.000` 처럼 3자리 구분 0개로 적었으며
   ⓒ 깊이 마대 폭을 ⟪수량 × 10 을 80 에서 자른 값⟫ — ⟪절대 수량⟫ 에 바로 비례해
   BTC 는 모든 줄이 0픽셀 · 알트는 모든 줄이 80% 로 포화도게 만들었다. */
import {
  orderbookDepthMax,
  orderbookDepthPct,
  orderbookQtyText,
} from "@/lib/orderbookDepth";
/* ★같은 호가창의 ⟪가격⟫ 칸도 폰·PC 와 다른 글자였다★
   종전 이 화면의 가격 글자는 1 미만을 ⟪언제나 `toFixed(6)`⟫ 로 적어, 같은 업비트
   호가를 ⟪웹 `0.144000` · 폰·PC `0.144`⟫ 로 보여 줬다(2026-10-15 업비트 실시세로
   쟀다 — 1원 미만 10종목의 실제 호가 600칸 중 ★522칸★ 이 두 가지 글자였다).
   이 줄은 누르면 지정가 칸에 그 가격이 꽂히는 줄이라(`onOrderbookClick`), 고객은
   ⟪어느 쪽이 맞는 가격인가⟫ 를 골라야 했다.
   ★원화 ⟪금액⟫ 은 이 한 벌이 아니다★ 아래 `fmtKrw`·`formatKrwAmount` 다.
   ★정정(2026-10-15)★ 종전 이 자리에 「이 회차는 그쪽을 재지 않았다」 고 적었는데,
   다음 회차가 ★쟀고 갈려 있었다★ — 바로 아래 주석이 그 수다(§178). */
import { formatCoinPrice } from "@/lib/coinPriceText";
/* ★원화 ⟪금액⟫ 도 폰·PC 와 다른 글자였다★
   아래 `fmtKrw` 는 1 미만을 ⟪언제나 `toFixed(6)`⟫ 로 적어, 먼지 보유의 평가금액을
   ⟪웹 `0.000000원` · 폰·PC `0원`⟫ 으로 보여 줬다(2026-10-15 업비트 실시세로 쟀다 —
   KRW 295종목을 1개씩 든 계좌로 세니 6종목이 갈렸고 1원 이상 289종목은 전부 같았다).
   ★원화 잔고 줄은 아직 `fmtKrw` 다★ 그 값은 반올림을 안 태운 실수라 판단이 다르다 —
   사유는 `coinKrwText.ts` 머리말에 적어 두었다. */
import { formatKrwAmount } from "@/lib/coinKrwText";
/** ★머리줄·호가 가운데줄·하단 정보바가 ⟪받은 적 없는 시세⟫ 를 수로 적지 않게 하는 한 벌★
 *  씨앗값 `DEFAULT_TICKER`(`price: 0`)가 남은 회에 종전 화면은 「0 ▲0.00% 거래대금 0」 을
 *  ★상승 빨강★ 으로 적고 「● 실시간」 까지 띄웠다 — 형제 호가창 둘은 이미 `—` 로 닫혀 있었다. */
import { cryptoHeadView } from "@/lib/cryptoHeadQuote";

// ── 타입 ──────────────────────────────────────────────────────────────────────

interface CoinTicker {
  symbol: string;
  name: string;
  price: number;
  change24h: number;
  volume24h: number;
  sparkline?: number[]; // 이 화면이 ⟪실제로 관측한⟫ 최근 가격들(난수가 아니다)
  favorited?: boolean;
}


// ★난수 14점을 추이선으로 그리던 `makeSpark` 를 없앴다(§178)★
// 추이선은 `lib/observedSpark.ts` 가 모은 ⟪폴링으로 실제 받은 가격⟫ 으로만 세운다.

// ── 초기 기본값 (API 로드 전 빈 상태) ──────────────────────────────────────────

const DEFAULT_TICKER: CoinTicker = {
  symbol: "BTC", name: "비트코인", price: 0, change24h: 0, volume24h: 0, sparkline: [], favorited: false,
};

// ── 포맷 헬퍼 ─────────────────────────────────────────────────────────────────

// ★거래대금 표기는 한 벌로 옮겼다★ `cryptoHeadQuote.formatCoinVolume` —
// 수를 적을지 말지(`—`)를 ⟪같은 곳⟫ 에서 정해야 또 0 을 적지 않는다.

/** ★이제 ⟪원화 잔고⟫ 한 줄만 쓴다★ 평가금액·총 평가·주문 총액은 폰·PC 와 같은
 *  한 벌 `formatKrwAmount`(`lib/coinKrwText.ts`)로 옮겼다 — 1 미만에서 이 함수의
 *  `toFixed(6)` 이 「0.000000원」 을 적어 폰·PC 의 「0원」 과 갈렸다.
 *  ★새 자리에 걸지 마라★ 가격은 `formatCoinPrice`, 금액은 `formatKrwAmount` 다. */
function fmtKrw(n: number): string {
  if (n >= 1_000_000) return n.toLocaleString("ko-KR");
  if (n >= 1_000)     return n.toLocaleString("ko-KR");
  if (n < 1)          return n.toFixed(6);
  return n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
}

// ── 스파크라인 SVG ─────────────────────────────────────────────────────────────

function SparkLine({ data, up }: { data: number[]; up: boolean }) {
  if (!data || data.length < 2) return null;
  const W = 44, H = 16;
  const min = Math.min(...data), max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * W;
    const y = H - ((v - min) / range) * (H - 2) - 1;
    return `${x},${y}`;
  }).join(" ");
  const color = up ? "#f59e0b" : "#4488ff";
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="flex-shrink-0">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

const EXCHANGES = ["탭비트⭐", "업비트", "빗썸", "코인원"] as const;
type Exchange = typeof EXCHANGES[number];

/** 고객이 고른 거래소 → 백엔드 `exchange` 코드. ★시세와 캔들이 같은 값을 쓴다★
 *  (갈라지면 한 화면의 목록과 차트가 서로 다른 거래소를 말한다). */
function exchangeKey(ex: Exchange): string {
  return ex === "업비트" ? "upbit" : ex === "빗썸" ? "bithumb" : ex === "코인원" ? "coinone" : "tapbit";
}

// ── 메인 컴포넌트 ─────────────────────────────────────────────────────────────

export default function CryptoTrading() {
  const [exchange, setExchange]       = useState<Exchange>("탭비트⭐");
  const [tickers, setTickers]         = useState<CoinTicker[]>([]);
  // ★추이선의 재료 — 폴링이 실제로 가져온 가격만 쌓인다(난수 0점)★
  // 그림은 `tickers.sparkline` 으로 나가므로 따로 렌더를 깨울 필요가 없다 → ref.
  const sparksRef = useRef<ObservedSparks>(EMPTY_SPARKS);
  const [selected, setSelected]       = useState<CoinTicker>(DEFAULT_TICKER);
  const [orderbook, setOrderbook]     = useState<OrderbookSides>(EMPTY_SIDES);
  // ★호가도 캔들처럼 ⟪받는 중 / 못 받았다 / 받은 게 없다⟫ 를 고객이 구별할 수 있게 한다★
  const [obState, setObState]         = useState<OrderbookLoadState>("loading");
  const [obFailNote, setObFailNote]   = useState<string>("");
  const [candles, setCandles]         = useState<CandleBar[]>([]);
  // ★「아직 받는 중」·「못 받았다」·「받은 게 없다」 를 고객이 구별할 수 있게 한다★
  const [candleState, setCandleState] = useState<CandleLoadState>("loading");
  /* ★잔고는 ⟪값⟫ 이 아니라 ⟪답⟫ 으로 든다★ `null` = 아직 안 물어봤다 ·
     `known:false` = 물어봤고 못 얻었다(사유가 함께 있다) · `known:true` = 얻었다. */
  const [balanceAns, setBalanceAns]   = useState<BalanceAnswer<CryptoAccount> | null>(null);
  // 주문 유형: 지정가/시장가만 제공. '예약' 버튼은 실제로는 지정가로 전송되어 오인 유발 → 제거
  // (예약매매는 사전동의 기반 예약매매(ScheduledStrategy) 메뉴 경로를 이용)
  const [orderType, setOrderType]     = useState<"limit" | "market">("limit");
  const [side, setSide]               = useState<"buy" | "sell">("buy");
  /* ★칸의 ⟪글자⟫ 와 ⟪주인⟫ 을 한 상태로 든다★ 폴링이 함수형 갱신으로 ⟪지금의 주인⟫ 을
     읽어야 하는데, 폴링 useEffect 의 클로저는 `price` 를 낡은 값으로 붙든다. */
  const [priceField, setPriceField]   = useState(EMPTY_LIMIT_PRICE);
  const price = priceField.value;
  const [quantity, setQuantity]       = useState<string>("");
  const [orderMsg, setOrderMsg]       = useState<string>("");
  const [loading, setLoading]         = useState(false);
  const [filterFav, setFilterFav]     = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  // ── 잔고 실데이터 fetch ───────────────────────────────────────────────
  /* ★토큰을 싣는다★ 이 라우트는 `Depends(get_current_user)` 다 — 종전에는 맨 `fetch` 라
     운영에서 ★HTTP 403★ 였고(2026-10-15 실측) 그 실패가 「0원」 으로 나갔다.
     ★주문(`/api/crypto/order`)은 손대지 않았다★ 그건 실자금이라 ⟪소유자 판단⟫ 이다. */
  const fetchBalance = useCallback(async () => {
    let res: Response;
    try {
      res = await authFetch("/api/crypto/balance");
    } catch {
      // 네트워크 자체가 안 된 회. ⟪0원⟫ 이 아니라 ⟪못 물어봤다⟫ 다.
      setBalanceAns(balanceGap(BALANCE_FAIL_NOTE));
      return;
    }
    const httpNote = balanceHttpNote(res.status);
    if (httpNote) {
      setBalanceAns(balanceGap(httpNote));
      return;
    }
    const data = await res.json().catch(() => null);
    setBalanceAns(parseCryptoBalance(data));
  }, []);

  useEffect(() => {
    fetchBalance();
    const id = setInterval(fetchBalance, 30000);
    return () => clearInterval(id);
  }, [fetchBalance]);

  const selectCoin = useCallback((ticker: CoinTicker) => {
    setSelected(ticker);
    setPriceField(autoLimitPrice(ticker.price));
    setOrderMsg("");

    // 호가·캔들은 ⟪거래소·종목⟫ 이 바뀔 때마다 아래 useEffect 들이 받는다 —
    // 여기서 받으면 거래소만 바꾼 회에 ★앞 거래소의 호가·봉⟫ 이 그대로 남는다.
    // (호가는 2026-10-15 까지 여기서만 받았고, `exchange` 를 안 실어 업비트로 갔다.)

    // WebSocket exists, subscribe to this market
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const market = `KRW-${ticker.symbol}`;
      wsRef.current.send(JSON.stringify({ action: "subscribe", market }));
    }
  }, []);

  // ── REST Ticker Polling ────────────────────────────────────────────────
  useEffect(() => {
    const exKey = exchangeKey(exchange);
    const fetchTickers = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/crypto/tickers?exchange=${exKey}`);
        if (res.ok) {
          const data: CoinTicker[] = await res.json();
          if (data.length > 0) {
            // ★관측을 먼저 쌓고, 그 관측만 추이선으로 넘긴다★
            const nextSparks = appendObserved(sparksRef.current, exKey, data);
            sparksRef.current = nextSparks;
            const enriched = data.map(d => ({ ...d, sparkline: observedSpark(nextSparks, d.symbol) }));
            setTickers(enriched);
            const updated = enriched.find(d => d.symbol === selected.symbol);
            if (updated) {
              setSelected(updated);
              // ★주인이 고객이면 ⟪같은 객체⟫ 가 돌아와 다시 그리지도 않는다★
              setPriceField(f => tickLimitPrice(f, updated.price));
            }
          }
        }
      } catch { /* API 실패 */ }
    };
    fetchTickers();
    const id = setInterval(fetchTickers, 5000);
    return () => clearInterval(id);
  }, [exchange, selected.symbol]);

  // ── 캔들(OHLCV) — 거래소·종목이 바뀔 때마다 다시 받는다 ────────────────
  // ★종전에는 `data.candles` 를 읽어 ⟪한 번도⟫ 봉이 들어오지 않았다★
  //   이 라우트(`GET /api/crypto/candles/{market}`)는 껍데기 없는 배열을 준다.
  // ★`exchange` 도 실어 보낸다★ 안 실으면 서버 기본값(업비트)이라, 빗썸·코인원을
  //   고른 고객이 같은 화면에서 ⟪다른 거래소의 봉⟫ 을 봤다.
  useEffect(() => {
    const exKey = exchangeKey(exchange);
    const symbol = selected.symbol;
    let alive = true;
    setCandleState("loading");
    setCandles([]);
    const qs = `interval=${CRYPTO_CANDLE_INTERVAL}&count=${CRYPTO_CANDLE_COUNT}&exchange=${exKey}`;
    fetch(`${API_BASE}/api/crypto/candles/${symbol}?${qs}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(data => {
        if (!alive) return;
        setCandles(parseCandleList(data));
        setCandleState("ready");
      })
      .catch(() => {
        if (!alive) return;
        setCandles([]);
        setCandleState("failed"); // ★사유를 화면이 적는다 — 빈 격자로 두지 않는다★
      });
    return () => { alive = false; };
  }, [exchange, selected.symbol]);

  // ── 호가 — ★고른 거래소에서★ 받는다 ───────────────────────────────────
  // ★종전에는 `selectCoin` 안에서 ⟪쿼리 없이⟫ 한 번만 받았다★ 그 라우트의 기본값이
  //   `exchange="upbit"`(`crypto.py:681`)라 빗썸·코인원 고객도 업비트 호가를 봤고,
  //   거래소만 바꾼 회에는 앞 거래소 호가가 그대로 남았다. 호가를 누르면 지정가 칸에
  //   그 값이 꽂히므로(`onOrderbookClick`) ⟪남의 거래소 호가로 주문가를 정하던 것⟫ 이다.
  // ★빗썸·코인원은 업비트 소켓을 쓸 수 없어 REST 를 주기로 다시 받는다★ 업비트 갈래
  //   (업비트 등)는 아래 소켓이 살아 있으니 한 번만 받는다 — 요청 수가 늘지 않는다.
  useEffect(() => {
    const exKey = exchangeKey(exchange);
    const symbol = selected.symbol;
    let alive = true;
    setObState("loading");
    setOrderbook(EMPTY_SIDES);
    setObFailNote("");
    const fetchOrderbook = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/crypto/orderbook/${symbol}?exchange=${exKey}`);
        if (!alive) return;
        if (res.ok) {
          setOrderbook(parseOrderbookSides(await res.json()));
          setObState("ready");
          return;
        }
        // ★사유는 서버가 안다★ 503 의 `detail` 이 고객 화면의 둘째 줄이다(`crypto.py`).
        let detail = "";
        try { detail = String(((await res.json()) as { detail?: unknown }).detail ?? ""); } catch { /* 본문 없음 */ }
        if (!alive) return;
        setOrderbook(EMPTY_SIDES);
        setObFailNote(detail);
        setObState("failed");
      } catch {
        if (!alive) return;
        setOrderbook(EMPTY_SIDES);
        setObFailNote(""); // 알아낸 사유가 없다 — 지어내지 않는다(§178)
        setObState("failed");
      }
    };
    fetchOrderbook();
    if (upbitTickApplies(exKey)) return () => { alive = false; };
    const id = setInterval(fetchOrderbook, 3000);
    return () => { alive = false; clearInterval(id); };
  }, [exchange, selected.symbol]);

  // ── WebSocket 실시간 호가 ─────────────────────────────────────────────
  // ★업비트 틱을 ⟪업비트 값을 보여 주는 탭⟫ 에만 적용한다★ 이 소켓의 업스트림은
  //   `wss://api.upbit.com/websocket/v1` 하나다(`broker_hub.py:603`) — 빗썸·코인원 탭에서
  //   열어 두면 REST 가 그 거래소에서 받아 온 시세·호가를 ★업비트 값으로 덮는다★.
  useEffect(() => {
    if (!upbitTickApplies(exchangeKey(exchange))) {
      wsRef.current = null; // 이 탭은 소켓을 열지 않는다(`selectCoin` 의 구독도 건너뛴다)
      return;
    }
    const wsUrl = `${WS_BASE}/ws/coin`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      // Subscribe to currently selected market
      if (selected.symbol) {
        ws.send(JSON.stringify({ action: "subscribe", market: `KRW-${selected.symbol}` }));
      }
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'coin_ticker' && msg.market) {
          const symbol = msg.market.replace('KRW-', '');
          const price = msg.price;

          // Update selected ticker price if it's the current symbol
          setSelected(prev => {
            if (prev.symbol === symbol) {
              return { ...prev, price, change24h: msg.change_rate * 100 };
            }
            return prev;
          });

          // Update in tickers list
          setTickers(prev => prev.map(t =>
            t.symbol === symbol ? { ...t, price, change24h: msg.change_rate * 100 } : t
          ));
        } else if (msg.type === 'coin_orderbook' && msg.market) {
          const symbol = msg.market.replace('KRW-', '');
          if (symbol === selected.symbol) {
            // 소켓은 수량 칸을 `size` 로 준다(REST 는 `quantity`) — 한 벌이 둘 다 읽는다.
            setOrderbook(parseOrderbookSides(msg));
            setObState("ready");
          }
        }
      } catch {
        // parse error — ignore
      }
    };

    ws.onerror = () => {
      ws.close();
    };

    ws.onclose = () => {
      wsRef.current = null;
    };

    return () => {
      ws.close();
    };
    // 거래소가 바뀌면 다시 판단한다 — 빗썸·코인원으로 가면 소켓을 닫아야 한다.
  }, [exchange, selected.symbol]);

  const onOrderbookClick = (p: number) => setPriceField(quoteClickLimitPrice(p));

  /* ★주문 자리를 ⟪누르기 전에⟫ 가른다★ 어댑터가 없는 거래소(현재 「탭비트⭐」)와,
     요청에 로그인 정보가 안 실리는 ⟪화면 전체의 제약⟫ 을 같은 한 벌이 판단·서술한다. */
  const orderGate = spotOrderGate(exchangeKey(exchange), exchange);

  const handleOrder = async () => {
    /* ★닫힌 자리에서는 요청을 보내지 않는다★ 버튼도 `disabled` 지만, 자리가 닫힌
       사유를 ⟪누른 뒤⟫ 에도 같은 글자로 말한다(화면이 두 말을 하지 않는다). */
    if (!orderGate.open) {
      setOrderMsg(`❌ ${orderGate.note}`);
      return;
    }
    if (!quantity || parseFloat(quantity) <= 0) {
      setOrderMsg("❌ 수량을 입력하세요");
      return;
    }
    /* ★지정가인데 가격이 비었거나 0 이하면 ⟪누르기 전에⟫ 막는다(§178)★
       종전에는 `parseFloat(price)` 를 검증 없이 실었다 — 칸이 비면 `NaN` 이고
       `JSON.stringify({price: NaN})` 은 ⟪조용히⟫ `price: null` 을 만든다. 백엔드는
       `req.price or 0` 이라 ★가격 0 지정가 주문★ 이 실제로 나갈 길이었다(실자금). */
    const priceError = limitPriceSubmitError(orderType, price);
    if (priceError) {
      setOrderMsg(`❌ ${priceError}`);
      return;
    }
    setLoading(true);
    try {
      /* ★요청 주소·본문 모양은 그대로다 — 바뀐 것은 ⟪머리⟫ 뿐이다★ 토니가 웹 코인
         주문을 열라고 승인했다(2026-10-18) — `fetch` 를 `authFetch` 로 바꿔
         `Authorization` 머리를 싣는다. 가격 0 지정가는 위에서 이미 막혔다. */
      const res = await authFetch(`${API_BASE}/api/crypto/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: selected.symbol,
          side,
          quantity: parseFloat(quantity),
          price: orderType === "market" ? undefined : parseFloat(price),
          order_type: orderType,
        }),
      });
      const data = await res.json().catch(() => null);
      setOrderMsg(res.ok
        ? `✅ 주문 접수: ${data?.order_id ?? "번호 없음"}`
        : `❌ ${spotOrderFailText(res.status, data?.detail)}`);
      if (res.ok) fetchBalance();
    } catch {
      setOrderMsg(`❌ ${SPOT_ORDER_NETWORK_NOTE}`);
    }
    setLoading(false);
  };

  /* ★손익률을 더 이상 적지 않는다(§178)★ 매수원가는 이 계약(`CoinBalance`)에 ⟪0개⟫ 다 —
     종전 「+0.00%」 는 `totalCost` 가 늘 0 이라 ★언제나 같은 수⟫ 였고 잰 값이 아니었다.
     그 자리에는 ⟪서버가 잰⟫ 총 평가금액을 적는다. */
  const holdings = holdingsView(balanceAns, formatKrwAmount);
  const krwView = krwBalanceView(balanceAns, fmtKrw);

  // 호가창 — ★호가가 없으면 ⟪현재가 한 줄만 뜬 빈 화면⟫ 이 아니라 사유를 적는다(§178)★
  const obView = orderbookView(obState, orderbook, obFailNote);
  // 깊이 마대의 기준 — ★지금 보이는 줄들 중 가장 두터운 칸★(매도·매수를 함께 견눈다).
  const obDepthMax = orderbookDepthMax(obView.kind === "rows" ? obView : null);

  // ⟪현재가로⟫ — ★고객이 고른 값이 현재가와 다른 회에만 선다(그 밖에는 0픽셀)★
  const priceReset = limitPriceResetOffer(priceField, selected.price);

  // ★모르는 시세를 수로 적지 않는다(§178)★ 씨앗값 `0` 이 남은 회에는 세 자리 모두
  //   `—` 이고 등락·「● 실시간」 은 ★0픽셀★ 이다.
  const headView = cryptoHeadView(selected);

  // 캔들 SVG — ★봉이 없으면 격자를 그리지 않고 사유를 적는다(§178)★
  //   봉 0개에서는 `Math.max(...[])` 가 `-Infinity` 라 축 자체가 성립하지 않는다.
  const candleView = candleChartView(candleState, candles);
  const renderCandles = () => {
    if (candleView.kind === "empty") {
      return (
        <div className="w-full h-full flex items-center justify-center px-3">
          <span className="text-[9px] text-[#666688] text-center leading-relaxed">{candleView.reason}</span>
        </div>
      );
    }
    const candles = candleView.bars;
    const W = 500, H = 140, PAD = 6;
    const highs = candles.map(c => c.high);
    const lows  = candles.map(c => c.low);
    const maxH = Math.max(...highs), minH = Math.min(...lows);
    const range = maxH - minH || 1;
    const toY = (v: number) => PAD + ((maxH - v) / range) * (H - PAD * 2);
    const barW = (W / candles.length) - 1;
    return (
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map(r => (
          <line key={r} x1={0} y1={PAD + r * (H - PAD * 2)} x2={W} y2={PAD + r * (H - PAD * 2)}
            stroke="#1e1e3a" strokeWidth="0.5" />
        ))}
        {candles.map((c, i) => {
          const x = i * (W / candles.length);
          const isUp = c.close >= c.open;
          const color = isUp ? "#ef4444" : "#3b82f6";
          const bodyTop = toY(Math.max(c.open, c.close));
          const bodyH = Math.max(1, Math.abs(toY(c.open) - toY(c.close)));
          return (
            <g key={i}>
              <line x1={x + barW / 2} y1={toY(c.high)} x2={x + barW / 2} y2={toY(c.low)}
                stroke={color} strokeWidth="0.8" />
              <rect x={x + 0.5} y={bodyTop} width={barW - 1} height={bodyH} fill={color} opacity={0.9} />
            </g>
          );
        })}
      </svg>
    );
  };

  const filteredTickers = filterFav ? tickers.filter(t => t.favorited) : tickers;
  /* ★이 탭의 값이 ⟪누구 것인지⟫ 적는다(§178)★ 어댑터가 없는 거래소(현재 「탭비트⭐」)는
     목록 시세·호가·캔들이 전부 ⟪업비트 값⟫ 으로 온다 — 백엔드 세 라우트가 그렇게 떨어진다.
     ★판정과 글자를 같은 한 벌에서 받는다★ 화면이 제 말을 지으면 또 갈라진다.
     업비트·빗썸·코인원 탭에서는 `''` 라 ★0픽셀★ 이다. */
  const spotNote = spotSourceNote(exchangeKey(exchange), exchange);
  const toggleFav = (symbol: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setTickers(prev => prev.map(t => t.symbol === symbol ? { ...t, favorited: !t.favorited } : t));
  };


  return (
    <div className="h-full flex flex-col bg-[#0a0a14] text-[#e8e8f0] overflow-hidden" style={{ fontSize: 11 }}>

      {/* ── 상단 바: 거래소 탭 + 코인 요약 ────────────────────────────────── */}
      <div className="flex items-center border-b border-[#1e1e3a] bg-[#0d0d1e] flex-shrink-0 h-8">
        {EXCHANGES.map(ex => (
          <button
            key={ex}
            onClick={() => setExchange(ex)}
            className={`px-3 h-full text-[10px] font-bold transition-all flex-shrink-0 border-r border-[#1e1e3a] ${
              exchange === ex
                ? "border-b-2 border-b-[#f59e0b] text-[#f59e0b] bg-[#1a1408]"
                : "text-[#666688] hover:text-[#e8e8f0]"
            }`}
          >
            {ex}
          </button>
        ))}
        <div className="flex-1 px-3 flex items-center gap-3">
          <span className="font-bold font-mono text-[#e8e8f0]" style={{ fontVariantNumeric: "tabular-nums" }}>
            {selected.symbol}/KRW
          </span>
          <span className={`font-bold font-mono text-[12px] ${headView.known ? "text-[#f59e0b]" : "text-[#666688]"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
            {headView.priceText}
          </span>
          {/* ★등락은 ⟪따로⟫ 묻는다 — 모르는 회에는 이 자리가 0픽셀이다(종전엔 빨간 ▲0.00%)★ */}
          {headView.changeText && (
            <span className={`text-[10px] font-bold font-mono ${headView.changeUp ? "text-[#ef4444]" : "text-[#3b82f6]"}`}
              style={{ fontVariantNumeric: "tabular-nums" }}>
              {headView.changeText}
            </span>
          )}
          <span className="text-[9px] text-[#666688]">거래대금 {headView.volumeText}</span>
        </div>
        <div className={`px-3 text-[9px] font-mono ${headView.known ? "text-[#f59e0b]" : "text-[#666688]"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
          {headView.liveText}
        </div>
      </div>

      {/* ── ⟪이 탭의 가격은 업비트 것이다⟫ — 어댑터가 없는 거래소에서만 선다 ── */}
      {spotNote && (
        <div className="flex-shrink-0 px-3 py-1 bg-[#1a1408] border-b border-[#f59e0b]/40 text-[9px] text-[#f59e0b] leading-snug">
          ⚠ {spotNote}
        </div>
      )}

      {/* ── 메인 3분할 25/50/25 ──────────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden min-h-0">

        {/* ── LEFT 25%: 코인 목록 ───────────────────────────────────────── */}
        <div className="flex flex-col border-r border-[#1e1e3a] overflow-hidden" style={{ width: "25%" }}>
          {/* 헤더 */}
          <div className="flex items-center gap-1 px-2 py-1 bg-[#0d0d1e] border-b border-[#1e1e3a] flex-shrink-0">
            <button
              onClick={() => setFilterFav(f => !f)}
              className={`text-[9px] px-1.5 py-0.5 rounded transition-colors ${filterFav ? "bg-[#f59e0b]/20 text-[#f59e0b]" : "text-[#666688] hover:text-[#f59e0b]"}`}
            >
              ★ 즐겨찾기
            </button>
            <div className="flex-1" />
            <span className="text-[8px] text-[#666688]">등락률</span>
          </div>

          {/* 목록 */}
          <div className="flex-1 overflow-y-auto">
            {filteredTickers.map(t => (
              <div
                key={t.symbol}
                onClick={() => selectCoin(t)}
                className={`px-2 py-1.5 cursor-pointer border-b border-[#12121e] hover:bg-[#161628] transition-colors ${
                  selected.symbol === t.symbol ? "bg-[#1a1428] border-l-2 border-l-[#f59e0b]" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={e => toggleFav(t.symbol, e)}
                      className={`text-[9px] leading-none ${t.favorited ? "text-[#f59e0b]" : "text-[#333355] hover:text-[#f59e0b]"}`}
                    >★</button>
                    <span className="font-bold text-[10px] text-[#e8e8f0]">{t.symbol}</span>
                  </div>
                  <span className={`text-[9px] font-bold font-mono ${t.change24h >= 0 ? "text-[#ef4444]" : "text-[#3b82f6]"}`}
                    style={{ fontVariantNumeric: "tabular-nums" }}>
                    {t.change24h >= 0 ? "+" : ""}{t.change24h.toFixed(2)}%
                  </span>
                </div>
                <div className="flex items-center justify-between mt-0.5">
                  <span className="text-[9px] text-[#999abb] font-mono" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {formatCoinPrice(t.price)}
                  </span>
                  {t.sparkline && (
                    <SparkLine data={t.sparkline} up={t.change24h >= 0} />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── CENTER 50%: 차트 + 주문패널 ───────────────────────────────── */}
        <div className="flex flex-col overflow-hidden min-w-0" style={{ width: "50%" }}>

          {/* 캔들 차트 영역 */}
          <div className="flex-1 bg-[#0a0a14] overflow-hidden relative">
            {/* ★이름표는 ⟪실제로 요청한 주기⟫ 에서 나온다★ 종전엔 「1분봉」 을 박아 두고
                요청에는 `interval` 을 안 실어 서버 기본값(일봉)을 받고 있었다. */}
            <div className="absolute top-1 left-2 text-[8px] text-[#444466] z-10">
              {candleIntervalLabel(CRYPTO_CANDLE_INTERVAL)}
            </div>
            <div className="w-full h-full pt-4">
              {renderCandles()}
            </div>
          </div>

          {/* 주문 패널 (center bottom) */}
          <div className="flex-shrink-0 border-t border-[#1e1e3a] bg-[#0d0d1e] p-2">
            {/* 주문 유형 + 매수/매도 */}
            <div className="flex gap-1 mb-2">
              {/* 주문 유형 */}
              <div className="flex bg-[#12121e] rounded overflow-hidden border border-[#1e1e3a]">
                {(["limit", "market"] as const).map(t => (
                  <button key={t} onClick={() => setOrderType(t)}
                    className={`px-2 py-1 text-[9px] transition-colors ${
                      orderType === t ? "bg-[#f59e0b] text-[#0a0a14] font-bold" : "text-[#666688] hover:text-[#e8e8f0]"
                    }`}>
                    {t === "limit" ? "지정가" : "시장가"}
                  </button>
                ))}
              </div>
              <div className="flex-1" />
              {/* 매수/매도 */}
              <button onClick={() => setSide("buy")}
                className={`px-4 py-1 rounded text-[10px] font-bold transition-all ${
                  side === "buy" ? "bg-[#ef4444] text-white" : "bg-[#12121e] text-[#ef4444] border border-[#ef4444]/40"
                }`}>
                매수
              </button>
              <button onClick={() => setSide("sell")}
                className={`px-4 py-1 rounded text-[10px] font-bold transition-all ${
                  side === "sell" ? "bg-[#3b82f6] text-white" : "bg-[#12121e] text-[#3b82f6] border border-[#3b82f6]/40"
                }`}>
                매도
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* 가격 입력 */}
              <div>
                <div className="flex items-center gap-1 mb-0.5">
                  <span className="text-[9px] text-[#666688]">주문가격 (KRW)</span>
                  {orderType !== "market" && priceReset.show && (
                    <button type="button"
                      onClick={() => setPriceField(autoLimitPrice(selected.price))}
                      className="text-[8px] px-1 rounded border border-[#f59e0b]/40 text-[#f59e0b] hover:bg-[#f59e0b]/10 transition-colors">
                      {priceReset.label}
                    </button>
                  )}
                </div>
                {orderType !== "market" ? (
                  <input type="number" value={price} onChange={e => setPriceField(customerLimitPrice(e.target.value))}
                    className="w-full bg-[#12121e] border border-[#1e1e3a] rounded px-2 py-1 text-[10px] text-[#e8e8f0] font-mono focus:outline-none focus:border-[#f59e0b]"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                    placeholder="가격" />
                ) : (
                  <div className="px-2 py-1 bg-[#12121e] border border-[#1e1e3a] rounded text-[9px] text-[#666688]">시장가</div>
                )}
              </div>

              {/* 수량 입력 */}
              <div>
                <div className="text-[9px] text-[#666688] mb-0.5">수량 ({selected.symbol})</div>
                <input type="number" value={quantity} onChange={e => setQuantity(e.target.value)}
                  className="w-full bg-[#12121e] border border-[#1e1e3a] rounded px-2 py-1 text-[10px] text-[#e8e8f0] font-mono focus:outline-none focus:border-[#f59e0b]"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                  placeholder="수량" />
              </div>
            </div>

            {/* 비율 버튼 */}
            <div className="flex gap-1 mt-1.5">
              {["10%", "25%", "50%", "100%"].map((r, i) => {
                const pct = [0.1, 0.25, 0.5, 1][i];
                /* ★못 물어본 회에 수량 0 을 적지 않는다★ 종전에는 잔고를 못 얻어도
                   `0.00000000` 을 칸에 넣어, ⟪잔고가 0원⟫ 인지 ⟪못 물어봤다⟫ 인지
                   구별할 길이 0개였다. 이제 그 회에는 ★사유를 적는다★. */
                return (
                  <button key={r} onClick={() => {
                    const res = side === "buy"
                      ? buyPctQuantity(balanceAns, pct, price)
                      : sellPctQuantity(balanceAns, pct, selected.symbol);
                    if (res.ok) { setQuantity(res.quantity); setOrderMsg(""); }
                    else setOrderMsg(res.note);
                  }}
                    className="flex-1 py-0.5 text-[8px] bg-[#12121e] border border-[#1e1e3a] rounded hover:border-[#f59e0b]/50 text-[#666688] hover:text-[#f59e0b] transition-colors">
                    {r}
                  </button>
                );
              })}
            </div>

            {/* 주문금액 + 주문 버튼 */}
            <div className="flex items-center gap-2 mt-1.5">
              {orderType !== "market" && quantity && price && (
                <div className="text-[9px] text-[#999abb] font-mono flex-1" style={{ fontVariantNumeric: "tabular-nums" }}>
                  총액 {formatKrwAmount(parseFloat(price) * parseFloat(quantity))}원
                </div>
              )}
              <button onClick={handleOrder} disabled={loading || !orderGate.open}
                className={`flex-1 py-1.5 text-[11px] font-bold rounded transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                  side === "buy" ? "bg-[#ef4444] hover:bg-[#dc2626] text-white" : "bg-[#3b82f6] hover:bg-[#2563eb] text-white"
                }`}>
                {loading ? "처리중..." : side === "buy" ? `${selected.symbol} 매수` : `${selected.symbol} 매도`}
              </button>
            </div>

            {/* ★닫힌 자리의 사유를 ⟪누르기 전에⟫ 적는다(§178)★ 종전에는 수량을 치고
                버튼을 눌러야 영문 「Not authenticated」 를 읽었다. 열린 회에는 `''` 라
                ★0픽셀★ 이다 — 없는 경고를 띄우지 않는다. */}
            {!orderGate.open && (
              <div className="mt-1 text-[9px] leading-relaxed px-1.5 py-1 rounded bg-[#2a1a0a] border border-[#f59e0b]/40 text-[#f59e0b]">
                ⚠ {orderGate.note}
              </div>
            )}

            {orderMsg && (
              <div className="mt-1 text-[9px] text-center py-0.5 rounded bg-[#12121e] border border-[#1e1e3a] text-[#999abb]">
                {orderMsg}
              </div>
            )}
          </div>
        </div>

        {/* ── RIGHT 25%: 호가창 + 보유현황 ─────────────────────────────── */}
        <div className="flex flex-col border-l border-[#1e1e3a] overflow-hidden" style={{ width: "25%" }}>

          {/* 호가창 헤더 */}
          <div className="px-2 py-1 bg-[#0d0d1e] border-b border-[#1e1e3a] flex-shrink-0">
            <div className="grid grid-cols-2 text-[8px] text-[#666688]">
              <span>가격 (KRW)</span>
              <span className="text-right">수량</span>
            </div>
          </div>

          {/* 호가창 */}
          <div className="flex-1 overflow-y-auto flex flex-col min-h-0">
            {/* 매도 호가 (역순) */}
            <div className="flex flex-col-reverse">
              {(obView.kind === "rows" ? obView.asks : []).map((a, i) => (
                <div key={i} onClick={() => onOrderbookClick(a.price)}
                  className="grid grid-cols-2 px-2 py-0.5 hover:bg-[#12121e] cursor-pointer border-b border-[#0f0f1e] relative">
                  <div className="absolute right-0 top-0 h-full bg-[#3b82f6]/8"
                    style={{ width: `${orderbookDepthPct(a.quantity, obDepthMax)}%` }} />
                  <span className="text-[#3b82f6] font-mono text-[9px] z-10 relative" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {formatCoinPrice(a.price)}
                  </span>
                  <span className="text-right text-[#666688] font-mono text-[9px] z-10 relative" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {orderbookQtyText(a.quantity)}
                  </span>
                </div>
              ))}
            </div>

            {/* 현재가 */}
            <div className="py-1 px-2 bg-[#1a1428] border-y border-[#f59e0b]/20 text-center flex-shrink-0">
              <span className={`font-bold font-mono text-[12px] ${!headView.changeText ? "text-[#666688]" : headView.changeUp ? "text-[#ef4444]" : "text-[#3b82f6]"}`}
                style={{ fontVariantNumeric: "tabular-nums" }}>
                {headView.priceText}
              </span>
              {headView.changeArrow && (
                <span className="text-[8px] text-[#f59e0b] ml-1">
                  {headView.changeArrow}
                </span>
              )}
            </div>

            {/* ★호가가 없으면 ⟪침목⟫ 하지 않고 사유를 적는다 — 고객은 현재가 한 줄만 뜨면
                ⟪호가가 엇걸려 있는 것⟫ 인지 ⟪못 받은 것⟫ 인지 구분할 길이 0개였다(§178)★ */}
            {obView.kind === "empty" && (
              <div className="flex-1 flex items-center justify-center px-3 py-3 min-h-0">
                <span className="text-[9px] text-[#666688] text-center leading-relaxed">{obView.reason}</span>
              </div>
            )}

            {/* 매수 호가 */}
            {(obView.kind === "rows" ? obView.bids : []).map((b, i) => (
              <div key={i} onClick={() => onOrderbookClick(b.price)}
                className="grid grid-cols-2 px-2 py-0.5 hover:bg-[#12121e] cursor-pointer border-b border-[#0f0f1e] relative">
                <div className="absolute right-0 top-0 h-full bg-[#ef4444]/8"
                  style={{ width: `${orderbookDepthPct(b.quantity, obDepthMax)}%` }} />
                <span className="text-[#ef4444] font-mono text-[9px] z-10 relative" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {formatCoinPrice(b.price)}
                </span>
                <span className="text-right text-[#666688] font-mono text-[9px] z-10 relative" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {orderbookQtyText(b.quantity)}
                </span>
              </div>
            ))}
          </div>

          {/* 보유현황 */}
          <div className="flex-shrink-0 border-t border-[#1e1e3a]">
            <div className="px-2 py-1 bg-[#0d0d1e] flex items-center justify-between">
              <span className="text-[9px] text-[#666688] font-bold">보유현황</span>
              {/* ⟪서버가 잰⟫ 총 평가금액. 답이 없으면 `—` 이고 사유는 아래 줄에 선다. */}
              <span className="text-[9px] font-bold font-mono text-[#999abb]"
                style={{ fontVariantNumeric: "tabular-nums" }}>
                {holdings.totalText}
              </span>
            </div>
            <div className="max-h-28 overflow-y-auto">
              {/* ★줄마다 손익률을 적던 자리를 없앴다★ 그 수는 매수원가 없이 계산돼
                  ⟪언제나 +0.00%⟫ 였다. 대신 ⟪서버가 잰⟫ 평가금액을 적는다. */}
              {holdings.rows.map(b => (
                <div key={b.symbol} className="px-2 py-1 border-b border-[#0f0f1e] hover:bg-[#12121e]">
                  <div className="flex justify-between">
                    <span className="font-bold text-[9px]">{b.symbol}</span>
                    <span className="text-[9px] font-mono text-[#999abb]" style={{ fontVariantNumeric: "tabular-nums" }}>
                      {holdingValuationText(b, formatKrwAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between mt-0.5">
                    <span className="text-[8px] text-[#666688] font-mono" style={{ fontVariantNumeric: "tabular-nums" }}>{b.amount}</span>
                    {b.valuedAtCost && (
                      <span className="text-[8px] text-[#f59e0b]">매수가 기준</span>
                    )}
                  </div>
                </div>
              ))}
              {/* ⟪못 물어본 회⟫ 와 ⟪물어봤고 없는 회⟫ 가 다른 글자다(§178). */}
              {holdings.note && (
                <div className="px-2 py-1.5 border-b border-[#0f0f1e]">
                  <span className="text-[8px] text-[#666688] leading-relaxed">{holdings.note}</span>
                </div>
              )}
              {holdings.caveat && (
                <div className="px-2 py-1 border-b border-[#0f0f1e]">
                  <span className="text-[8px] text-[#f59e0b] leading-relaxed">{holdings.caveat}</span>
                </div>
              )}
              <div className="px-2 py-1 flex justify-between border-b border-[#0f0f1e]">
                <span className="text-[9px] text-[#666688]">KRW</span>
                <span className="text-[9px] font-mono text-[#999abb]" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {krwView.text}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── 하단 정보바 ──────────────────────────────────────────────────── */}
      <div className="flex-shrink-0 h-6 bg-[#0d0d1e] border-t border-[#1e1e3a] px-3 flex items-center gap-4 text-[9px]">
        <span className="text-[#666688]">거래소: <span className="text-[#f59e0b] font-bold">{exchange}</span></span>
        <span className="text-[#1e1e3a]">|</span>
        <span className="text-[#666688]">선택: <span className="text-[#e8e8f0] font-mono">{selected.symbol}</span></span>
        <span className="text-[#1e1e3a]">|</span>
        <span className="text-[#666688]">현재가: <span className={`font-mono ${headView.known ? "text-[#f59e0b]" : "text-[#666688]"}`} style={{ fontVariantNumeric: "tabular-nums" }}>{headView.priceText}</span></span>
        <span className="text-[#1e1e3a]">|</span>
        <span className="text-[#666688]">거래대금: <span className="font-mono text-[#999abb]">{headView.volumeText}</span></span>
        <div className="flex-1" />
        <span className="text-[#666688]">© Alpha System Trading Terminal</span>
      </div>
    </div>
  );
}
