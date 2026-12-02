// 폰 「주문 > 정정/취소」 탭의 [취소] 판정 (2026-09-05, 조각 ㋿¹⁹⁵′ᵇ)
//
// ★왜 이 파일이 생겼나★ [취소] 버튼에 `onPress` 가 **없었다**(`app/order.tsx`).
// 고객은 폰에서 낸 주문을 폰에서 취소할 수 없는데, 버튼은 눌리는 모양으로 앉아 있어
// 누르면 아무 일도 안 나는 것처럼 보인다. 바로 앞 회차(`5f1d4e4d3`)가 미체결 표를
// 진짜로 조회하게 만들어 **주문번호를 이미 손에 쥐고 있으므로**(`PendingRow.orderNumber`)
// 남은 것은 '무엇을 취소할지' 를 정하는 규칙 한 벌이다.
//
// ★배선만으로는 안 됐다 — 필드 이름이 틀려 있었다★
//   `src/api/client.ts` `cancelOrder({ order_no })` ↔ 백엔드
//   `app/schemas/schemas.py:398` `class OrderCancel: order_number: str`.
//   그 함수는 폰 어디에서도 불린 적이 없어 여태 아무도 안 밟았다(정의 1곳뿐).
//
// ★취소가 도는 장부와 표가 읽는 장부가 같다★
//   표: `GET /api/account/pending` → `Order.status == "PENDING"`
//   취소: `POST /api/order/cancel` → 같은 `Order` 를 `order_number` 로 찾아 `CANCELLED`
//   즉 **표에 보이는 그 줄이 취소된다.** 다른 장부를 건드리지 않는다.
//
// ★§178 — 재 보지 않은 것으로 막지 않는다★ 목록 조회에 **성공했을 때만** '그 번호는
// 없다' 고 말할 수 있다. 조회 전·조회 중·조회 실패에서는 막지 않고 서버가 판정하게
// 둔다(서버는 남의 주문·이미 체결된 주문을 404 로 되돌린다).

import type { PendingListState, PendingRow, PendingScopePanel } from './pendingOrdersView';
import { pendingQueriedEmpty, pendingRowFor, withPendingActionScope } from './pendingOrdersView';
import { apiErrorText } from './apiErrorText';
import { ORDER_SENT_UNKNOWN_TITLE, orderSentUnknownText } from './orderSendReach';

/** 취소가 두드리는 라우트. 문의가 오면 이 한 줄로 어디가 막혔는지 갈린다. */
export const CANCEL_ROUTE = { label: '주문 취소', path: '/api/order/cancel' } as const;

/** 주문번호 칸이 비었을 때. 어떻게 채우는지까지 적는다 — 막고 끝내면 고객이 갇힌다. */
export const CANCEL_NEED_ORDER_NO =
  '취소할 주문번호를 입력하거나, 아래 미체결 표에서 줄을 누르세요.';

/** 조회해서 0건이었을 때. 이 말은 **조회에 성공했을 때만** 쓴다. */
export const CANCEL_NOTHING_PENDING = '조회된 미체결 주문이 없습니다. 취소할 주문이 없습니다.';

/** 조회한 목록에 그 번호가 없을 때. '없는 주문' 이라 단정하지 않고 목록 기준으로 말한다. */
export const CANCEL_NOT_IN_LIST =
  '방금 조회한 미체결 목록에 없는 주문번호입니다. [다시 조회] 로 목록을 새로 받아 확인하세요.';

/** 서버가 성공했다면서 아무 말도 안 했을 때만 쓰는 말. */
export const CANCEL_DONE_FALLBACK = '취소 요청이 처리되었습니다.';

/** 실패 사유를 한 마디도 못 얻었을 때만 쓰는 말. */
export const CANCEL_FAIL_FALLBACK = '주문을 취소하지 못했습니다.';

export type CancelDecision =
  /** 두드려도 된다. `orderNumber` 를 그대로 보낸다. */
  | { kind: 'ready'; orderNumber: string; confirm: string }
  /** 두드리지 않는다. `note` 를 버튼 위에 적는다. */
  | { kind: 'blocked'; note: string };

export interface CancelDecisionInput {
  /** 주문번호 칸의 값(고객이 직접 쳤거나, 표 줄을 눌러 채워졌다). */
  orderNo: string;
  /** 미체결 표가 지금 무엇을 말하고 있는가. `pendingListState()` 가 준 그것. */
  list: PendingListState;
  /**
   * 아래 「…미체결 주문」 칸의 상태(`pendingScopePanelFor` 가 준 그것 · 조각 ᶜᵖⁿ-b⁶ᵃ³ˣ¹).
   *
   * ★막는 갈래는 이 값으로 0줄도 바뀌지 않는다★ 바뀌는 것은 **막는 말의 뒤 한 줄**
   * 뿐이고, 그것도 «이 장부에 그 줄이 없다» 고 말하는 둘(`CANCEL_NOTHING_PENDING`·
   * `CANCEL_NOT_IN_LIST`)에만 붙는다. 가리킬 수 없으면 넣지 않는다 — 그때는 종전
   * 문장 그대로다.
   */
  panel?: PendingScopePanel | null;
}

/**
 * 조회에 **성공한** 목록에서만 줄을 찾는다. 그 밖의 갈래는 `undefined`(=모른다).
 * 규칙은 `pendingOrdersView.pendingRowFor` 한 벌뿐이다 — [정정] 도 같은 것을 쓴다
 * (같은 주문번호를 두 버튼이 다르게 판정하면 안 된다).
 */
const rowFor = pendingRowFor;

/**
 * 확인창에 적을 한 줄. ★값을 다시 포맷하지 않는다★ 표가 이미 만들어 둔 문자열
 * (`side`·`name`·`quantity`)을 그대로 옮긴다 — 같은 주문이 표와 확인창에서 다른
 * 숫자로 보이면 안 된다. 줄을 못 찾았으면 **주문번호만** 말한다(지어내지 않는다).
 */
export function cancelConfirmText(orderNumber: string, row: PendingRow | null): string {
  if (!row) return `주문번호 ${orderNumber} 주문을 취소합니다.`;
  return `${row.side} ${row.name} · 주문량 ${row.quantity} (주문번호 ${orderNumber})\n이 주문을 취소합니다.`;
}

/** [취소] 를 눌러도 되는가. 안 되면 왜 안 되는지. */
export function cancelDecision(input: CancelDecisionInput): CancelDecision {
  const orderNumber = input.orderNo.trim();
  // 「이 장부에 그 줄이 없다」 고 말할 때만 아래 칸을 가리킨다(한 벌은 `pendingOrdersView`).
  const scoped = (note: string) => withPendingActionScope(note, input.panel);
  if (!orderNumber) {
    // 조회해서 0건인 것을 이미 아는데 번호까지 비었으면, 채우라고만 하면 헛수고다.
    if (pendingQueriedEmpty(input.list)) {
      return { kind: 'blocked', note: scoped(CANCEL_NOTHING_PENDING) };
    }
    return { kind: 'blocked', note: CANCEL_NEED_ORDER_NO };
  }

  const row = rowFor(input.list, orderNumber);
  if (row === null) {
    // 조회에 성공했는데 그 번호가 목록에 없다 — 엉뚱한 주문을 취소하지 않는다.
    if (input.list.kind === 'empty') return { kind: 'blocked', note: scoped(CANCEL_NOTHING_PENDING) };
    return { kind: 'blocked', note: scoped(CANCEL_NOT_IN_LIST) };
  }

  // row === undefined 는 '아직 못 쟀다' 다(조회 전·조회 중·조회 실패).
  // 막지 않는다 — 재 보지 않은 것을 근거로 없다고 말하지 않는다(§178).
  return { kind: 'ready', orderNumber, confirm: cancelConfirmText(orderNumber, row ?? null) };
}

/**
 * 성공 응답 → 고객에게 할 말. 백엔드는 `{ message, order_number }` 를 준다
 * (`app/api/routes/order.py:183`). ★서버가 한 말을 그대로 싣는다★
 */
export function cancelDoneText(res: unknown): string {
  const body = (res ?? null) as { message?: unknown } | null;
  const msg = body && typeof body === 'object' ? body.message : null;
  if (typeof msg === 'string' && msg.trim()) return msg.trim();
  return CANCEL_DONE_FALLBACK;
}

/**
 * 실패 → 고객에게 할 말. ★새 규칙을 짓지 않는다★ 사유를 꺼내는 일은 폰의
 * `apiErrorText` 한 벌 그대로고(주문·봇 화면이 쓰는 그것), 여기서 더하는 것은
 * 어느 라우트가 막혔는지 한 줄뿐이다.
 */
export function cancelFailText(err: unknown): string {
  return `${apiErrorText(err, CANCEL_FAIL_FALLBACK)}\n요청: ${CANCEL_ROUTE.label} ${CANCEL_ROUTE.path}`;
}

/**
 * 실패 알림의 **제목**. 여태 화면이 직접 적던 글자를 그대로 옮겨 온 것이다
 * (`app/order.tsx` — `Alert.alert('주문 취소 실패', …)`). 아래 `cancelFailAlert` 가
 * 「실패」와 「모름」을 갈라야 해서, 제목도 판정과 같은 자리에 둔다.
 */
export const CANCEL_FAIL_TITLE = '주문 취소 실패';

/**
 * 취소를 보낸 **뒤** 던져진 회에 고객에게 낼 제목·본문.
 *
 * ★왜 갈라야 하나(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵐᶜ`)★ 종전에는 갈래를 하나도 안 가르고
 * 「주문 취소 실패」로 못 박았다. 그런데 서버가 응답하지 않은 회·요청이 서버까지 가지
 * 못한 회는 **취소가 이미 처리됐을 수 있다.** 그때 「실패」라고 말하면 고객은 주문이
 * 살아 있다고 읽고 반대매매를 낸다 — 돈이 걸린 자리의 정반대 안내다(§178).
 * 판정과 문구는 `lib/orderSendReach` 한 벌이고(PC `manualOrderFailText` 와 같은 낱말),
 * 서버가 **답을 준** 회는 여기서 한 글자도 달라지지 않는다.
 */
export function cancelFailAlert(err: unknown): { title: string; text: string; unknown: boolean } {
  const unknown = orderSentUnknownText(err, 'cancel');
  if (unknown !== null) {
    return {
      title: ORDER_SENT_UNKNOWN_TITLE.cancel,
      text: `${unknown}\n요청: ${CANCEL_ROUTE.label} ${CANCEL_ROUTE.path}`,
      unknown: true,
    };
  }
  return { title: CANCEL_FAIL_TITLE, text: cancelFailText(err), unknown: false };
}
