// 폰 「주문 > 매도」 탭의 [전량] 버튼 판정 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ″)
//
// ★고치기 전에 무엇이 없었나(실측 — 추측 0건)★
//   직전 조각 ㋿¹⁹⁵ᶠ 는 매도 탭에 「이 계좌 보유 N주」를 **보여주기만** 했다. 고객은 그
//   수를 눈으로 읽고 수량 칸에 **손으로 다시 쳐야** 했다. `app/order.tsx` 의 수량 행은
//   `side === 'modify'` 일 때만 [전량] 을 그린다(그 밖에는 [주]·[가] 단위 버튼뿐) —
//   즉 매도 탭에는 채워 넣을 버튼이 **0개**였다. 손으로 옮겨 적다 한 자리 틀리면 보유보다
//   많은 수량이 나가고, 증권사·거래소가 그때서야 거절한다.
//
// ★백로그가 「두 판정을 한 벌로 합칠지 따로 둘지부터 정하고 집어라」고 못박았다 —
//   따로 둔다★ 근거가 다르기 때문이다:
//   · 정정 탭의 `allQtyFill` 은 **미체결 주문의 `order_quantity`**(서버가 통째로
//     갈아끼우는 칸)를 채운다. 근거는 `/api/account/pending` 의 그 주문 한 줄이다.
//   · 여기는 **`/api/account/holdings` 의 보유 수량**이다. 주문이 아니라 잔고다.
//   합치면 「전량이 무엇의 전량인가」가 화면마다 달라지고, 실패 사유도 섞인다
//   (한쪽은 '이 주문을 못 찾았다', 다른 쪽은 '이 계좌 보유를 못 읽었다').
//   대신 **모양은 같게** 뒀다 — `{ kind: 'ready' | 'blocked' }` 로 화면 배선이 한 벌이다.
//
// ★§178 — 재지 못한 수를 채우지 않는다★ 조회 전·조회 중·조회 실패·이 계좌 줄 없음에는
//   채울 값이 손에 없다. `allQtyFill` 과 **같은 규칙**이다 — [전량] 은 서버에 물을 것이
//   없는 화면 안의 채우기라, 못 쟀으면 지어내지 않고 왜 못 하는지 말한다.
//   ★다만 막는 것은 [전량] 뿐이다★ 매도 주문 자체는 여전히 막지 않는다(가동중이 아닌
//   계좌의 보유는 이 응답에 아예 오지 않으므로 — `sellableQty.ts` 가 적어 둔 그대로).

import type { SellableState } from './sellableQty';
import { SELLABLE_SCOPE_NOTE, SELLABLE_LOCKED_NOTE } from './sellableQty';
import { executedQtyText } from './executedFillTag';

/** 보유를 못 읽었을 때 앞에 붙는 한 줄. 뒤에는 그 상태가 이미 말하고 있는 사유가 온다. */
export const SELL_ALLQTY_CANNOT = '보유 수량을 재지 못해 [전량] 을 채우지 않습니다.';

/**
 * ★쪼갤 수 없는 수는 채우지 않는다★ 이 폼의 수량 칸은 숫자만 받고
 * (`sanitizeQtyInput` 이 `[^0-9]` 를 떼어낸다) 주문은 `quantity: Number(qty)` 로 나간다.
 * 0.5 를 채우면 `0`, 6.99451991 을 채우면 `6` 이 되어 **재 본 수와 다른 주문**이 된다.
 * 잘라서 채우느니 못 채우는 이유를 말한다.
 */
export function sellAllQtyFractionNote(qty: number): string {
  return (
    `이 계좌 보유가 ${executedQtyText(qty)} 로 정수가 아닙니다. ` +
    '이 폼의 수량 칸은 정수만 받아 소수점 아래를 잘라야 하는데, ' +
    '자른 수를 채우면 재 본 보유와 다른 수량으로 주문이 나갑니다.'
  );
}

/**
 * 매도가능이 0 일 때. ★보유가 없다고는 말하지 않는다★ 들고는 있는데 전부 묶인 것이다.
 */
export function sellAllQtyAllLockedNote(qtyText: string): string {
  return (
    `이 계좌 보유 ${qtyText} 가 모두 주문에 묶여 있어 [전량] 으로 채울 수량이 없습니다.\n` +
    SELLABLE_LOCKED_NOTE
  );
}

/** 보유가 0 이하일 때. 채울 수량이 없다. */
export function sellAllQtyEmptyNote(qty: number): string {
  return `이 계좌 보유가 ${executedQtyText(qty)} 라 [전량] 으로 채울 수량이 없습니다.`;
}

export type SellAllQtyFill =
  /** 채워도 된다. `qty` 를 수량 칸에 그대로 넣고 `note` 를 화면에 적는다. */
  | { kind: 'ready'; qty: string; note: string }
  /** 채울 수 없다. 눌렀을 때 `note` 를 말한다 — 죽은 버튼을 만들지 않는다. */
  | { kind: 'blocked'; note: string };

/**
 * [전량] 을 누르면 매도 수량 칸에 무엇을 채우는가. 못 채우면 왜 못 채우는지.
 * 입력은 화면이 이미 만든 `sellableState()` 그대로다 — 같은 응답을 두 번 읽지 않는다
 * (읽는 곳이 둘이면 안내줄의 수와 채운 수가 갈라질 수 있다).
 */
export function sellAllQtyFill(state: SellableState): SellAllQtyFill {
  if (state.kind !== 'have') {
    // 사유는 그 상태가 이미 말하고 있는 것을 그대로 쓴다 — 같은 상황을 두 벌로 말하지 않는다.
    return { kind: 'blocked', note: `${SELL_ALLQTY_CANNOT}\n${state.note}` };
  }

  // ★'전량' 은 총 보유가 아니라 **팔 수 있는 몫**이다(조각 ㋿¹⁹³′ᵃ³‴)★
  //   미체결 매도가 걸린 종목에서 총 보유를 채우면 증권사가 그때서야 거절한다.
  //   서버가 그 칸을 준 줄에만 갈린다 — 못 받았으면(`orderable === null`) 종전 그대로
  //   총 보유를 채운다(지어낸 수로, 팔 수 있는 고객을 막지 않는다).
  const locked = state.orderable !== null && state.orderable < state.qty;
  const fillQty = locked ? (state.orderable as number) : state.qty;
  const fillText = locked ? (state.orderableText as string) : state.qtyText;

  if (!(fillQty > 0)) {
    return {
      kind: 'blocked',
      note: locked ? sellAllQtyAllLockedNote(state.qtyText) : sellAllQtyEmptyNote(fillQty),
    };
  }
  if (!Number.isInteger(fillQty)) {
    return { kind: 'blocked', note: sellAllQtyFractionNote(fillQty) };
  }
  return {
    kind: 'ready',
    qty: String(fillQty),
    // 채운 값은 안내줄이 이미 만든 문자열(`qtyText`·`orderableText`)을 그대로 옮긴다 —
    // 같은 수가 안내줄과 [전량] 안내에서 다른 수·다른 단위로 보이면 안 된다.
    note: locked
      ? `[전량] 이 계좌의 매도가능 ${fillText} 를 수량 칸에 채웠습니다. ` +
        `보유 ${state.qtyText} 중 나머지는 이미 주문에 묶여 있습니다.\n${SELLABLE_SCOPE_NOTE}`
      : `[전량] 이 계좌의 보유 ${fillText} 를 수량 칸에 채웠습니다.\n${SELLABLE_SCOPE_NOTE}`,
  };
}
