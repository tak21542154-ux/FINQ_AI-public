// 폰 「주문 > 매수」 탭의 [최대] 버튼 판정 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′²)
//
// ★고치기 전에 무엇이 없었나(실측 — 추측 0건)★
//   직전 조각 ㋿¹⁹⁵ᶠ′ 는 매수 탭에 「매수가능 12,345원」을 **보여주기만** 했다.
//   `app/order.tsx` 의 수량 행에서 채워 넣는 버튼은 `side === 'modify'` 의 [전량]
//   (`allQtyFill`)과 `side === 'sell'` 의 [전량](`sellAllQtyFill`) 둘뿐이고 —
//   **매수 탭에는 0개**였다. 고객은 금액을 눈으로 읽고 가격으로 **암산해서** 수량을
//   손으로 쳐야 했다. 한 주 넘게 치면 증권사가 「주문가능금액 부족」으로 거절한다.
//
// ★백로그가 「집기 전에 정하라」고 못박은 둘 — 여기서 답한다★
//   1) **수수료를 모른 채 `현금 ÷ 가격` 을 채우면 넘친다.** 그래서 나눗셈을 그대로
//      쓰지 않는다. 이 폼이 **이미 고객에게 말하고 있는** 매수 수수료율
//      (`orderConfirmAmounts.ts` — 확인창의 「수수료 (0.015%)」 줄)을 그대로 써서
//      **수수료까지 포함한 총 매수금액이 매수가능 금액을 넘지 않는** 최대 정수 주수를
//      낸다. ★새 표기 규칙 0개★ — 새 요율을 짓지 않았고, 두 화면이 같은 상수를 읽는다.
//      국내주식 **매수에는 거래세가 없다**(같은 파일이 `side === 'sell'` 에만 0.23% 를
//      붙인다). 없는 세금을 빼서 살 수 있는 주수를 줄이지 않는다.
//   2) **시장가는 나눌 가격이 아예 없다.** 시장가 주문은 가격 칸의 숫자를 싣지 않고
//      (`app/order.tsx` `price: isMarket ? undefined : Number(price)`) 체결가를 시장이
//      정한다. 그 갈래에서는 채우지 않고 **왜 못 채우는지** 말한다.
//
// ★§178 — 재지 못한 수를 채우지 않는다★ 조회 전·조회 중·조회 실패·서버가 금액을 못 낸
//   계좌에는 채울 근거가 손에 없다. `sellAllQtyFill` 과 **같은 규칙**이고 모양도 같다
//   (`{ kind: 'ready' | 'blocked' }`) — 화면 배선이 한 벌이다.
//   ★다만 막는 것은 [최대] 뿐이다★ 매수 주문 자체는 여전히 막지 않는다
//   (`buyableCash.ts` 가 세운 그대로 — 못 읽은 것을 '살 돈이 0원' 으로 읽으면 안 된다).

import type { BuyableState } from './buyableCash';
import { cashFieldQtyNote, krwText } from './buyableCash';
import { TRADE_FEE_LABEL, TRADE_FEE_RATE, tradeFee } from './orderConfirmAmounts';

/** 매수가능 금액을 못 읽었을 때 앞에 붙는 한 줄. 뒤에는 그 상태가 이미 말한 사유가 온다. */
export const BUY_MAXQTY_CANNOT = '매수가능 금액을 재지 못해 [최대] 를 채우지 않습니다.';

/**
 * 시장가 갈래. 문장 앞머리는 `orderConfirmAmounts` 의 시장가 안내와 같은 말이다
 * (같은 사실을 두 벌의 어휘로 말하지 않는다).
 */
export const BUY_MAXQTY_MARKET_NOTE =
  '시장가는 체결 가격이 시장에서 정해집니다. 나눌 가격이 없어 매수가능 금액으로 몇 주를 ' +
  '살 수 있는지 미리 계산할 수 없습니다 — 지정가로 바꾸고 주문가를 입력하면 [최대] 가 채웁니다.';

/** 지정가인데 가격 칸이 비어 있다(또는 0 이하다). 나눌 수가 없다. */
export const BUY_MAXQTY_NO_PRICE_NOTE =
  '주문가를 아직 입력하지 않아 매수가능 금액으로 몇 주를 살 수 있는지 계산할 수 없습니다.';

/**
 * 매수가능 금액은 읽었는데 그 돈으로 한 주도 못 산다.
 *
 * ★이름을 확인한 값에만 「매수가능」이라 부른다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ)★ 위 안내줄이
 * 「증권사 잔고 (항목 미확인)」이라 적는데 이 문장만 「매수가능」이라 부르면 고객은
 * 둘이 다른 값인 줄 안다 — 이름은 안내줄과 **같은 한 벌**(`budgetWord`)이 부른다.
 */
export function buyMaxQtyNoneNote(budgetWord: string, cash: number, price: number): string {
  return (
    `${budgetWord} ${krwText(cash)} 로는 ${krwText(price)} 짜리를 한 주도 살 수 없습니다 ` +
    `(수수료 ${TRADE_FEE_LABEL} 포함).`
  );
}

/**
 * ★이 수가 재지 **않은** 것★ 여기 쓰는 수수료율은 이 앱의 확인창이 쓰는 값이고,
 * 고객의 증권사·계좌 등급에 따라 실제 요율은 다를 수 있다. 유관세·증거금이 붙는
 * 상품이면 더 필요할 수도 있다 — 그래서 마지막 판정은 증권사가 한다고 적는다.
 */
export const BUY_MAXQTY_SCOPE_NOTE =
  `수수료는 이 앱의 확인창과 같은 ${TRADE_FEE_LABEL} 로 셈했습니다 — 증권사 실제 요율이 ` +
  '이보다 높으면 한 주가 모자랄 수 있고, 그때는 증권사가 거절합니다.';

export type BuyMaxQtyFill =
  /** 채워도 된다. `qty` 를 수량 칸에 그대로 넣고 `note` 를 화면에 적는다. */
  | { kind: 'ready'; qty: string; note: string }
  /** 채울 수 없다. 눌렀을 때 `note` 를 말한다 — 죽은 버튼을 만들지 않는다. */
  | { kind: 'blocked'; note: string };

export interface BuyMaxQtyInput {
  /** 화면이 이미 만든 `buyableState()` 그대로. 같은 응답을 두 번 읽지 않는다. */
  state: BuyableState;
  /** 폼 「가격」 칸의 값. 지정가일 때만 주문에 실린다. */
  price: number;
  isMarket: boolean;
}

/** 수수료까지 얹은 총 매수금액. 확인창이 쓰는 식(`tradeFee`) 그대로다. */
function totalWithFee(qty: number, price: number): number {
  const amount = qty * price;
  return amount + tradeFee(amount);
}

/**
 * 이 현금으로 살 수 있는 **최대 정수 주수**. 못 사면 0.
 *
 * 연속식(`cash / (price * (1 + 요율))`)으로 한 번에 내려온 뒤, 확인창이 실제로 쓰는
 * **반올림된 수수료** 기준으로 한 칸만 보정한다(반올림 때문에 한 주 차이가 날 수 있다).
 * 루프를 돌지 않으므로 금액이 아무리 커도 시간이 늘지 않는다.
 */
export function maxBuyableQty(cash: number, price: number): number {
  if (!(cash > 0) || !(price > 0)) return 0;
  let q = Math.floor(cash / (price * (1 + TRADE_FEE_RATE)));
  if (!Number.isFinite(q) || q < 0) return 0;
  if (q > 0 && totalWithFee(q, price) > cash) q -= 1;
  if (totalWithFee(q + 1, price) <= cash) q += 1;
  return q;
}

/**
 * [최대] 를 누르면 매수 수량 칸에 무엇을 채우는가. 못 채우면 왜 못 채우는지.
 */
export function buyMaxQtyFill(input: BuyMaxQtyInput): BuyMaxQtyFill {
  const { state, price, isMarket } = input;
  if (state.kind !== 'have') {
    // 사유는 그 상태가 이미 말하고 있는 것을 그대로 쓴다 — 같은 상황을 두 벌로 말하지 않는다.
    return { kind: 'blocked', note: `${BUY_MAXQTY_CANNOT}\n${state.note}` };
  }
  if (isMarket) return { kind: 'blocked', note: BUY_MAXQTY_MARKET_NOTE };
  if (!(typeof price === 'number' && Number.isFinite(price) && price > 0)) {
    return { kind: 'blocked', note: BUY_MAXQTY_NO_PRICE_NOTE };
  }

  const qty = maxBuyableQty(state.cash, price);
  if (qty <= 0) {
    return { kind: 'blocked', note: buyMaxQtyNoneNote(state.budgetWord, state.cash, price) };
  }

  // ★막지 않고 채우되 말한다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ)★ 옛 키움 브리지가 붙은 계좌에서 이 주수는
  // 주문가능금액이 아니라 **계좌 총액** 기준일 수 있다 — 그대로 채우되 그 사실을 낸다.
  // 수량을 안 채우면 고객은 버튼이 고장 난 줄 알고, 조용히 채우면 증권사가 되돌린다.
  // 우리는 진짜 주문가능금액을 모르므로 **주수를 임의로 깎지 않는다**(§178).
  // 확인된 값이면 `null` 이라 종전 문장이 한 글자도 안 바뀐다.
  const basisNote = cashFieldQtyNote(state.fieldNote);
  return {
    kind: 'ready',
    qty: String(qty),
    // 채운 수의 **근거 셋**(매수가능 금액·주문가·수수료)을 그대로 남긴다. 금액 문자열은
    // 안내줄이 이미 만든 것(`state.cashText`)을 옮긴다 — 같은 현금이 두 줄에서 다른
    // 수로 보이면 안 된다. 이름도 안내줄과 같은 한 벌(`state.budgetWord`)이 부른다.
    note:
      `[최대] ${state.budgetWord} ${state.cashText} 로 ${krwText(price)} 에 살 수 있는 ` +
      `${qty}주를 수량 칸에 채웠습니다.\n${BUY_MAXQTY_SCOPE_NOTE}` +
      (basisNote === null ? '' : `\n${basisNote}`),
  };
}
