// 폰 「주문 > 정정/취소」 탭의 [정정] 판정 (2026-09-05, 조각 ㋿¹⁹⁵′ᶜ)
//
// ★왜 이 파일이 생겼나★ [정정] 버튼은 앞 회차(`578652b54`)까지 「폰에서 아직 제공하지
// 않습니다. 취소한 뒤 다시 주문해 주세요.」 였다. 거짓말은 아니었지만, 고객은 가격 한 칸을
// 고치려고 **주문을 지웠다가 다시 내야** 했다 — 그 사이 호가가 지나가면 못 산다.
//
// ★배선만으로는 안 됐다 — 필드 이름이 세 칸 다 틀려 있었다★
//   `src/api/client.ts` `modifyOrder({ order_no, qty, price })` ↔ 백엔드
//   `app/schemas/schemas.py:392` `class OrderModify: order_number: str · new_price: float
//   · new_quantity: int`(셋 다 필수). 그대로 이었으면 **422** 다. 이 함수도 취소와 똑같이
//   폰 어디에서도 불린 적이 없어 여태 아무도 안 밟았다.
//
// ★정정이 도는 장부와 표가 읽는 장부가 같다★
//   표: `GET /api/account/pending` → `Order.status == "PENDING"`
//   정정: `POST /api/order/modify` → 같은 `Order` 를 `order_number` 로 찾아 값을 바꾼다
//   (`app/api/routes/order.py:129`). 즉 **표에 보이는 그 줄이 바뀐다.**
//
// ★서버가 무엇을 더 하는지 알고 보낸다★ 정정은 취소와 달리 5단계 재검증
// (`middleware/order_validator.py:83`)을 다시 돌고, BUY 면 **예수금 차액을 조정**한다
// (`order.py:154~162` — 늘어난 만큼 잔고에서 빼고, 모자라면 400). 그래서 확인창은
// '정정합니다' 로 끝내지 않고 **무엇이 얼마에서 얼마로 바뀌는지**를 보여 준다.
//
// ★§178 — 재 보지 않은 것으로 막지 않는다★ 목록 조회에 **성공했을 때만** '그 번호는
// 없다'·'바뀐 것이 없다' 고 말할 수 있다. 조회 전·조회 중·조회 실패에서는 막지 않고
// 서버가 판정하게 둔다(서버는 남의 주문·이미 체결된 주문을 404 로 되돌린다).

import type { PendingListState, PendingRow, PendingScopePanel } from './pendingOrdersView';
import {
  pendingQueriedEmpty,
  pendingRowFor,
  pendingNumberText,
  withPendingActionScope,
} from './pendingOrdersView';
import { CANCEL_NOT_IN_LIST } from './cancelPendingOrder';
import { apiErrorText } from './apiErrorText';
import { ORDER_SENT_UNKNOWN_TITLE, orderSentUnknownText } from './orderSendReach';

/** 정정이 두드리는 라우트. 문의가 오면 이 한 줄로 어디가 막혔는지 갈린다. */
export const MODIFY_ROUTE = { label: '주문 정정', path: '/api/order/modify' } as const;

/** 주문번호 칸이 비었을 때. 어떻게 채우는지까지 적는다 — 막고 끝내면 고객이 갇힌다. */
export const MODIFY_NEED_ORDER_NO =
  '정정할 주문번호를 입력하거나, 아래 미체결 표에서 줄을 누르세요.';

/** 조회해서 0건이었을 때. 이 말은 **조회에 성공했을 때만** 쓴다. */
export const MODIFY_NOTHING_PENDING = '조회된 미체결 주문이 없습니다. 정정할 주문이 없습니다.';

/**
 * 서버가 `new_price` 를 **필수**로 받는다 — 시장가로는 정정할 길이 없다.
 * 못 한다고만 하지 않고 어떻게 하면 되는지 적는다.
 */
export const MODIFY_NEEDS_LIMIT =
  '정정은 가격을 지정해야 합니다. [시장가] 를 끄고 정정할 가격을 입력하세요.';

/** 수량 칸이 정수가 아닐 때. 서버 스키마가 `int` 다. */
export const MODIFY_BAD_QTY = '정정할 수량을 1주 이상의 정수로 입력하세요.';

/** 가격 칸이 양수가 아닐 때. */
export const MODIFY_BAD_PRICE = '정정할 가격을 0보다 큰 숫자로 입력하세요.';

/** 지금 값과 똑같을 때. 보내 봐야 5단계 검증만 돌고 그대로다. */
export const MODIFY_NO_CHANGE = '가격과 수량이 지금 주문과 같습니다. 바꿀 값을 입력하세요.';

/** 서버가 성공했다면서 아무 말도 안 했을 때만 쓰는 말. */
export const MODIFY_DONE_FALLBACK = '정정 요청이 처리되었습니다.';

/** 실패 사유를 한 마디도 못 얻었을 때만 쓰는 말. */
export const MODIFY_FAIL_FALLBACK = '주문을 정정하지 못했습니다.';

/** 백엔드 `OrderModify` 그대로. 이름을 여기서 한 번만 적고 화면은 이 값을 옮기기만 한다. */
export interface ModifyBody {
  order_number: string;
  new_price: number;
  new_quantity: number;
}

export type ModifyDecision =
  /** 두드려도 된다. `body` 를 그대로 보낸다. */
  | { kind: 'ready'; body: ModifyBody; confirm: string }
  /** 두드리지 않는다. `note` 를 버튼 위에 적는다. */
  | { kind: 'blocked'; note: string };

export interface ModifyDecisionInput {
  /** 주문번호 칸의 값(고객이 직접 쳤거나, 표 줄을 눌러 채워졌다). */
  orderNo: string;
  /** 미체결 표가 지금 무엇을 말하고 있는가. `pendingListState()` 가 준 그것. */
  list: PendingListState;
  /** 수량 칸 원문. */
  qty: string;
  /** 가격 칸 원문. */
  price: string;
  /** [시장가] 체크박스. */
  isMarket: boolean;
  /**
   * 아래 「…미체결 주문」 칸의 상태(`pendingScopePanelFor` 가 준 그것 · 조각 ᶜᵖⁿ-b⁶ᵃ³ˣ¹).
   * [취소] 와 **같은 한 벌**을 쓴다 — 두 버튼이 갈라지면 한쪽만 아래 칸을 가리킨다.
   * 막는 갈래는 이 값으로 0줄도 바뀌지 않는다(붙는 것은 뒤 한 줄뿐이다).
   */
  panel?: PendingScopePanel | null;
}

/** 칸에 친 글자 → 숫자. 빈 칸·글자는 `null`(= 못 읽었다). */
function field(v: string): number | null {
  const t = v.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * 확인창에 적을 말. ★바뀌는 값을 전 → 후로 보여 준다★ '전' 은 **표가 이미 만들어 둔
 * 문자열**을 그대로 옮긴다(같은 주문이 표와 확인창에서 다른 숫자로 보이면 안 된다).
 * 줄을 못 찾았으면 전 값을 **지어내지 않고**, 무엇으로 바꾸는지만 말한다.
 */
export function modifyConfirmText(body: ModifyBody, row: PendingRow | null): string {
  const after = `가격 ${pendingNumberText(body.new_price)}원 · 주문량 ${pendingNumberText(body.new_quantity)}`;
  if (!row) {
    return (
      `주문번호 ${body.order_number} 주문을 이렇게 정정합니다.\n${after}\n` +
      '지금 주문값은 조회하지 못해 표시하지 않습니다.'
    );
  }
  return (
    `${row.side} ${row.name} (주문번호 ${body.order_number})\n` +
    `가격 ${row.price} → ${pendingNumberText(body.new_price)}\n` +
    `주문량 ${row.quantity} → ${pendingNumberText(body.new_quantity)}`
  );
}

/** [정정] 을 눌러도 되는가. 안 되면 왜 안 되는지. */
export function modifyDecision(input: ModifyDecisionInput): ModifyDecision {
  const measuredEmpty =
    pendingQueriedEmpty(input.list);

  const orderNumber = input.orderNo.trim();
  // 「이 장부에 그 줄이 없다」 고 말할 때만 아래 칸을 가리킨다(한 벌은 `pendingOrdersView`).
  const scoped = (note: string) => withPendingActionScope(note, input.panel);
  if (!orderNumber) {
    // 조회해서 0건인 것을 이미 아는데 번호까지 비었으면, 채우라고만 하면 헛수고다.
    if (measuredEmpty) return { kind: 'blocked', note: scoped(MODIFY_NOTHING_PENDING) };
    return { kind: 'blocked', note: MODIFY_NEED_ORDER_NO };
  }

  // `undefined` 는 '아직 못 쟀다' 다(조회 전·조회 중·조회 실패). 막지 않는다(§178).
  const row = pendingRowFor(input.list, orderNumber);
  if (row === null) {
    if (measuredEmpty) return { kind: 'blocked', note: scoped(MODIFY_NOTHING_PENDING) };
    // 목록에 없는 번호를 정정하면 엉뚱한 주문이 바뀐다. 문구는 [취소] 와 한 벌을 쓴다.
    return { kind: 'blocked', note: scoped(CANCEL_NOT_IN_LIST) };
  }

  if (input.isMarket) return { kind: 'blocked', note: MODIFY_NEEDS_LIMIT };

  const newQuantity = field(input.qty);
  if (newQuantity === null || !Number.isInteger(newQuantity) || newQuantity < 1) {
    return { kind: 'blocked', note: MODIFY_BAD_QTY };
  }
  const newPrice = field(input.price);
  if (newPrice === null || newPrice <= 0) {
    return { kind: 'blocked', note: MODIFY_BAD_PRICE };
  }

  if (row) {
    // ★이미 체결된 만큼보다 적게 줄이지 않는다★ 서버는 `order_quantity` 를 통째로
    // 갈아끼울 뿐 체결량과 대조하지 않는다(`order.py:164`). 그대로 보내면 '주문량보다
    // 많이 체결된' 줄이 남는다. **체결량을 실제로 읽었을 때만** 막는다.
    if (row.executedValue !== null && newQuantity < row.executedValue) {
      return {
        kind: 'blocked',
        note:
          `이미 ${pendingNumberText(row.executedValue)}주가 체결됐습니다. ` +
          '그보다 적은 수량으로는 정정할 수 없습니다.',
      };
    }
    // 지금 값과 같으면 보낼 것이 없다. **양쪽 다 읽었을 때만** 같다고 말한다.
    if (
      row.priceValue !== null &&
      row.quantityValue !== null &&
      row.priceValue === newPrice &&
      row.quantityValue === newQuantity
    ) {
      return { kind: 'blocked', note: MODIFY_NO_CHANGE };
    }
  }

  const body: ModifyBody = {
    order_number: orderNumber,
    new_price: newPrice,
    new_quantity: newQuantity,
  };
  return { kind: 'ready', body, confirm: modifyConfirmText(body, row ?? null) };
}

/**
 * 성공 응답 → 고객에게 할 말. 백엔드는 `{ message, order_number }` 를 준다
 * (`app/api/routes/order.py:178`). ★서버가 한 말을 그대로 싣는다★
 */
export function modifyDoneText(res: unknown): string {
  const body = (res ?? null) as { message?: unknown } | null;
  const msg = body && typeof body === 'object' ? body.message : null;
  if (typeof msg === 'string' && msg.trim()) return msg.trim();
  return MODIFY_DONE_FALLBACK;
}

/**
 * 실패 → 고객에게 할 말. ★새 규칙을 짓지 않는다★ 사유를 꺼내는 일은 폰의
 * `apiErrorText` 한 벌 그대로고([취소]·주문·봇 화면이 쓰는 그것), 여기서 더하는 것은
 * 어느 라우트가 막혔는지 한 줄뿐이다.
 */
export function modifyFailText(err: unknown): string {
  return `${apiErrorText(err, MODIFY_FAIL_FALLBACK)}\n요청: ${MODIFY_ROUTE.label} ${MODIFY_ROUTE.path}`;
}

/**
 * 실패 알림의 **제목**. 여태 화면이 직접 적던 글자를 그대로 옮겨 온 것이다
 * (`app/order.tsx` — `Alert.alert('주문 정정 실패', …)`).
 */
export const MODIFY_FAIL_TITLE = '주문 정정 실패';

/**
 * 정정을 보낸 **뒤** 던져진 회에 고객에게 낼 제목·본문.
 *
 * ★왜 갈라야 하나(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵐᶜ`)★ 종전에는 「주문 정정 실패」로 못
 * 박았다. 그런데 서버가 응답하지 않은 회·요청이 서버까지 가지 못한 회는 **정정이 이미
 * 처리됐을 수 있다.** 그때 「실패」라고 말하면 고객은 다시 정정을 넣고, 키움은 그때
 * 원주문번호가 이미 바뀌어 있어 무슨 일이 났는지 더 알기 어렵다
 * (PC `manualOrderFailText` 가 같은 까닭을 적어 둔 그대로다).
 * 판정과 문구는 `lib/orderSendReach` 한 벌이고, 서버가 **답을 준** 회는 종전 그대로다.
 */
export function modifyFailAlert(err: unknown): { title: string; text: string; unknown: boolean } {
  const unknown = orderSentUnknownText(err, 'modify');
  if (unknown !== null) {
    return {
      title: ORDER_SENT_UNKNOWN_TITLE.modify,
      text: `${unknown}\n요청: ${MODIFY_ROUTE.label} ${MODIFY_ROUTE.path}`,
      unknown: true,
    };
  }
  return { title: MODIFY_FAIL_TITLE, text: modifyFailText(err), unknown: false };
}
