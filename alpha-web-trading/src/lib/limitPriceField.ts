/**
 * limitPriceField.ts — 코인 매매화면 ⟪지정가 칸⟫ 의 주인이 누구인지 한 벌로 판단한다.
 *
 * ★이 한 벌이 막는 것(2026-10-15 소스 실측 · 추측 0건)★
 *   시세 폴링(5초)이 `setPrice(String(updated.price))` 로 칸을 ⟪조건 없이⟫ 덮었다.
 *   그래서 고객이 지정가를 쳐 넣어도 · 호가를 눌러 골라도 ★5초 안에 시세로
 *   되돌아갔다★ — 긴 숫자(원화 코인 가격은 여덟 자리다)는 다 치기 전에 덮였다.
 *   그 상태로 [매수]/[매도] 를 누르면 ⟪고객이 고르지 않은 가격⟫ 이 주문 본문
 *   (`price`)에 실린다. `/api/crypto/order` 는 고객의 거래소 키를 복호화해
 *   `buy_limit(market, req.price or 0, qty)` 를 부르는 ★실주문 경로★ 다.
 *   비율 버튼(10%·25%…)도 `krwBalance * pct / parseFloat(price)` 로 수량을 내므로
 *   덮인 가격은 ★수량까지★ 고객이 고르지 않은 값으로 만들었다.
 *
 * ★판단 규칙 — 칸에는 주인이 있다★
 *   `auto`     : 화면이 채운 값(종목을 고른 회). 시세가 바뀌면 따라간다.
 *   `customer` : 고객이 적은 값 · 호가를 눌러 고른 값. ★폴링이 손대지 않는다.★
 *
 * ★몰래 지키지 않는다★ `customer` 인 값이 현재가와 다른 회에만 ⟪현재가로⟫ 를
 *   내놓는다(`limitPriceResetOffer`). 같은 값이거나 화면이 채운 값이면 0픽셀이다.
 *
 * ★거래소를 바꾼 회에는 되돌리지 않는다★ 고객이 적은 값은 거래소를 바꿔도 고객의
 *   값이다. 현재가는 화면에 늘 떠 있고 ⟪현재가로⟫ 가 함께 뜨므로 ⟪침묵⟫ 이 아니다.
 *   ★종목을 바꾼 회에만★ 주인이 화면으로 돌아간다(다른 코인의 가격은 남길 값이 아니다).
 */

export type LimitPriceSource = "auto" | "customer";

export interface LimitPriceField {
  /** 칸에 적힌 글자 그대로. 빈 문자열일 수 있다(아직 채워지지 않은 회). */
  value: string;
  source: LimitPriceSource;
}

/** 아직 시세를 한 번도 못 받은 회 — 칸은 비어 있고 주인은 화면이다. */
export const EMPTY_LIMIT_PRICE: LimitPriceField = { value: "", source: "auto" };

/** ⟪현재가로⟫ 되돌리는 자리의 글자. 화면과 시험이 같은 글자를 쓴다. */
export const RESET_TO_LAST_LABEL = "현재가로";

/**
 * 화면이 채운 값을 ⟪글자⟫ 로 바꾸는 법.
 * ★꼴을 새로 정하지 않는다★ 기본은 종전 그대로 `String` 이고(코인 현물 화면),
 * 소수 둘째 자리까지 적던 화면(선물 `price.toFixed(2)`)은 제 꼴을 그대로 건네준다 —
 * 이 한 벌을 쓰기 시작했다고 해서 ★고객이 보던 숫자 모양이 바뀌면 안 된다★.
 */
export type LimitPriceFormat = (price: number) => string;

/** 화면이 채우는 값 — 시세를 계속 따라간다. */
export function autoLimitPrice(price: number, format: LimitPriceFormat = String): LimitPriceField {
  return { value: format(price), source: "auto" };
}

/** 고객이 적은 값 — 폴링이 손대지 않는다. */
export function customerLimitPrice(value: string): LimitPriceField {
  return { value, source: "customer" };
}

/**
 * 고객이 호가를 눌러 고른 값 — ★적은 것과 같은 무게다★.
 * 종전에는 이것도 5초 뒤에 시세로 되돌아갔다(호가 클릭이 사실상 동작하지 않았다).
 */
export function quoteClickLimitPrice(price: number): LimitPriceField {
  return { value: String(price), source: "customer" };
}

/**
 * 시세 한 틱이 들어왔을 때의 칸.
 * 주인이 고객이면 ★받은 것과 똑같은 객체★ 를 돌려준다 — React 가 다시 그리지 않는다.
 */
export function tickLimitPrice(
  field: LimitPriceField,
  price: number,
  format: LimitPriceFormat = String,
): LimitPriceField {
  if (field.source === "customer") return field;
  return autoLimitPrice(price, format);
}

/**
 * 지정가 주문인데 가격이 비어 있거나 0 이하인 회에 적을 사유. ★시장가에는 적용되지
 * 않는다★ 그 갈래는 가격 칸을 보지도 않는다(화면 자체가 「시장가」 글자만 보여 준다).
 * 유효하면 `null`(적을 것이 없다).
 *
 * ★왜 있는가(§178 · 2026-10-18 · 토니가 웹 코인 주문을 열라고 승인한 회차)★
 * `CryptoTrading.tsx handleOrder` 가 `parseFloat(price)` 를 검증 없이 주문 본문에
 * 실었다 — 칸이 비면 `NaN` 이고, `JSON.stringify({price: NaN})` 은 ⟪조용히⟫
 * `price: null` 을 만든다. 백엔드 `buy_limit(market, req.price or 0, qty)` 는 그
 * `null` 을 `0` 으로 읽어 ★가격 0 지정가 주문★ 이 실제로 나갈 길이었다(실자금).
 * 이 함수가 ⟪누르기 전에⟫ 그 길을 막는다.
 */
export function limitPriceSubmitError(
  orderType: "limit" | "market",
  value: string,
): string | null {
  if (orderType !== "limit") return null;
  const p = Number.parseFloat(value);
  if (!Number.isFinite(p) || p <= 0) {
    return "지정가는 가격이 필요합니다 — 비어 있거나 0원이면 주문을 보내지 않습니다.";
  }
  return null;
}

export interface LimitPriceResetOffer {
  show: boolean;
  label: string;
}

const NO_OFFER: LimitPriceResetOffer = { show: false, label: RESET_TO_LAST_LABEL };

/**
 * ⟪현재가로⟫ 를 내놓을 것인가.
 * ★내놓는 회★ 주인이 고객이고 · 현재가를 알고 있고(>0) · 두 값이 다르다.
 * ★안 내놓는 회★ 화면이 채운 값(따라가는 중이다) · 현재가를 모르는 회 ·
 *   고객이 적은 값이 현재가와 같은 회(되돌릴 것이 없다) · 숫자로 읽히지 않는 글자.
 */
export function limitPriceResetOffer(
  field: LimitPriceField,
  currentPrice: number,
): LimitPriceResetOffer {
  if (field.source !== "customer") return NO_OFFER;
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) return NO_OFFER;
  const typed = Number.parseFloat(field.value);
  if (Number.isFinite(typed) && typed === currentPrice) return NO_OFFER;
  return { show: true, label: RESET_TO_LAST_LABEL };
}
