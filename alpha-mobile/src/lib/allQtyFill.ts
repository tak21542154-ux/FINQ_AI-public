// 폰 「주문 > 정정/취소」 탭의 [전량] 버튼 판정 (2026-09-05, 조각 ㋿¹⁹⁵′ᶜ²)
//
// ★왜 이 파일이 생겼나★ [전량] 은 눌러도 **배경색만 바뀌었다.**
//   `app/order.tsx` 에 `const [isAllQty, setIsAllQty] = useState(false)` 와
//   `<BeigeBtn label="전량" active={isAllQty} onPress={() => setIsAllQty(!isAllQty)} />`
//   두 줄뿐이었다 — `isAllQty` 를 읽는 곳이 그 `active` 하나라 **수량 칸은 그대로**였다.
//
// ★백로그가 적어 둔 처방(「전량 = 미체결 전량」)은 이 백엔드에서 틀렸다 — 먼저 쟀다★
//   `alpha-backend/app/api/routes/order.py:164` 는
//     order.order_price    = data.new_price
//     order.order_quantity = data.new_quantity      ← **주문량을 통째로 갈아끼운다**
//   이고 `executed_quantity` 는 손대지 않는다. 그러니 부분체결 주문
//   (주문량 10 · 체결 3 · 미체결 7)에 `new_quantity = 7` 을 보내면 주문량이 7 이 되고
//   체결 3 은 그대로라 **미체결이 7 → 4 로 쪼그라든다.** 백로그대로 채웠으면 [전량] 이
//   조용히 3주를 죽였을 것이다.
//   → 이 백엔드에서 「한 주도 죽이지 않는 전량」은 **`order_quantity`(체결+미체결)** 다.
//
// ★그래서 고객에게 무엇이 달라지나★ 표 줄을 누르면 수량·가격이 **둘 다** 그 주문 값으로
//   되돌아간다(`app/order.tsx` 의 줄 `onPress`). 가격만 고치려다 -/+ 로 수량을 건드린
//   고객이 수량만 되돌리려고 줄을 다시 누르면 **방금 친 가격까지 날아간다.**
//   [전량] 은 가격을 건드리지 않고 수량만 되돌린다.
//
// ★§178 — 모르는 수를 채우지 않는다★ 조회 전·조회 중·조회 실패에는 이 주문의 주문량을
//   손에 쥔 적이 없다. [취소]·[정정] 은 그럴 때 **막지 않는다**(판정을 서버가 하므로).
//   하지만 [전량] 은 서버에 물을 것이 없는 **화면 안의 채우기**라, 못 쟀으면 채울 값이
//   없다 — 그때는 지어내지 않고 왜 못 하는지 말한다.

import type { PendingListState, PendingRow, PendingScopePanel } from './pendingOrdersView';
import {
  pendingQueriedEmpty,
  pendingRowFor,
  pendingNumberText,
  withPendingActionScope,
} from './pendingOrdersView';
import { CANCEL_NOT_IN_LIST } from './cancelPendingOrder';
import { MODIFY_NEED_ORDER_NO, MODIFY_NOTHING_PENDING } from './modifyPendingOrder';

/** 아직 조회한 적이 없어 이 주문의 주문량을 모를 때. 채우지 않고 사유를 낸다. */
export const ALLQTY_NOT_MEASURED =
  '미체결 주문을 아직 조회하지 못해 이 주문의 주문량을 모릅니다. [다시 조회] 로 목록을 받아 주세요.';

/** 조회는 됐는데 서버가 그 줄의 주문량을 안 줬을 때(또는 1 이상 정수가 아닐 때). */
export const ALLQTY_NO_QUANTITY =
  '서버가 이 주문의 주문량을 주지 않았습니다. 전량이 몇 주인지 모르는 채로 채우지 않습니다.';

export type AllQtyFill =
  /** 채워도 된다. `qty` 를 수량 칸에 그대로 넣는다. `note` 는 있을 때만 화면에 적는다. */
  | { kind: 'ready'; qty: string; note: string | null }
  /** 채울 수 없다. 눌렀을 때 `note` 를 말한다 — 죽은 버튼을 다시 만들지 않는다. */
  | { kind: 'blocked'; note: string };

export interface AllQtyFillInput {
  /** 주문번호 칸의 값(고객이 직접 쳤거나, 표 줄을 눌러 채워졌다). */
  orderNo: string;
  /** 미체결 표가 지금 무엇을 말하고 있는가. `pendingListState()` 가 준 그것. */
  list: PendingListState;
  /**
   * 아래 「…미체결 주문」 칸의 상태(`pendingScopePanelFor` 가 준 그것 · 조각 ᶜᵖⁿ-b⁶ᵃ³ˣ¹ᵇ).
   *
   * ★막는 갈래는 이 값으로 0줄도 바뀌지 않는다★ 바뀌는 것은 **막는 말의 뒤 한 줄**
   * 뿐이고, 그것도 «이 장부에 그 줄이 없다» 고 말하는 둘(`MODIFY_NOTHING_PENDING`·
   * `CANCEL_NOT_IN_LIST`)에만 붙는다 — [취소]·[정정] 이 붙이는 자리와 **같은 둘**이다.
   *
   * ★수량을 «저기서 가져온다» 고는 하지 않는다(§178)★ 아래 칸의 줄은 이 표의
   * 주문량이 아니고, 애초에 그 주문은 이 장부에 없어 [정정] 자체가 안 나간다. 그래서
   * 붙는 말은 [취소]·[정정] 과 **글자 그대로 같다** — 막힌 이유가 같으니 갈 곳도 같다.
   * 나머지 셋(`MODIFY_NEED_ORDER_NO`·`ALLQTY_NOT_MEASURED`·`ALLQTY_NO_QUANTITY`)은
   * «어느 장부인가» 가 아니라 «그 수를 모른다» 는 말이라 종전 그대로 둔다(할 일이
   * 이미 그 문장 안에 있다 — 번호를 넣거나 [다시 조회] 하거나).
   */
  panel?: PendingScopePanel | null;
}

/**
 * 수량 칸을 이 표에서 채운 자리 — **무엇을 눌렀는가**. 채워지는 값도 뒤따르는 위험도
 * 똑같으므로 말도 같아야 한다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁷). 다른 것은 첫 낱말뿐이다.
 */
export type QtyFillTrigger =
  /** [전량] 버튼. */
  | 'allqty'
  /** 미체결 표의 줄을 눌러 수량·가격이 그 주문 값으로 채워진 자리. */
  | 'rowtap';

/**
 * 부분체결 줄에서만 나오는 말. ★표의 「미체결」 칸과 채워지는 값이 다르다★
 * 미체결 7 을 보고 [전량] 을 눌렀는데 10 이 채워지면 고객은 잘못 읽는다 — 그러니 말한다.
 * 체결량을 **실제로 읽었을 때만** 만든다(0 으로 넘겨짚지 않는다).
 *
 * ★줄을 눌러 채운 회도 같은 말을 한다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁷)★ 표 줄 `onPress` 는
 * `r.quantityValue` — [전량] 과 **글자 그대로 같은 값**을 수량 칸에 넣는데, 여태
 * 아무 말도 안 했다. 그래서 미체결 7 을 보고 줄을 누른 고객 화면에는 10 만 서고,
 * 「7 이어야 하는데」 하며 손으로 7 로 고쳐 [정정] 을 누르면 남은 미체결이 4 로
 * 쪼그라든다 — 이 함수가 [전량] 쪽에서 이미 막고 있던 바로 그 사고다.
 * 같은 사실을 누른 자리에 따라 말하고 말지 않으면 둘 중 하나가 거짓이다(§178).
 */
export function allQtyNote(row: PendingRow, trigger: QtyFillTrigger = 'allqty'): string | null {
  if (row.executedValue === null || row.executedValue <= 0) return null;
  const ordered = row.quantityValue === null ? '-' : pendingNumberText(row.quantityValue);
  const unfilled = row.unfilledValue === null ? '-' : pendingNumberText(row.unfilledValue);
  // 뒤 두 문장은 한 글자도 갈리지 않는다 — 같은 값을 채웠으니 같은 위험이다.
  const lead = trigger === 'rowtap' ? '표의 줄을 눌러' : '[전량]';
  return (
    `${lead} 이 주문의 주문량 ${ordered} 을 채웠습니다. ` +
    `그중 ${pendingNumberText(row.executedValue)} 는 이미 체결됐고 미체결은 ${unfilled} 입니다. ` +
    '정정 수량은 체결분을 포함한 주문량으로 보냅니다 — 더 적게 보내면 남은 미체결이 줄어듭니다.'
  );
}

/** [전량] 을 누르면 수량 칸에 무엇을 채우는가. 못 채우면 왜 못 채우는지. */
export function allQtyFill(input: AllQtyFillInput): AllQtyFill {
  const measuredEmpty =
    pendingQueriedEmpty(input.list);

  // 「이 장부에 그 줄이 없다」 고 말할 때만 아래 칸을 가리킨다(한 벌은 `pendingOrdersView`).
  const scoped = (note: string) => withPendingActionScope(note, input.panel);

  const orderNumber = input.orderNo.trim();
  if (!orderNumber) {
    // 문구는 [정정] 것을 그대로 쓴다 — 같은 상황을 두 벌로 말하지 않는다.
    return {
      kind: 'blocked',
      note: measuredEmpty ? scoped(MODIFY_NOTHING_PENDING) : MODIFY_NEED_ORDER_NO,
    };
  }

  const row = pendingRowFor(input.list, orderNumber);
  // `undefined` = 아직 못 쟀다. [취소]·[정정] 과 달리 여기서는 **막는다** —
  // 서버에 물을 것이 없는 화면 안의 채우기라, 못 쟀으면 채울 값이 없다.
  if (row === undefined) return { kind: 'blocked', note: ALLQTY_NOT_MEASURED };
  if (row === null) {
    return {
      kind: 'blocked',
      note: measuredEmpty ? scoped(MODIFY_NOTHING_PENDING) : scoped(CANCEL_NOT_IN_LIST),
    };
  }

  const ordered = row.quantityValue;
  // 서버 스키마가 `new_quantity: int` 다. 정수 1 이상이 아니면 채워 봐야 [정정] 이 막는다.
  if (ordered === null || !Number.isInteger(ordered) || ordered < 1) {
    return { kind: 'blocked', note: ALLQTY_NO_QUANTITY };
  }

  return { kind: 'ready', qty: String(ordered), note: allQtyNote(row) };
}
