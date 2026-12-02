// 폰 「주문」 확인창의 «이 수량을 낼 수 있는가» 한 줄 (2026-09-10, 조각 ⓟ¹ᵐ)
//
// ★고치기 전에 무엇이 없었나(실측 — 추측 0건)★
//   이 화면은 매수 탭에서 「매수가능 금액」을, 매도 탭에서 「이 계좌 보유 N주」를 이미
//   재서 폼에 적고 있다(`buyableCash.ts` · `sellableQty.ts`). [최대]·[전량] 버튼도 그
//   수를 근거로 채운다. 그런데 **고객이 손으로 친 수량은 그 수와 한 번도 견주지 않았다** —
//   `orderBlockReason`(`phoneOrderTarget.ts:163`)이 보는 것은 계좌 유무·자산군·수량 양수·
//   지정가 가격뿐이고, 확인창(`OrderConfirmModal`)은 계좌·종목·수량·금액을 «적기만» 한다.
//   폼의 안내줄은 스크롤 위쪽에 있고 확인창이 그것을 덮는다. 그래서 보유 100주인 계좌에
//   1000 을 쳐도 확인창은 「매도 · 1,000주」라고만 하고 [매도 주문 실행] 까지 그대로 간다.
//   거절은 증권사가 하고, 고객은 왜 거절됐는지 확인창에서 읽을 수 없었다.
//
// ★막지 않는다 — 말만 한다★ `buyableCash.ts`·`sellableQty.ts` 가 세운 규칙 그대로다.
//   가동중이 아닌 계좌의 잔고·보유는 아예 조회되지 않고(§178), 우리가 잰 수는 조회 «시점»
//   의 것이다. 이 한 줄로 주문을 막으면 낼 수 있는 고객이 못 낸다. 판정은 증권사가 한다.
//
// ★새 판정도 새 요율도 짓지 않았다★ 매수는 [최대] 가 쓰는 `maxBuyableQty`(수수료 포함)를
//   **그대로** 부르고, 매도는 [전량] 이 쓰는 '매도가능 vs 총 보유' 갈래를 그대로 따른다.
//   두 벌이 되면 버튼이 채운 수와 확인창이 견주는 수가 갈린다.
//
// ★못 잰 회에는 아무 말도 하지 않는다(§178)★ 조회 전·조회 중·조회 실패·서버가 금액을
//   못 낸 계좌에는 견줄 수가 손에 없다. 「초과일지도 모른다」고 겁주지 않는다 —
//   폼의 안내줄이 이미 «왜 못 쟀는지» 를 말하고 있다.
//   시장가 매수도 마찬가지다: 체결가를 시장이 정하므로 곱할 값이 없다
//   (`BUY_MAXQTY_MARKET_NOTE` 가 [최대] 에서 이미 말하는 그 사정이다).

import type { BuyableState } from './buyableCash';
import { cashFieldQtyNote, krwText } from './buyableCash';
import type { SellableState } from './sellableQty';
import { SELLABLE_SCOPE_NOTE } from './sellableQty';
import { BUY_MAXQTY_SCOPE_NOTE, buyMaxQtyNoneNote, maxBuyableQty } from './buyMaxQtyFill';
import { TRADE_FEE_LABEL } from './orderConfirmAmounts';
import { executedQtyText } from './executedFillTag';

export interface OrderCapacityInput {
  side: 'buy' | 'sell';
  /** 확인창이 실제로 싣는 수량(폼 「수량」 칸). */
  qty: number;
  /** 폼 「가격」 칸. 지정가일 때만 주문에 실린다. */
  price: number;
  isMarket: boolean;
  /** 화면이 이미 만든 상태 그대로. 같은 응답을 두 번 읽지 않는다. */
  buyable: BuyableState;
  sellable: SellableState;
}

/**
 * 증권사가 무엇이라 되돌리는가. ★새 글자를 짓지 않았다★ 두 문장 다 [최대]·[전량]
 * 머리주석이 이미 적어 둔 그 말이다(`buyMaxQtyFill.ts` · `sellAllQtyFill.ts`).
 */
export const CAPACITY_BUY_REJECT = '증권사가 「주문가능금액 부족」으로 거절할 수 있습니다.';
export const CAPACITY_SELL_REJECT = '증권사·거래소가 「주문가능수량 초과」로 거절할 수 있습니다.';

/** 매수가능 금액으로 살 수 있는 최대 주수를 말하는 한 줄(한 주도 못 사는 회는 뺀다). */
export function capacityBuyLimitText(budgetWord: string, cashText: string, price: number, max: number): string {
  return (
    `${budgetWord} ${cashText} 로 ${krwText(price)} 에 살 수 있는 것은 최대 ${max.toLocaleString()}주입니다 ` +
    `(수수료 ${TRADE_FEE_LABEL} 포함).`
  );
}

/**
 * 확인창에 띄울 «수량이 넘친다» 한 줄. 넘치지 않거나 견줄 수를 못 쟀으면 `null` —
 * 그 회의 확인창은 종전과 글자 하나 다르지 않다.
 */
export function orderConfirmCapacityWarning(input: OrderCapacityInput): string | null {
  const { side, qty, price, isMarket, buyable, sellable } = input;
  if (!Number.isFinite(qty) || qty <= 0) return null;

  if (side === 'buy') {
    // 곱할 가격이 없으면 견줄 수가 없다 — [최대] 가 같은 갈래에서 채우지 않는 그 사정이다.
    if (isMarket) return null;
    if (!(typeof price === 'number' && Number.isFinite(price) && price > 0)) return null;
    if (buyable.kind !== 'have') return null;

    const max = maxBuyableQty(buyable.cash, price);
    if (qty <= max) return null;

    const head =
      max <= 0
        ? buyMaxQtyNoneNote(buyable.budgetWord, buyable.cash, price)
        : capacityBuyLimitText(buyable.budgetWord, buyable.cashText, price, max);
    // 숫자의 이름표를 못 받은 회에는 그 사정을 그대로 잇는다(확인된 값이면 `null`).
    const basis = cashFieldQtyNote(buyable.fieldNote);
    return (
      `${head}\n지금 수량은 ${executedQtyText(qty)}주입니다 — ${CAPACITY_BUY_REJECT}\n` +
      BUY_MAXQTY_SCOPE_NOTE +
      (basis === null ? '' : `\n${basis}`)
    );
  }

  if (sellable.kind !== 'have') return null;

  // ★'낼 수 있는 몫' 은 총 보유가 아니라 매도가능이다([전량] 과 같은 갈래)★
  //   서버가 그 칸을 준 줄에만 갈린다 — 못 받았으면 총 보유와 견준다(지어낸 수로 막지 않는다).
  const locked = sellable.orderable !== null && sellable.orderable < sellable.qty;
  const limit = locked ? (sellable.orderable as number) : sellable.qty;
  const limitText = locked ? (sellable.orderableText as string) : sellable.qtyText;
  if (qty <= limit) return null;

  const head = locked
    ? `이 계좌의 매도가능은 ${limitText} 입니다 (보유 ${sellable.qtyText} 중 나머지는 이미 주문에 묶여 있습니다).`
    : `이 계좌의 이 종목 보유는 ${limitText} 입니다.`;
  return `${head}\n지금 수량은 ${executedQtyText(qty)}주입니다 — ${CAPACITY_SELL_REJECT}\n${SELLABLE_SCOPE_NOTE}`;
}
