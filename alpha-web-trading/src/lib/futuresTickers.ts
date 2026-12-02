/**
 * futuresTickers.ts — 웹 선물 매매화면의 종목 목록·현재가가 ★「고객이 고른 거래소」 를
 * 따르게★ 하고, 시세를 못 받은 회에는 ⟪0 을 현재가로 적는 것⟫ 대신 사유를 적게 한다.
 *
 * ★왜 있는가(§178 · 2026-10-15 에 소스와 ⟪운영 응답⟫ 으로 셌다 · 추측 0건)★
 *  ⑴ ★기본 탭(탭비트)은 시세가 ⟪구조적으로⟫ 0건이다★ 백엔드 `futures.py` 의
 *     `_PUBLIC_ID_MAP` 은 `"tapbit": None` 이라 `_public_exchange` 가 곧바로 `None` 을
 *     낸다. 운영에서 직접 쟀다(2026-10-15) ::
 *       `GET https://api.krai.co.kr/api/futures/tickers?exchange=tapbit`
 *         → `source:"none"` · `tickers:{}` · `reason:"tapbit 공개 시세 클라이언트를
 *            만들 수 없습니다."`
 *       같은 시각 bybit·okx·binance 는 `source:"public"` 로 5종목을 줬다.
 *  ⑵ ★화면은 그 사유를 버렸다★ `FuturesTrading.tsx` 는 `tickerEntries.length > 0`
 *     일 때만 움직이고 `source`·`reason` 을 ★한 글자도★ 읽지 않았다. 그래서 선물 탭을
 *     처음 연 고객은 ⟪종목 0개 + 사유 0글자⟫ 인 화면을 봤다.
 *  ⑶ ★그러면서 현재가는 `0` 을 적었다★ 종목이 없으면 `selectedSymbol` 이 초기값
 *     (`last: 0`)에 남고, 머리줄은 그 0 을 「BTC-USDT 0 ▲0.00% 펀딩비 +0.0000%」 로,
 *     아래 정보바는 「마크가 0.00 / 인덱스가 0.00」 으로 ★실시세처럼★ 적었다.
 *  ⑷ ★거래소를 바꿔도 앞 거래소 값이 남았다★ `setSymbols(prev => ...)` 는
 *     `prev.length === 0` 이 아니면 ⟪있는 종목만 갱신⟫ 하고 `if (!t) return s` 로
 *     ★못 온 종목을 그대로 둔다★. 탭비트는 영원히 `tickers:{}` 이므로,
 *     바이비트를 보다 탭비트로 바꾼 고객은 ★바이비트 가격 다섯 줄을 「탭비트」 라고★
 *     계속 봤다(목록·머리줄·정보바·차트 심볼 전부).
 *  ⑸ ★목록 순서가 거래소마다 달랐다★ 화면은 `Object.entries(tickers)` 순서를 그대로
 *     쓴다. 운영 응답을 그대로 적으면 bybit 는 `BNB,BTC,ETH,SOL,XRP` · okx 는
 *     `ETH,SOL,BNB,BTC,XRP` 다 — 첫 줄을 자동 선택(`newSymbols[0]`)하므로
 *     ★거래소를 바꾸면 선택 종목이 BTC 가 아니라 ETH 가 되기도★ 했다.
 *
 * ★이 파일이 지키는 것★
 *  ⒜ 시세가 없으면 ⟪받는 중⟫·⟪못 받았다(서버 사유)⟫·⟪받은 게 없다⟫ 를 갈라 말한다.
 *  ⒝ 값이 아닌 현재가(0·음수·NaN·Infinity)는 ★현재가가 아니다★ — `—` 로 적는다.
 *     변동률·펀딩비는 0 이 ⟪실값⟫ 이라, 현재가를 모르는 회에만 함께 `—` 가 된다.
 *  ⒞ 고객 화면에 ★거래소 영문 코드를 그대로 적지 않는다★ — 서버 사유의 코드를
 *     한글 이름으로 바꿔 적는다(사유의 나머지 말은 서버 것을 그대로 쓴다).
 *  ⒟ 목록 순서는 ★백엔드가 묻는 순서★ 하나다(거래소마다 바뀌지 않는다).
 *  ⒠ ★「마크가」 라는 이름을 최종가에 붙이지 않는다★ — 거래소가 마크가를 주는 회에만
 *     그 이름을 쓰고, 안 주는 회는 라벨을 「최종가」 로 바로잡는다(`futuresMarkView`).
 */

/** 선물 탭. ★화면은 이 표를 쓴다 — 사본을 따로 두지 않는다★
 *  `id` 는 백엔드 `/api/futures/*` 의 `exchange` 쿼리 값,
 *  `label` 은 탭에 적는 글자, `name` 은 ⟪문장 안⟫ 에 적는 이름이다. */
export const FUTURES_EXCHANGES = [
  { id: "tapbit",  label: "탭비트⭐", name: "탭비트",   color: "#7c3aed" },
  { id: "bybit",   label: "바이비트", name: "바이비트", color: "#f59e0b" },
  { id: "okx",     label: "OKX",      name: "OKX",      color: "#67d8ff" },
  { id: "binance", label: "바이낸스", name: "바이낸스", color: "#f0b90b" },
] as const;

/** 백엔드가 ★선물 공개 시세를 만들 수 없다고 못박아 둔★ 거래소.
 *
 *  ★이 목록은 백엔드 `_PUBLIC_ID_MAP`(`futures.py`) 의 `None` 값과 같아야 한다★
 *  거기서 `None` 인 코드는 `_public_exchange` 가 곧바로 `None` 을 내므로
 *  `/tickers`·`/candles`·`/orderbook` 이 ★언제나★ `source:"none"` 이다.
 *  두 곳이 갈라지면 ⑴ 이 다시 조용해지므로 `futuresTickers.contract.test.mjs` 가
 *  백엔드 소스를 직접 읽어 잠근다 — 탭비트 어댑터가 붙는 날 그 시험이 빨강이 된다.
 */
export const FUTURES_NO_PUBLIC_QUOTE = ["tapbit"] as const;

/** 백엔드 `/api/futures/tickers` 가 ★묻는 순서★(`futures.py` 의 `symbols`).
 *  목록 순서를 이 하나로 고정한다 — 거래소 응답의 키 순서는 거래소마다 다르다. */
export const FUTURES_SYMBOL_ORDER = [
  "BTC/USDT:USDT", "ETH/USDT:USDT", "SOL/USDT:USDT", "BNB/USDT:USDT", "XRP/USDT:USDT",
] as const;

export function futuresExchangeName(id: string): string {
  const key = (id || "").toLowerCase().trim();
  const ex = FUTURES_EXCHANGES.find(e => e.id === key);
  return ex ? ex.name : (id || "");
}

/** 공개 선물 시세가 ⟪구조적으로⟫ 없는 탭인가. */
export function futuresQuoteUnsupported(id: string): boolean {
  return (FUTURES_NO_PUBLIC_QUOTE as readonly string[]).includes((id || "").toLowerCase().trim());
}

/** 고객 화면에 적을 사유에서 ★거래소 영문 코드를 한글 이름으로★ 바꾼다.
 *  서버 사유의 나머지 말은 ★그대로★ 둔다(지어내지 않는다). */
export function localizeExchangeCode(text: string): string {
  let out = text;
  for (const ex of FUTURES_EXCHANGES) {
    out = out.split(ex.id).join(ex.name);
  }
  return out;
}

export interface FuturesTickerRow {
  symbol: string;
  last: number;
  /** 백엔드가 비율로 준다(0.0123 = 1.23%). 화면이 쓰는 ★퍼센트★ 로 담는다. */
  change: number;
  fundingRate: number;
  /** 거래소가 준 ⟪마크가⟫. ★최종가가 아니다★ — 안 주는 거래소에서는 `null`. */
  markPrice: number | null;
  /** 거래소가 준 ⟪인덱스가⟫. 안 주는 거래소에서는 `null`. */
  indexPrice: number | null;
}

export type FuturesTickersResult =
  | { kind: "rows"; rows: FuturesTickerRow[] }
  | { kind: "none"; reason: string };

/** 사유를 알아내지 못한 실패. ★지어내지 않는다★(§178) */
export const TICKERS_FAIL_NOTE = "선물 시세를 받지 못했습니다. 잠시 후 다시 시도됩니다.";
const LOADING_NOTE = "선물 시세를 불러오는 중입니다…";
const NO_ROWS_NOTE = "이 거래소에서 받은 선물 시세가 없습니다.";
/** 즐겨찾기만 보기를 켰는데 담은 종목이 0개인 회. ⟪시세를 못 받은 것⟫ 과 다른 말이다. */
export const FAV_EMPTY_NOTE = "즐겨찾기한 선물 종목이 없습니다. 종목 왼쪽 ★ 를 눌러 담아 주세요.";

/** 서버가 준 `reason`·`detail` 을 고객이 읽을 한 줄로. 비어 있으면 기본 문구. */
export function tickersFailNote(reason?: unknown): string {
  const s = typeof reason === "string" ? reason.trim() : "";
  return s ? localizeExchangeCode(s) : TICKERS_FAIL_NOTE;
}

/**
 * 시세가 없는 회에 적을 말.
 *
 * ★공개 시세가 ⟪구조적으로⟫ 없는 탭에는 ⟪기다리면 되는 일이 아니라는 것⟫ 을 밝힌다★
 * 서버 사유는 「… 공개 시세 클라이언트를 만들 수 없습니다.」 한 줄뿐이라, 고객은
 * 그것이 ⟪잠깐의 장애⟫ 인지 ⟪이 탭에서는 원래 안 되는 것⟫ 인지 알 길이 0개였다.
 */
export function futuresQuoteNote(exchangeId: string, reason?: unknown): string {
  const base = tickersFailNote(reason);
  if (!futuresQuoteUnsupported(exchangeId)) return base;
  return `${base} ${futuresExchangeName(exchangeId)} 선물 시세는 아직 연결되지 않았습니다 — 다른 거래소 탭을 눌러 주세요.`;
}

/** ⟪값인 양수⟫ 만 수로 받는다. 0·음수·NaN·Infinity·null·문자는 ★값이 아니다★. */
function posNum(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function orderIndex(symbol: string): number {
  const i = (FUTURES_SYMBOL_ORDER as readonly string[]).indexOf(symbol);
  return i < 0 ? FUTURES_SYMBOL_ORDER.length : i;
}

/**
 * `/api/futures/tickers` 응답을 ⟪그릴 줄⟫ 과 ⟪적을 사유⟫ 로 가른다.
 *
 * `source:"none"` 이면 `tickers` 가 비어 있고 `reason` 이 실려 온다 — 그 사유를 쓴다.
 * 현재가가 값이 아닌 줄(0·음수·NaN)은 ★시세가 아니다★ — 버린다.
 */
export function parseFuturesTickers(data: unknown): FuturesTickersResult {
  const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const raw = (o.tickers && typeof o.tickers === "object" ? o.tickers : {}) as Record<string, unknown>;
  const rows: FuturesTickerRow[] = [];
  for (const [symbol, v] of Object.entries(raw)) {
    if (!symbol || !v || typeof v !== "object") continue;
    const t = v as Record<string, unknown>;
    const last = Number(t.last);
    if (!Number.isFinite(last) || last <= 0) continue;
    const change = Number(t.change);
    const funding = Number(t.fundingRate);
    rows.push({
      symbol,
      last,
      change: Number.isFinite(change) ? change * 100 : 0,
      fundingRate: Number.isFinite(funding) ? funding * 100 : 0,
      // ★없는 값을 최종가로 메우지 않는다★ ccxt 통일 ticker 는 이 두 칸을 ⟪언제나⟫
      //  들고 있고, 거래소가 안 주면 `null` 이다(운영 실측 — 아래 `futuresMarkView`).
      markPrice: posNum(t.markPrice),
      indexPrice: posNum(t.indexPrice),
    });
  }
  if (rows.length > 0) {
    rows.sort((a, b) => orderIndex(a.symbol) - orderIndex(b.symbol) || a.symbol.localeCompare(b.symbol));
    return { kind: "rows", rows };
  }
  const reason = o.source === "none" || o.available === false ? tickersFailNote(o.reason) : "";
  return { kind: "none", reason };
}

export type FuturesLoadState = "loading" | "failed" | "ready";

export type FuturesListView<T extends FuturesTickerRow = FuturesTickerRow> =
  | { kind: "rows"; rows: T[] }
  | { kind: "empty"; reason: string };

/**
 * 종목 목록이 ⟪그릴 것⟫ 과 ⟪적을 사유⟫ 를 가른다.
 *
 * 종전 화면은 `filteredSymbols.map(...)` 뿐이어서, 시세가 0건인 회에는
 * ⟪다 그린 것처럼 보이는 빈 칸⟫ 이 됐다(그러면서 머리줄은 0 을 적었다).
 */
export function futuresListView<T extends FuturesTickerRow>(
  state: FuturesLoadState,
  rows: readonly T[],
  failNote?: string,
): FuturesListView<T> {
  const list = rows ?? [];
  if (list.length > 0) return { kind: "rows", rows: [...list] };
  if (state === "loading") return { kind: "empty", reason: LOADING_NOTE };
  if (state === "failed") return { kind: "empty", reason: tickersFailNote(failNote) };
  return { kind: "empty", reason: NO_ROWS_NOTE };
}

/** 값이 없음을 적는 글자. 이 화면의 「미결제약정」 이 이미 쓰는 잣대와 같다. */
export const UNKNOWN_TEXT = "—";

export interface FuturesQuoteView {
  /** 현재가를 ★실제로 받았는가★. `false` 면 세 글자 모두 `—` 다. */
  known: boolean;
  priceText: string;
  changeText: string;
  fundingText: string;
  /** 색을 고를 때 쓴다. 모르는 회는 `null` — 빨강·파랑 어느 쪽도 아니다. */
  changeUp: boolean | null;
  fundingUp: boolean | null;
}

/**
 * 머리줄·정보바가 적을 현재가·변동률·펀딩비.
 *
 * ★0 을 현재가로 적지 않는다★ 현재가를 모르는 회는 변동률·펀딩비도 ⟪그 종목의 값⟫ 이
 * 아니므로 함께 `—` 가 된다(변동률 0%·펀딩비 0% 는 ⟪실값일 수 있는 값⟫ 이라,
 * 현재가를 받은 회에는 그대로 적는다).
 */
export function futuresQuoteView(
  t: { last?: unknown; change?: unknown; fundingRate?: unknown } | null | undefined,
  digits = 4,
): FuturesQuoteView {
  const last = Number(t?.last);
  if (!Number.isFinite(last) || last <= 0) {
    return {
      known: false,
      priceText: UNKNOWN_TEXT,
      changeText: UNKNOWN_TEXT,
      fundingText: UNKNOWN_TEXT,
      changeUp: null,
      fundingUp: null,
    };
  }
  const change = Number(t?.change);
  const funding = Number(t?.fundingRate);
  const chg = Number.isFinite(change) ? change : 0;
  const fnd = Number.isFinite(funding) ? funding : 0;
  return {
    known: true,
    priceText: last.toLocaleString("en-US", { maximumFractionDigits: digits }),
    changeText: `${chg >= 0 ? "▲" : "▼"}${Math.abs(chg).toFixed(2)}%`,
    fundingText: `${fnd >= 0 ? "+" : ""}${fnd.toFixed(4)}%`,
    changeUp: chg >= 0,
    fundingUp: fnd >= 0,
  };
}

/** 정보바의 금액 한 칸. 값이 아니면 `—`.
 *  ★`futuresPriceText` 와 자리가 다르다★ 이쪽은 ⟪자릿수를 못박는⟫ 칸(수량·증거금 등)이다. */
export function futuresAmountText(v: unknown, digits = 2): string {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return UNKNOWN_TEXT;
  return n.toFixed(digits);
}

/** 가격 한 칸. 머리줄 현재가와 ★같은 잣대★ 로 적는다(81,766.7 · 1.3285).
 *  값이 아니면 `—` — 0 을 가격으로 적지 않는다(§178). */
export function futuresPriceText(v: unknown, digits = 4): string {
  const n = posNum(v);
  if (n === null) return UNKNOWN_TEXT;
  return n.toLocaleString("en-US", { maximumFractionDigits: digits });
}

// ── 마크가 — ⟪최종가⟫ 를 그 이름으로 적지 않는다 (2026-10-15) ────────────────
// ★왜 있는가(§178 · 운영 응답으로 쟀다 · 추측 0건)★
//   종전 정보바는 `{ label: "마크가", value: futuresAmountText(selectedSymbol.last) }`
//   였다 — ⟪최종가⟫ 에 「마크가」 라는 이름을 붙여 적은 것이다. 무기한 선물의 마크가는
//   인덱스 기반으로 거래소가 따로 내며 ★청산은 그 마크가로 일어난다★. 레버리지 화면에서
//   「마크가」 는 ⟪청산까지 얼마나 남았는가⟫ 를 읽는 수라, 최종가를 그 이름으로 적으면
//   고객이 ⟪남은 거리⟫ 를 잘못 읽는다. 같은 화면의 포지션 줄은 서버가 준 진짜
//   `markPrice` 를 쓰고 있어 ★한 화면에 두 뜻의 「마크가」★ 가 있었다.
//
// ★먼저 쟀다 — `GET https://api.krai.co.kr/api/futures/tickers?exchange=…` (2026-10-15)★
//   · bybit   → `markPrice`·`indexPrice` 가 ★5종목 전부 실값★ 이고 최종가와 ⟪다르다⟫
//               (BNB last 728.8 / mark 728.87 / index 729.4).
//   · binance → 두 칸이 ★5종목 전부 `null`★ (ccxt 통일 dict 에 키는 있고 값이 없다).
//   · okx     → 두 칸이 ★5종목 전부 `null`★.
//   · tapbit  → `source:"none"` · 시세 0건(공개 클라이언트가 없다).
//   ⟹ 받는 거래소에는 ★진짜 마크가⟫ 를, 안 주는 거래소에는 ★라벨을 「최종가」 로★
//      바로잡는다. ⟪없는 마크가를 최종가로 메우고 그 이름을 붙이는 일⟫ 은 하지 않는다.
export const MARK_LABEL = "마크가";
export const LAST_LABEL = "최종가";
/** 마크가를 안 주는 거래소에서 라벨 옆에 다는 말(툴팁). ★지어내지 않는다★ */
export const MARK_MISSING_NOTE =
  "이 거래소는 마크가를 주지 않아 최종가를 적습니다. 청산은 거래소의 마크가로 일어납니다.";

export interface FuturesMarkView {
  /** 정보바에 적을 라벨. 거래소가 마크가를 준 회에만 「마크가」 다. */
  label: string;
  value: string;
  /** 거래소가 ⟪마크가⟫ 를 실제로 준 회인가. */
  marked: boolean;
  /** 왜 「최종가」 인지 — 받지 못한 회에만. 받은 회는 빈 문자열. */
  note: string;
}

/** 정보바의 마크가 칸. 받은 회는 ⟪마크가⟫, 못 받은 회는 ⟪최종가⟫ 라고 적는다. */
export function futuresMarkView(
  t: { last?: unknown; markPrice?: unknown } | null | undefined,
  digits = 4,
): FuturesMarkView {
  const mark = posNum(t?.markPrice);
  if (mark !== null) {
    return { label: MARK_LABEL, value: futuresPriceText(mark, digits), marked: true, note: "" };
  }
  return {
    label: LAST_LABEL,
    value: futuresPriceText(t?.last, digits),
    marked: false,
    note: MARK_MISSING_NOTE,
  };
}

// ── 차트 — ⟪남의 거래소 캔들⟫ 을 이 탭의 캔들로 적지 않는다 (2026-10-15) ───────
// ★왜 있는가(§178 · 소스로 셌다 · 추측 0건)★
//   `TradingViewChart.tsx` 는 TradingView 위젯에 거래소를 넘기는데, 그 표가
//   `tapbit: "BYBIT"` 였고 모르는 코드도 `?? "BYBIT"` 로 떨어졌다. 즉 ★선물 화면을
//   열면 먼저 서는 「탭비트⭐」 탭의 차트가 ⟪바이비트 캔들⟫★ 이었고, 그 사실을 적는
//   자리가 화면에 ★0글자★ 였다. 같은 화면의 목록·머리줄·정보바는 2026-10-15 회차가
//   이미 ⟪시세 0건⟫ 을 `—` 와 사유로 바로잡았는데(`futuresQuoteNote`), ★차트만
//   남의 값을 그대로 그리고 있었다★ — 고객은 그 캔들을 ⟪탭비트 캔들⟫ 로 읽는다.
//   (어댑터를 붙일지·탭을 내릴지는 ★소유자 판단★ 이라 BACKLOG 에 그대로 남는다.
//    여기서 하는 것은 ⟪지금 보는 캔들이 누구 것인지 적는 일⟫ 하나다.)
//
/** 거래소 코드 → TradingView 거래소 코드. ★이것이 한 벌이다★
 *  `null` 은 ⟪TradingView 가 그 거래소를 주지 않는다⟫ 는 뜻이고, 그 탭의 차트는
 *  아래 `FUTURES_CHART_FALLBACK_EXCHANGE` 의 캔들이 된다.
 *  `TradingViewChart.tsx` 는 사본을 두지 않고 이 표를 쓴다. */
export const FUTURES_CHART_TV: Record<string, string | null> = {
  tapbit: null,
  bybit: "BYBIT",
  okx: "OKX",
  binance: "BINANCE",
};

/** TradingView 가 그 거래소를 안 줄 때 ★실제로 그려지는★ 거래소. */
export const FUTURES_CHART_FALLBACK_EXCHANGE = "bybit";

/** 위 폴백의 TradingView 코드. 표와 갈라지지 않게 ★표에서 뽑는다★. */
export const FUTURES_CHART_FALLBACK_TV =
  FUTURES_CHART_TV[FUTURES_CHART_FALLBACK_EXCHANGE] as string;

/** 이 탭의 차트에 TradingView 로 넘길 거래소 코드. */
export function futuresChartTv(exchangeId: string): string {
  const key = (exchangeId || "").toLowerCase().trim();
  return FUTURES_CHART_TV[key] ?? FUTURES_CHART_FALLBACK_TV;
}

/** 이 탭의 차트가 ★그 거래소 자신의 캔들★ 인가. */
export function futuresChartIsOwn(exchangeId: string): boolean {
  const key = (exchangeId || "").toLowerCase().trim();
  return typeof FUTURES_CHART_TV[key] === "string";
}

/**
 * ⟪이 탭의 차트가 이 거래소 캔들이 아니다⟫ 를 고객이 읽을 한 줄.
 *
 * ★판정과 글자를 같은 한 벌에서 낸다★ 갈라지면 화면이 또 거짓을 말한다.
 * ★이름을 지어내지 않는다★ 탭 글자가 비면 거래소 코드를 그대로 적고, 코드도
 * 없으면 ★아무 말도 안 한다★.
 *
 * @param exchangeId    고객이 누른 탭의 거래소 코드(`FUTURES_EXCHANGES` 의 `id`).
 * @param exchangeLabel 그 탭에 적힌 글자. 비면 코드를 적는다.
 * @returns 적을 것이 있으면 한 줄, 없으면 `''`(호출부가 ★0픽셀★ 로 둔다).
 */
export function futuresChartNote(exchangeId: string, exchangeLabel?: string | null): string {
  if (futuresChartIsOwn(exchangeId)) return "";
  const name = String(exchangeLabel ?? "").trim() || String(exchangeId ?? "").trim();
  if (!name) return "";
  const venue = futuresExchangeName(FUTURES_CHART_FALLBACK_EXCHANGE) || FUTURES_CHART_FALLBACK_TV;
  return `「${name}」 의 선물 차트를 아직 직접 받지 못합니다 — 아래 차트의 캔들은 ${venue} 기준입니다.`;
}

// ── 예상 청산가 — ⟪진입가를 모르는 회에 0 을 청산가로 적지 않는다⟫ (2026-10-16) ──
// ★왜 있는가(§178 · 소스로 셌다 · 추측 0건)★
//   `FuturesTrading.tsx` 의 오른쪽 맨 위 카드는 `liquidationPrice.toFixed(2)` 를
//   ★조건 없이★ 18px 굵은 글씨로 적었다. 그 값의 씨앗은
//     `entryPriceNum = parseFloat(price) || selectedSymbol.last`
//   인데 ⑴ 기본 탭(탭비트)은 시세가 ⟪구조적으로⟫ 0건이라 `selectedSymbol` 이
//   초기값(`last: 0`)에 남고 ⑵ 그 초기값을 지정가 칸에 찍는 `setPrice(last.toFixed(2))`
//   가 `"0.00"` 을 넣으므로 `parseFloat("0.00") === 0` 이 falsy → `last`(=0) 로 떨어진다.
//   ⟹ ★선물 화면을 열면 먼저 서는 탭에서 「예상 청산가 0.00」 이 떴다★ —
//   같은 화면의 머리줄 현재가·마크가·인덱스가는 이미 `—` 와 사유로 바로잡혀 있는데
//   (`futuresQuoteView`·`futuresMarkView`) ★청산가 카드만★ 0 을 수로 적은 것이다.
//   레버리지 화면에서 「청산가 0」 은 ⟪청산이 사실상 없다⟫ 로 읽히는 수라,
//   같은 집안의 앞선 고침(PC 호가창 「0 현재가」·웹 멀티호가 「0원」)과 같은 병이다.
//
// ★지어내지 않는다★ 유지증거금률은 거래소·종목·구간마다 다르고 이 저장소에 근거가
//   0줄이다. 그래서 ⒜ 비율을 바꾸지 않았고(`calcLiquidationPrice` 의 0.005 그대로)
//   ⒝ 그 가정을 ★카드에 적어★ 고객이 거래소 청산가와 혼동하지 않게 한다.

/** 예상 청산가 계산이 쓰는 유지증거금률 가정. ★화면이 이 수를 숨기지 않는다★ */
export const LIQ_MAINTENANCE_MARGIN = 0.005;

/** 카드에 ★보이게★ 적는 짧은 한 줄. 25% 폭 기둥이라 두 줄을 넘기지 않게 짧다. */
export const LIQ_ESTIMATE_NOTE =
  `유지증거금 ${(LIQ_MAINTENANCE_MARGIN * 100).toFixed(1)}% 가정 · 실제 청산가는 거래소가 정합니다`;

/** 같은 뜻을 길게 적은 말(라벨 툴팁). ⟪왜 다를 수 있는지⟫ 까지 적는다. */
export const LIQ_ESTIMATE_TITLE =
  `${LIQ_ESTIMATE_NOTE} — 거래소는 종목·구간별 증거금률로 청산가를 정하고, ` +
  "교차/격리와 다른 포지션의 증거금도 함께 셉니다.";

export interface FuturesLiquidationView {
  /** 진입가·레버리지를 ★실제로 아는가★. `false` 면 `text` 가 `—` 다. */
  known: boolean;
  /** 카드에 적을 수. 머리줄 현재가와 ★같은 잣대★ 다(천 단위 쉼표). */
  text: string;
  /** 모르는 회에 ⟪무엇을 하면 값이 나오는지⟫ 를 적는 한 줄. 아는 회는 `''`. */
  note: string;
}

/**
 * 예상 청산가 한 칸.
 *
 * ★판정과 글자를 같은 한 벌에서 낸다★ 갈라지면 화면이 또 0 을 청산가로 적는다.
 *
 * @param entryPrice    진입가로 쓸 값(지정가 칸 또는 현재가). 0·음수·NaN 은 ★값이 아니다★.
 * @param leverage      레버리지 배수. 1 미만은 값이 아니다.
 * @param side          `long`(롱) / `short`(숏).
 * @param exchangeId    고객이 누른 탭의 거래소 코드 — 시세를 안 주는 탭이면 사유에 적는다.
 * @param exchangeLabel 그 탭에 적힌 글자. 비면 코드를 적고, 둘 다 없으면 이름을 안 적는다.
 */
export function futuresLiquidationView(
  entryPrice: unknown,
  leverage: unknown,
  side: "long" | "short",
  exchangeId?: string | null,
  exchangeLabel?: string | null,
): FuturesLiquidationView {
  const lev = Number(leverage);
  if (!Number.isFinite(lev) || lev < 1) {
    return { known: false, text: UNKNOWN_TEXT, note: "레버리지를 고르면 예상 청산가를 계산합니다." };
  }
  const entry = posNum(entryPrice);
  if (entry === null) {
    const id = String(exchangeId ?? "").trim();
    const name = String(exchangeLabel ?? "").trim() || id;
    const head =
      id && futuresQuoteUnsupported(id) && name
        ? `「${name}」 의 선물 시세를 아직 직접 받지 못해 진입가를 모릅니다`
        : "진입가를 아직 받지 못했습니다";
    return { known: false, text: UNKNOWN_TEXT, note: `${head} — 지정가를 입력하면 예상 청산가를 계산합니다.` };
  }
  const mm = LIQ_MAINTENANCE_MARGIN;
  const raw = side === "long" ? entry * (1 - 1 / lev + mm) : entry * (1 + 1 / lev - mm);
  if (!Number.isFinite(raw) || raw <= 0) {
    // 1배 롱처럼 ⟪0 이하⟫ 로 떨어지는 회 — 0 을 청산가로 적지 않는다.
    return {
      known: false,
      text: UNKNOWN_TEXT,
      note: "이 레버리지에서는 추정 청산가가 0 이하로 나와 적지 않습니다 — 거래소 화면에서 확인해 주세요.",
    };
  }
  return { known: true, text: raw.toLocaleString("en-US", { maximumFractionDigits: 2 }), note: "" };
}
