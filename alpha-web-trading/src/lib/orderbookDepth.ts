/**
 * orderbookDepth.ts — 코인(현물) 매매화면 ★호가창 한 줄★ 이 ⟪쌓인 수량⟫ 을
 * 정직하게 적고, 깊이 막대가 ⟪무엇에 비례하는지⟫ 를 갖게 한다.
 *
 * ★왜 있는가(§178 · 2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★실재하는 호가를 「0.000」 이라고 적었다★ `CryptoTrading.tsx` 의 호가 줄은
 *     수량을 `a.quantity.toFixed(3)` 로 적었다. 업비트 BTC 호가 한 칸은 흔히
 *     0.001 BTC 아래라(≈16만원 단위) 그 칸이 ★「0.000」★ 이 됐다 — 고객은
 *     ⟪그 가격에 아무것도 없다⟫ 고 읽는데 실제로는 쌓여 있었고, 그 줄을 누르면
 *     지정가 칸에 그 가격이 꽂힌다(`onOrderbookClick`).
 *     ★`parseOrderbookSides` 는 그 칸을 버리지 않는다★ — `level()` 이 거르는 것은
 *     음수·NaN·Infinity 뿐이고 `0 < qty < 0.0005` 는 ⟪정상 호가⟫ 로 통과한다
 *     (`cryptoOrderbook.ts`). 즉 버려진 것이 아니라 ★0 이라고 적힌 것★ 이다.
 *  ⑵ ★반대쪽도 틀렸다★ 코인원·업비트의 원화 알트(예: XRP·DOGE)는 한 칸이
 *     수만~수백만 개다. `toFixed(3)` 는 그것을 `2000000.000` 처럼 적어 ⟪자리수를
 *     셀 수 없는 수⟫ 로 만든다(3자리 구분 0개 · 쓸모 없는 소수점 3자리).
 *  ⑶ ★깊이 막대는 ⟪절대 수량⟫ 에 비례했다★ `width: Math.min(80, quantity * 10)%` 다.
 *     그래서 BTC(수량 0.05)는 ★0.5% = 눈에 0픽셀★ 이고, 알트(수량 50,000)는
 *     ★모든 줄이 80% 로 포화★ 된다 — 어느 쪽이든 막대가 ⟪줄 사이의 차이⟫ 를
 *     0건 말한다. 수량이 0.1~8 사이에 우연히 들어오는 코인에서만 뜻이 있었다.
 *     ⇒ 데이터처럼 보이는 그림이 실제로는 아무것도 재지 않았다(§178).
 *
 * ★이 파일이 지키는 것★
 *  ⒜ ★0 이 아닌 것을 0 이라고 적지 않는다★ — 8자리(코인 수량의 최소 단위)로도
 *     0 이 되는 회에는 `<0.00000001` 이라고 적는다(지어낸 0 이 아니다).
 *  ⒝ 큰 수는 3자리로 끊어 적는다 — 자리수를 눈으로 셀 수 있어야 호가다.
 *  ⒞ 막대는 ⟪지금 보이는 줄들 중 가장 두꺼운 칸⟫ 에 비례한다(매도·매수를 함께
 *     견준다 — 한쪽만 기준으로 삼으면 양쪽 막대를 서로 비교할 수 없다).
 *  ⒟ ★막대의 최대 폭은 종전과 같은 80% 다★ 바뀌는 것은 ⟪무엇에 비례하는가⟫
 *     하나이고, 칸을 넘어 가격 글자를 덮지 않는다.
 *  ⒠ ★있는 것이 0픽셀로 보이지 않게★ 수량이 0 보다 크면 막대에 최소 폭을 준다 —
 *     ⟪아주 작지만 쌓여 있는 칸⟫ 과 ⟪아무것도 없는 칸⟫ 이 같은 그림이면 안 된다.
 */

import type { OrderbookLevel, OrderbookSides } from "./cryptoOrderbook";

/** 코인 수량의 최소 단위(거래소 공통 관례)는 소수점 8자리다. */
export const QTY_MAX_DECIMALS = 8;

/** 8자리로도 0 이 되는 ⟪0 보다 큰 수량⟫. ★0 이라고 적지 않는다★(§178) */
export const QTY_BELOW_MIN_TEXT = "<0.00000001";

/** 수량으로 읽을 수 없는 값. ⟪0⟫ 과 다른 글자다. */
export const QTY_UNKNOWN_TEXT = "—";

/** 막대의 최대 폭(%). ★종전 코드와 같은 값★ — 가격 글자를 덮지 않는 선이다. */
export const DEPTH_MAX_PCT = 80;

/** 막대의 최소 폭(%). 수량이 0 보다 큰 줄에만 쓴다(⒠). */
export const DEPTH_MIN_PCT = 2;

/**
 * 코인 잔량의 소수 자릿수 — ⟪유효숫자 4자리⟫(최대 8자리).
 *
 * ★이 다섯 줄은 폰·PC 와 ⟪글자까지⟫ 같다★ 같은 호가의 잔량을 세 기기가 다른
 * 글자로 적으면 어느 쪽이 맞는지 고객이 고를 수 없다(2026-10-15 에 `node` 로
 * 돌려서 쟀다 — 웹은 `0.05672272` 를 `0.0567`, 폰·PC 는 `0.05672` 라고 적었다).
 * 웹은 별도 저장소라 import 가 안 되어 ★세 번째 사본★ 이고,
 * `scripts/check_qty_text_parity.py` 의 「코인 잔량 자릿수(웹↔폰)」 쌍이
 * 이 본문을 ★글자로★ 잠근다.
 *
 * ★`8` 을 `QTY_MAX_DECIMALS` 로 쓰지 않은 것은 일부러다★ 같은 수지만, 그 검사가
 * 세 사본의 ⟪본문 글자⟫ 를 견주므로 상수 이름을 끼우면 ⟪갈라졌다⟫ 고 적힌다.
 */
export function coinQtyFractionDigits(value: number): number {
  const a = Math.abs(value);
  if (!Number.isFinite(a) || a === 0) return 0;
  return Math.min(8, Math.max(0, 3 - Math.floor(Math.log10(a))));
}

/** 수량으로 읽을 수 있는 것만 수로 단다. ★번 문자열·`null`·객제는 ⟪0⟫ 이 아니다★ —
 *  `Number("")`·`Number(null)` 은 둘 다 `0` 이라, 기다리는 것을 ⟪0 이 쌓혀 있다⟫ 고
 *  적을 수 있다(§178). 그래서 지나가는 것을 먼저 가른다. */
function asQty(raw: unknown): number {
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") {
    const t = raw.trim();
    return t ? Number(t) : NaN;
  }
  return NaN;
}

/**
 * 호가 한 칸의 수량을 고객이 읽을 글자로.
 *
 * 자리수는 ⟪수의 크기⟫ 가 정한다 — ★폰·PC 의 `formatCoinQty` 와 같은 잣대★ 다
 * (유효숫자 4자리 · 큰 수는 3자리 구분 · 쓸모 없는 꼬리 0 은 안 붙인다).
 * 로케일을 `"ko-KR"` 로 못박는 것은 ⟪같은 값이면 같은 글자⟫ 를 재게 하려는 것이고,
 * 3자리 구분·소수점 기호는 폰·PC 가 쓰는 기본 로케일과 같다.
 */
export function orderbookQtyText(qty: unknown): string {
  const n = asQty(qty);
  if (!Number.isFinite(n) || n < 0) return QTY_UNKNOWN_TEXT;
  if (n === 0) return "0";
  const text = n.toLocaleString("ko-KR", {
    maximumFractionDigits: coinQtyFractionDigits(n),
  });
  // ★여기서 0 이 나오면 그것은 ⟪0 이 아닌 수⟫ 다★ 0 이라고 적지 않는다.
  if (Number(text.replace(/,/g, "")) === 0) return QTY_BELOW_MIN_TEXT;
  return text;
}

/**
 * 지금 그리는 호가 줄들 중 ★가장 두꺼운 칸★ 의 수량. 막대의 기준이다.
 * 매도·매수를 함께 센다 — 양쪽 막대를 서로 견줄 수 있어야 한다.
 */
export function orderbookDepthMax(sides: OrderbookSides | null | undefined): number {
  const rows: OrderbookLevel[] = [...(sides?.asks ?? []), ...(sides?.bids ?? [])];
  let max = 0;
  for (const row of rows) {
    const q = asQty(row?.quantity);
    if (Number.isFinite(q) && q > max) max = q;
  }
  return max;
}

/**
 * 한 줄의 막대 폭(%). 기준(`max`)을 모르거나 수량이 0 이면 ★0 폭★ 이다 —
 * 모르는 것을 그리지 않는다.
 */
export function orderbookDepthPct(qty: unknown, max: unknown): number {
  const q = asQty(qty);
  const m = asQty(max);
  if (!Number.isFinite(q) || q <= 0) return 0;
  if (!Number.isFinite(m) || m <= 0) return 0;
  const pct = (q / m) * DEPTH_MAX_PCT;
  if (!Number.isFinite(pct)) return 0;
  if (pct >= DEPTH_MAX_PCT) return DEPTH_MAX_PCT;
  return Math.max(DEPTH_MIN_PCT, Math.round(pct * 10) / 10);
}
