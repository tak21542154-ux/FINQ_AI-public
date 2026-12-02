/**
 * cryptoOrderbook.ts — 코인 매매화면의 ★호가창과 현재가가 「고객이 고른 거래소」 를
 * 따르게★ 하고, 호가가 없는 회에는 ⟪침묵⟫ 이 아니라 사유를 적게 한다.
 *
 * ★왜 있는가(§178 · 2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★호가 요청이 거래소를 안 실었다★ `CryptoTrading.tsx` 의 `selectCoin` 은
 *     `GET /api/crypto/orderbook/{symbol}` 을 ⟪쿼리 없이⟫ 불렀다. 그 라우트의
 *     기본값은 `exchange: str = "upbit"`(`crypto.py:683`) 이라, 빗썸·코인원을 고른
 *     고객도 ★업비트 호가★ 를 자기 거래소 호가라고 믿고 봤다. 그 호가를 누르면
 *     지정가 칸에 그 값이 꽂힌다(`onOrderbookClick`) — ⟪남의 거래소 호가로 주문가를
 *     정하던 것⟫ 이다.
 *  ⑵ ★거래소만 바꾼 회에는 앞 거래소 호가가 그대로 남았다★ 호가를 `selectCoin`
 *     안에서만 받았으므로, 종목을 다시 고르지 않으면 갱신될 길이 0개였다
 *     (캔들이 같은 병을 앓다 `60f4d33aa` 에서 닫혔다 — 호가는 남아 있었다).
 *  ⑶ ★업비트 웹소켓이 ⟪모든 거래소 탭⟫ 의 값을 덮어썼다★ `/ws/coin` 업스트림은
 *     업비트다(화면 주석이 그렇게 적어 두고도 갈라 쓰지 않았다). `coin_ticker` 는
 *     `selected.price`·`tickers[].price` 를, `coin_orderbook` 은 호가창 전체를
 *     ★거래소와 무관하게★ 덮었다 ⇒ 빗썸을 고른 고객의 목록 시세는 REST 가 빗썸에서
 *     받아 온 값이었다가 ★5초를 못 버티고 업비트 값으로 바뀌었다★.
 *  ⑷ 이 제품은 2026-09-11 에 ⟪빗썸·코인원 고객에게 업비트 가격을 보여 주던⟫ 같은
 *     병을 백엔드에서 한 번 닫았다(`crypto.py:584` 주석). 그 고침이 이 화면에서는
 *     ⑴⑶ 으로 되살아나 있었다.
 *
 * ★이 파일이 지키는 것★
 *  ⒜ 업비트 틱은 ⟪화면의 값이 업비트 것일 때만⟫ 적용한다(`upbitTickApplies`).
 *  ⒝ 호가 모양은 값이 아닌 것을 버린다 — 0 이하·NaN·Infinity 는 호가가 아니다.
 *  ⒞ 호가가 없으면 ⟪받는 중⟫·⟪못 받았다(사유)⟫·⟪받은 게 없다⟫ 를 갈라서 말한다.
 */

/** 백엔드가 ★제 거래소 공개 API 에서★ 현물 시세·호가·캔들을 읽어 주는 거래소.
 *
 *  ★이 목록은 백엔드의 `_ADAPTER_PUBLIC_EXCHANGES`(`crypto.py:371`) 와 같아야 한다★
 *  거기 없는 코드는 `/tickers`·`/orderbook`·`/candles` 가 ⟪업비트 갈래⟫ 로 떨어진다.
 *  그래서 이 목록이 곧 ⟪업비트 웹소켓 틱을 적용하면 안 되는 탭⟫ 이다. 두 곳이
 *  갈라지면 ⑶ 이 다시 생기므로 `cryptoOrderbook.contract.test.mjs` 가 백엔드 소스를
 *  직접 읽어 잠근다 — 탭비트 어댑터가 붙는 날 그 시험이 빨강으로 알려 준다.
 */
export const ADAPTER_SPOT_EXCHANGES = ["bithumb", "coinone"] as const;

/** `/ws/coin` 업스트림 거래소. 이 소켓이 나르는 값은 ⟪업비트 것⟫ 이다. */
export const WS_UPSTREAM_EXCHANGE = "upbit";

/**
 * 업비트 웹소켓 틱을 이 화면에 적용해도 되는가.
 *
 * `false` 인 탭(빗썸·코인원)에서는 REST 가 ⟪그 거래소에서⟫ 받아 온 값을 쓰고,
 * 소켓은 아예 열지 않는다 — 열어 두고 버리면 쓸모 없는 연결만 남는다.
 *
 * ★업비트 갈래로 떨어지는 탭(업비트·그 밖의 모르는 코드)은 `true` 다★ 그 탭의 REST
 * 값도 업비트 것이라, 소켓을 끊으면 ⟪정직해지는 것 0개 · 실시간성만 잃는 것⟫ 이다.
 * (탭비트 탭이 업비트 값을 「탭비트」 라고 적는 문제는 ★어댑터를 붙일지 탭을
 *  내릴지가 소유자 판단★ 이라 BACKLOG 에 남아 있다. 그 판단을 기다리지 않아도
 *  되는 것 하나 — ⟪지금 보는 값이 누구 것인지 적는 일⟫ — 은 이 파일 맨 아래
 *  `spotSourceNote` 가 한다.)
 */
export function upbitTickApplies(exchangeKey: string): boolean {
  const ex = (exchangeKey || "").toLowerCase().trim();
  return !(ADAPTER_SPOT_EXCHANGES as readonly string[]).includes(ex);
}

export interface OrderbookLevel {
  price: number;
  quantity: number;
}

export interface OrderbookSides {
  asks: OrderbookLevel[];
  bids: OrderbookLevel[];
}

export const EMPTY_SIDES: OrderbookSides = { asks: [], bids: [] };

/** 호가 한 칸으로 성립하는 값인가. 0·음수·NaN·Infinity 는 ★호가가 아니다★ —
 *  0 을 호가로 그리면 고객이 그 줄을 눌러 주문가를 0 으로 만들 수 있다. */
function level(raw: unknown, qtyKeys: readonly string[]): OrderbookLevel | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const price = Number(o.price);
  let qty = NaN;
  for (const k of qtyKeys) {
    if (o[k] !== undefined && o[k] !== null) {
      qty = Number(o[k]);
      break;
    }
  }
  if (!Number.isFinite(price) || price <= 0) return null;
  if (!Number.isFinite(qty) || qty < 0) return null;
  return { price, quantity: qty };
}

/**
 * REST(`/api/crypto/orderbook/{symbol}`) 와 웹소켓(`coin_orderbook`) 의 호가를 읽는다.
 *
 * ★두 자리의 수량 칸 이름이 다르다★ REST 는 `quantity`(`Orderbook` 모델),
 * 웹소켓은 `size` 로 준다. 한 함수에서 둘 다 받아 ⟪화면이 쓰는 모양⟫ 하나로 낸다.
 */
export function parseOrderbookSides(data: unknown): OrderbookSides {
  if (!data || typeof data !== "object") return EMPTY_SIDES;
  const o = data as Record<string, unknown>;
  const QTY = ["quantity", "size"] as const;
  const side = (v: unknown): OrderbookLevel[] =>
    Array.isArray(v) ? v.map(x => level(x, QTY)).filter((x): x is OrderbookLevel => x !== null) : [];
  return { asks: side(o.asks), bids: side(o.bids) };
}

export type OrderbookLoadState = "loading" | "failed" | "ready";

export type OrderbookView =
  | { kind: "rows"; asks: OrderbookLevel[]; bids: OrderbookLevel[] }
  | { kind: "empty"; reason: string };

const LOADING_NOTE = "호가를 불러오는 중입니다…";
/** 사유를 알아내지 못한 실패. ★지어내지 않는다★(§178) */
export const ORDERBOOK_FAIL_NOTE = "호가를 받지 못했습니다. 잠시 후 다시 시도됩니다.";
const NO_ROWS_NOTE = "이 거래소에서 받은 호가가 없습니다.";

/** 서버가 503 과 함께 준 `detail` 을 고객이 읽을 한 줄로. 비어 있으면 기본 문구. */
export function orderbookFailNote(detail?: unknown): string {
  const s = typeof detail === "string" ? detail.trim() : "";
  return s ? s : ORDERBOOK_FAIL_NOTE;
}

/**
 * 호가창이 ⟪그릴 것⟫ 과 ⟪적을 사유⟫ 를 가른다.
 *
 * 종전 화면은 `orderbook.asks.map(...)`·`orderbook.bids.map(...)` 뿐이어서,
 * 호가가 없는 회에는 현재가 한 줄만 뜬 ⟪다 그린 것처럼 보이는 빈 화면⟫ 이 됐다.
 */
export function orderbookView(state: OrderbookLoadState, sides: OrderbookSides, failNote?: string): OrderbookView {
  const asks = sides?.asks ?? [];
  const bids = sides?.bids ?? [];
  if (asks.length > 0 || bids.length > 0) return { kind: "rows", asks, bids };
  if (state === "loading") return { kind: "empty", reason: LOADING_NOTE };
  if (state === "failed") return { kind: "empty", reason: orderbookFailNote(failNote) };
  return { kind: "empty", reason: NO_ROWS_NOTE };
}

// ── ⟪이 탭이 보여 주는 값은 어디서 온 것인가⟫ ────────────────────────────────

/** 어댑터가 없는 거래소를 고른 회에 현물 시세·호가·캔들이 ★실제로 오는 곳★.
 *
 *  ★지어낸 것이 아니다 — 백엔드 세 라우트를 소스로 셌다(2026-10-15 · 추측 0건)★
 *  `_norm_exchange`(`crypto.py:374`)는 모르는 코드를 ⟪소문자로만 바꿔⟫ 넘기고,
 *  그 뒤 세 라우트가 전부 `ex in _ADAPTER_PUBLIC_EXCHANGES` 가 아니면
 *  ⟪업비트 갈래⟫ 로 떨어진다 ::
 *    · `/tickers`(`:607`)   → `_fetch_upbit_tickers`
 *    · `/orderbook`(`:688`) → 업비트 직결(기본값 `exchange="upbit"` 와 같은 길)
 *    · `/candles`           → `coinone`·`bithumb` 둘만 갈라 보고 ⟪기본⟫ 이 업비트다
 */
export const SPOT_FALLBACK_EXCHANGE = "upbit";

/** 그 거래소를 고객에게 적는 이름 — 거래소 탭이 쓰는 ★그 글자 그대로★ 다. */
export const SPOT_FALLBACK_LABEL = "업비트";

/**
 * 고른 거래소의 현물 값을 ⟪제 거래소에서⟫ 받고 있는가.
 *
 * 업비트는 그 자신이고(직결), 빗썸·코인원은 어댑터가 붙어 있다. 그 밖은 전부
 * ⟪업비트 값⟫ 이다. ★빈 값은 업비트로 본다★ — 백엔드 `_norm_exchange` 가
 * `(exchange or "upbit")` 로 같이 판정한다(두 곳이 갈라지면 화면이 또 거짓이 된다).
 */
export function spotSourceIsOwn(exchangeKey: string): boolean {
  const ex = (exchangeKey || "").toLowerCase().trim();
  if (ex === "" || ex === SPOT_FALLBACK_EXCHANGE) return true;
  return (ADAPTER_SPOT_EXCHANGES as readonly string[]).includes(ex);
}

/**
 * ⟪이 탭의 가격이 이 거래소 것이 아니다⟫ 를 고객이 읽을 한 줄.
 *
 * ★왜 필요한가(§178 · 2026-10-15 에 소스로 셌다 · 추측 0건)★
 * 코인 매매화면을 열면 ★「탭비트⭐」 탭이 먼저 선다★(`CryptoTrading.tsx` 의
 * `useState<Exchange>("탭비트⭐")`). 그런데 `tapbit` 은 백엔드 현물 갈래에
 * 어댑터가 ★0개★ 라(`_ADAPTER_PUBLIC_EXCHANGES = {"coinone","bithumb"}`)
 * 목록 시세·호가·캔들이 전부 ⟪업비트 값⟫ 으로 온다. 그 사실을 적는 자리가
 * 화면에 ★0글자★ 였다 ⇒ 고객은 ⟪탭비트 시세⟫ 로 읽고, 호가 줄을 눌러
 * 지정가를 그 값으로 꽂았다(`onOrderbookClick`).
 * 이 제품은 2026-09-11 에 ⟪빗썸·코인원 고객에게 업비트 가격을 보여 주던⟫ 같은
 * 병을 한 번 닫았다(`crypto.py:584` 주석) — 그 고침이 닿지 않은 ★마지막 탭★ 이다.
 *
 * ★이 한 벌은 ⟪탭을 내리지도 · 어댑터를 지어내지도⟫ 않는다★ 어느 쪽을 할지는
 * 소유자 판단이라 BACKLOG 에 남아 있다. 여기서 하는 것은 ⟪지금 보고 있는 값이
 * 누구 것인지 적는 것⟫ 하나다 — 고객이 고를 수 있던 탭은 그대로 남는다.
 *
 * @param exchangeKey  백엔드에 싣는 거래소 코드(`exchangeKey(exchange)` 의 답).
 * @param exchangeLabel 고객이 누른 탭의 글자. 비면 코드를 그대로 적는다(지어내지 않는다).
 * @returns 적을 것이 있으면 한 줄, 없으면 `''`(호출부가 ★0픽셀★ 로 둔다).
 */
export function spotSourceNote(exchangeKey: string, exchangeLabel?: string | null): string {
  if (spotSourceIsOwn(exchangeKey)) return "";
  const name = String(exchangeLabel ?? "").trim() || String(exchangeKey ?? "").trim();
  if (!name) return "";
  return `「${name}」 의 현물 시세를 아직 직접 받지 못합니다 — 아래 가격·호가·캔들은 ${SPOT_FALLBACK_LABEL} 기준입니다.`;
}
