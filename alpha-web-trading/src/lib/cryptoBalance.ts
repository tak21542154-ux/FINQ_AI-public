/**
 * cryptoBalance.ts — 웹 코인(현물) 매매화면의 ★원화 잔고·보유현황★ 이
 * ⟪물어본 결과⟫ 만 적게 한다.
 *
 * ★왜 있는가(§178 · 2026-10-15 에 소스와 ⟪운영 403 실측⟫ 으로 셌다 · 추측 0건)★
 *  ⑴ ★그 호출이 토큰을 0건 싣고 있었다★ `CryptoTrading.tsx` 의 `fetchBalance` 는
 *     맨 `fetch(API_BASE + "/api/crypto/balance")` 였고 `Authorization`·`authFetch`
 *     가 ★0건★ 이었다. 그런데 라우트는 `Depends(get_current_user)` 다
 *     (`crypto.py` `get_balance:900`). 운영에서 직접 쟀다(2026-10-15) ::
 *       `GET https://api.krai.co.kr/api/crypto/balance` ·
 *       `.../balance?exchange=upbit` → ★둘 다 HTTP 403 "Not authenticated"★
 *  ⑵ ★화면은 그 실패를 ⟪값⟫ 으로 바꿔 적었다★ `if (res.ok)` 가 거짓이면 `balance` 가
 *     초기값 `[]` 에 남아 ⒜ 「KRW 0원」 ⒝ 「보유현황 +0.00%」 ⒞ 비율 버튼이 수량
 *     `0.00000000` 이 됐다 — ⟪물어보지 못한 것⟫ 과 ⟪정말로 0원인 것⟫ 이 ★같은 글자★
 *     였다.
 *  ⑶ ★그 문을 열어도 0원이었다 — 화면이 ⟪없는 칸⟫ 을 읽고 있었다★
 *     화면은 `data.krw` 를 읽는데 서버 계약(`Balance`, `crypto.py:136`)의 칸 이름은
 *     `total_krw`·`available_krw` 다 — `krw` 는 ★0개★ 다. 그래서 토큰을 싣고 키까지
 *     연결해도 `data.krw ?? 0` 은 ★언제나 0★ 이고, 비율 버튼(10%·25%·50%·100%)은
 *     `krwBalance * pct / price` 로 ★언제나 수량 0★ 을 냈다.
 *  ⑷ ★「보유현황 +0.00%」 는 ⟪잰 값⟫ 이 아니었다★ 화면은 `c.avg_price` 로 매수원가를
 *     읽는데 `CoinBalance` 계약(`crypto.py:118`)의 칸은 `symbol`·`amount`·
 *     `valuation`·`valued_at_cost` 넷뿐이다 — 매수원가는 ★0개★ 다. 그래서
 *     `totalCost` 가 늘 0 이고 `totalCost > 0 ? ... : 0` 이 ★언제나 0★ 을 골라,
 *     머리줄과 코인 줄마다 「+0.00%」 가 ⟪측정값인 척⟫ 서 있었다.
 *  ⑸ ★평가금액도 화면이 다시 계산하고 있었다★ `tickers.find(...)?.price ?? 0` 로 곱해,
 *     목록에 안 들어온 코인은 ⟪0원⟫ 이 됐다. 서버는 `valuation` 을 이미 보내고,
 *     현재가 조회에 실패한 건은 `valued_at_cost: true` 로 ★그 사실까지★ 보낸다.
 *
 * ★이 파일이 지키는 것★
 *  ⒜ ⟪물어보지 못했다⟫ 와 ⟪물어봤고 0원이다⟫ 를 ★다른 글자★ 로 적는다.
 *  ⒝ 못 얻은 이유를 갈라 적는다 — ⟪불러오는 중⟫·⟪로그인이 필요하다⟫·
 *     ⟪서버가 말한 사유(키 미연결 등)⟫·⟪읽지 못한 응답⟫.
 *  ⒞ 수가 아닌 것을 수로 적지 않는다 — 읽어내지 못하면 ★사유를 적는다★.
 *  ⒟ ★계약에 없는 수를 계산하지 않는다★ 손익률은 매수원가가 필요하고 이 계약에는
 *     그 칸이 ⟪0개⟫ 다 ⇒ 손익률을 적지 않는다(0% 라고 적지 않는다).
 *  ⒠ ★주문 경로는 한 글자도 건드리지 않는다★ `/api/crypto/order` 에 토큰을 싣는 일은
 *     ⟪소유자 판단⟫ 이다 — 이 파일에 주문 관련 함수가 ★0개★ 인 것이 그 약속이다.
 */

/** 값이 없는 칸의 글자. 0 이 아니다. */
export const UNKNOWN_TEXT = "—";

export const BALANCE_LOADING_NOTE = "코인 잔고를 불러오는 중입니다…";
export const BALANCE_LOGIN_NOTE = "로그인하면 이 거래소의 코인 잔고를 불러옵니다.";
/** 사유를 알아내지 못한 실패. ★지어내지 않는다★(§178) */
export const BALANCE_FAIL_NOTE = "코인 잔고를 불러오지 못했습니다. 잠시 후 다시 시도됩니다.";
/** 응답은 받았지만 잔고를 읽어내지 못한 회. ⟪0원⟫ 이라고 적지 않는다. */
export const BALANCE_SHAPE_NOTE = "코인 잔고를 읽지 못했습니다 (응답 형식을 알 수 없습니다).";
/** ★물어봤고 정말로 0개인 회★ — ⟪물어보지 못한 회⟫ 와 다른 말이다. */
export const HOLDINGS_EMPTY_NOTE = "보유한 코인이 없습니다.";
/** 비율 버튼이 ⟪기댈 수⟫ 가 없는 회. 종전에는 말없이 수량 0 을 적었다. */
export const PCT_NEEDS_KRW_NOTE = "원화 잔고를 불러오지 못해 비율로 수량을 낼 수 없습니다.";
export const PCT_NEEDS_COIN_NOTE = "보유 수량을 불러오지 못해 비율로 수량을 낼 수 없습니다.";
export const PCT_NEEDS_PRICE_NOTE = "주문가격을 먼저 적으면 비율로 수량을 낼 수 있습니다.";
/** 서버가 ⟪현재가를 못 받아 매수가로 쟀다⟫ 고 말한 회. 그 사실을 숨기지 않는다. */
export const VALUED_AT_COST_NOTE = "일부 코인은 현재가를 받지 못해 매수가로 계산된 금액입니다.";

/** 잔고 질문의 답. `known` 이 거짓이면 화면은 `note` 를 적는다(값을 적지 않는다). */
export interface BalanceAnswer<T> {
  known: boolean;
  value: T | null;
  note: string;
}

export interface CryptoHolding {
  symbol: string;
  amount: number;
  /** 서버가 잰 평가금액. 읽어내지 못한 줄은 `NaN` 이다(⟪0원⟫ 이 아니다). */
  valuation: number;
  /** 서버가 현재가를 못 받아 ⟪매수가⟫ 로 계산한 금액인가(`valued_at_cost`). */
  valuedAtCost: boolean;
}

export interface CryptoAccount {
  /** `available_krw` — 주문에 쓸 수 있는 원화. 비율 버튼이 기대는 수다. */
  krwAvailable: number;
  /** `total_krw` — 원화 + 코인 평가액의 합(서버가 잰 값). */
  krwTotal: number;
  holdings: CryptoHolding[];
}

function gap<T>(note: string): BalanceAnswer<T> {
  return { known: false, value: null, note };
}

/** ⟪못 얻었다⟫ 는 답. 화면이 사유를 들고 있을 때 이 한 벌로만 만든다. */
export function balanceGap(note: string): BalanceAnswer<CryptoAccount> {
  return gap(note);
}

/**
 * HTTP 상태가 ⟪답을 못 얻은 이유⟫ 를 말하는가. 말하면 그 글자, 아니면 `null`.
 *
 * ★401·403 을 ⟪로그인⟫ 으로 갈라 적는다★ 운영 실측이 바로 403 이었다.
 * 영문 `detail`("Not authenticated")을 그대로 적지 않는다 — 고객이 읽는 글자다.
 */
export function balanceHttpNote(status: number): string | null {
  if (status === 401 || status === 403) return BALANCE_LOGIN_NOTE;
  if (status >= 200 && status < 300) return null;
  return `코인 잔고를 불러오지 못했습니다 (HTTP ${status}).`;
}

/** ⟪수⟫ 로 읽는다. 못 읽으면 `null`(0 이 아니다). */
export function krwAmount(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * `/api/crypto/balance` 응답을 ⟪계좌⟫ 와 ⟪사유⟫ 로 가른다.
 *
 * ★`linked === false` 는 ⟪답⟫ 이 아니다★ 서버가 그 회에 `total_krw: 0` 을 함께
 * 보내지만(`crypto.py:940`) 그건 ⟪빈 상태⟫ 이고 서버 자신이 `reason` 으로 그렇게
 * 말한다 — 그 수를 잔고라고 적으면 ⟪키를 안 건 고객⟫ 에게 「0원」 을 잔고로 보여 준다.
 */
export function parseCryptoBalance(data: unknown): BalanceAnswer<CryptoAccount> {
  if (!data || typeof data !== "object") return gap(BALANCE_FAIL_NOTE);
  const o = data as Record<string, unknown>;
  if (o.linked === false) {
    const r = typeof o.reason === "string" ? o.reason.trim() : "";
    return gap(r || BALANCE_FAIL_NOTE);
  }
  const krwAvailable = krwAmount(o.available_krw);
  const krwTotal = krwAmount(o.total_krw);
  if (krwAvailable === null || krwTotal === null) return gap(BALANCE_SHAPE_NOTE);
  if (!Array.isArray(o.coins)) return gap(BALANCE_SHAPE_NOTE);

  const holdings: CryptoHolding[] = [];
  for (const raw of o.coins) {
    if (!raw || typeof raw !== "object") continue;
    const c = raw as Record<string, unknown>;
    const symbol = typeof c.symbol === "string" ? c.symbol.trim() : "";
    if (!symbol) continue;
    const amount = krwAmount(c.amount);
    const valuation = krwAmount(c.valuation);
    // ★수량을 못 읽은 줄은 ⟪0개 보유⟫ 라고 적지 않고 아예 세우지 않는다★
    if (amount === null) continue;
    holdings.push({
      symbol,
      amount,
      // 평가금액만 못 읽은 회는 줄은 세우고 금액 칸만 `—` 가 되게 `NaN` 을 둔다.
      valuation: valuation === null ? Number.NaN : valuation,
      valuedAtCost: c.valued_at_cost === true,
    });
  }
  return { known: true, value: { krwAvailable, krwTotal, holdings }, note: "" };
}

export interface KrwView {
  known: boolean;
  /** 「KRW」 줄에 적을 글자. 답이 없으면 `—` 다. */
  text: string;
  /** `known` 이 거짓인 회에 ★그 자리에 적을 한 줄★. 참이면 빈 글자다. */
  note: string;
}

/** 원화 한 줄의 글자. 답이 없으면 `—` 이고 사유를 따로 적는다. */
export function krwBalanceView(
  ans: BalanceAnswer<CryptoAccount> | null | undefined,
  fmt: (n: number) => string,
): KrwView {
  const v = ans && ans.known ? ans.value : null;
  if (!v) {
    return { known: false, text: UNKNOWN_TEXT, note: (ans && ans.note) || BALANCE_LOADING_NOTE };
  }
  return { known: true, text: `${fmt(v.krwAvailable)}원`, note: "" };
}

export interface HoldingsView {
  known: boolean;
  rows: CryptoHolding[];
  /** 줄이 0개인 회(못 물어봤거나 정말로 없는 회)에 ★그 자리에 적을 한 줄★. */
  note: string;
  /** 머리줄에 적을 ⟪총 평가⟫. 답이 없으면 `—` 다. */
  totalText: string;
  /** 서버가 매수가로 계산했다고 말한 줄이 있는 회의 고지. 없으면 빈 글자다. */
  caveat: string;
}

/**
 * 보유현황의 줄·머리줄 글자.
 *
 * ★손익률을 0개 낸다★ 이 계약에는 매수원가 칸이 없다(위 ⑷) — 손익률은
 * ⟪잴 수 없는 것⟫ 이라 적지 않는다. 그 자리에는 ⟪서버가 잰⟫ 총 평가금액을 적는다.
 */
export function holdingsView(
  ans: BalanceAnswer<CryptoAccount> | null | undefined,
  fmt: (n: number) => string,
): HoldingsView {
  const v = ans && ans.known ? ans.value : null;
  if (!v) {
    return {
      known: false,
      rows: [],
      note: (ans && ans.note) || BALANCE_LOADING_NOTE,
      totalText: UNKNOWN_TEXT,
      caveat: "",
    };
  }
  const rows = v.holdings;
  const sum = rows.reduce((s, r) => s + (Number.isFinite(r.valuation) ? r.valuation : 0), 0);
  return {
    known: true,
    rows,
    note: rows.length === 0 ? HOLDINGS_EMPTY_NOTE : "",
    totalText: `${fmt(Math.round(sum))}원`,
    caveat: rows.some((r) => r.valuedAtCost) ? VALUED_AT_COST_NOTE : "",
  };
}

/** 한 줄의 평가금액 글자. 못 읽은 회는 `—` 다(⟪0원⟫ 이라고 적지 않는다). */
export function holdingValuationText(row: CryptoHolding, fmt: (n: number) => string): string {
  return Number.isFinite(row.valuation) ? `${fmt(Math.round(row.valuation))}원` : UNKNOWN_TEXT;
}

/** 고객이 고른 코인의 보유 수량. 못 물어본 회는 `null`(0 이 아니다). */
export function heldAmount(
  ans: BalanceAnswer<CryptoAccount> | null | undefined,
  symbol: string,
): number | null {
  const v = ans && ans.known ? ans.value : null;
  if (!v) return null;
  const row = v.holdings.find((r) => r.symbol === symbol);
  return row ? row.amount : 0;
}

export type PctResult = { ok: true; quantity: string } | { ok: false; note: string };

/**
 * 비율 버튼이 낼 수량.
 *
 * ★종전 결함★ `krwBalance * pct / parseFloat(price)` 를 ⟪조건 없이⟫ 적어,
 * 잔고를 못 물어본 회(운영 403)에도 ★수량 `0.00000000`★ 을 칸에 넣었다 —
 * 고객은 그것이 ⟪잔고가 0원⟫ 이라는 뜻인지 ⟪못 물어봤다⟫ 는 뜻인지 알 길이 없었다.
 */
export function buyPctQuantity(
  ans: BalanceAnswer<CryptoAccount> | null | undefined,
  pct: number,
  priceText: string,
): PctResult {
  const v = ans && ans.known ? ans.value : null;
  if (!v) return { ok: false, note: (ans && ans.note) || PCT_NEEDS_KRW_NOTE };
  const price = Number(priceText);
  if (!Number.isFinite(price) || price <= 0) return { ok: false, note: PCT_NEEDS_PRICE_NOTE };
  return { ok: true, quantity: ((v.krwAvailable * pct) / price).toFixed(8) };
}

/** 매도 비율 버튼이 낼 수량. 보유 수량을 못 물어본 회는 ⟪0⟫ 을 적지 않는다. */
export function sellPctQuantity(
  ans: BalanceAnswer<CryptoAccount> | null | undefined,
  pct: number,
  symbol: string,
): PctResult {
  const held = heldAmount(ans, symbol);
  if (held === null) return { ok: false, note: (ans && ans.note) || PCT_NEEDS_COIN_NOTE };
  return { ok: true, quantity: (held * pct).toFixed(8) };
}
