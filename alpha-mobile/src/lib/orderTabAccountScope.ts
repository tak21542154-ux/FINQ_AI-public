/**
 * orderTabAccountScope(폰) — 「이 탭에서 **고른 계좌가 실제로 쓰이나**」를 적는다 (순수)
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓠ-1 을 재 보다가). 추측 0건, 소스로 셌다★
 * BACKLOG ⓠ-1 은 「정정 탭에서 계좌를 잘못 바꾸면 미체결 목록이 통째로 달라진다」고
 * 적어 두었다. **그 전제가 틀렸다.** 실제로는 정반대이고, 그쪽이 더 나쁘다:
 *
 * · `GET /api/account/pending`(`alpha-backend/app/api/routes/account.py:594`)는
 *   `Order.user_id == current_user.id` 와 `status == "PENDING"` 으로만 거른다.
 *   **인스턴스로 거를 수단이 아예 없다** — `Order` 모델(`app/models/models.py:112`)에
 *   `instance_id` 컬럼이 **0개**이고, 응답 스키마 `PendingOrder`
 *   (`app/schemas/schemas.py:166`)에도 계좌를 말하는 칸이 **0개**다.
 *   → 이 표는 **계정의 여러 계좌 주문이 함께 실린 한 장**이다.
 * · `POST /api/order/modify`(`routes/order.py:141`)·`POST /api/order/cancel`(`:260`)은
 *   `order_number` + `user_id` 로 주문을 찾는다. **고른 계좌를 한 번도 읽지 않는다.**
 * · 폰도 그렇다 — `app/order.tsx` 의 `loadPending()` 은 `api.getPending()`(인자 없음)이고
 *   그 `useCallback` 의 의존 배열은 비어 있다. **계좌를 바꿔도 다시 조회하지 않는다.**
 *
 * ★그런데 화면은 정정/취소 탭에서도 「…로 주문이 나갑니다」라고 적고 「계좌 변경」을
 * 내밀고 있었다★ (`app/order.tsx` 계좌 줄, 주석에 "정정/취소 탭도 같은 계좌로
 * 나가므로 탭을 가리지 않는다" 라고 적혀 있었는데 **틀린 말이다.**)
 * 그래서 고객은 둘 중 하나를 겪는다 —
 *   ⑴ 계좌를 바꿔도 표가 그대로라 앱이 고장 난 줄 안다.
 *   ⑵ 표에 뜬 주문이 **위에 적힌 그 계좌 것**이라 믿고 [정정]·[취소] 를 누른다.
 *      실제로는 다른 계좌 주문일 수 있다. 실계좌라고 적힌 화면에서 모의 주문을
 *      고치거나, 그 반대가 된다.
 * 재 보지 않은 관계를 화면이 단정한 자리다(§178).
 *
 * ★고치는 방법은 «거르기» 가 아니다★ 서버가 계좌를 말해 주지 않으므로 폰이 표를
 * 계좌로 거르면 **없는 근거를 지어내는 것**이다. 이 파일이 하는 일은 화면이 하던
 * 단정을 거두고 **사실을 그대로 적는 것**뿐이다.
 *
 * ★막지 않는다★ 정정/취소 탭에서도 계좌는 그대로 고를 수 있다 — 그 선택은 매수·매도
 * 탭에 쓰이므로 여기서 미리 바꿔 두는 것이 자연스럽다. 다만 **이 탭에 쓰인다고
 * 말하지 않는다.**
 */

/** 주문 화면의 세 탭. `app/order.tsx` 의 `Side` 그대로다. */
export type OrderTab = 'buy' | 'sell' | 'modify';

/** 미체결 표의 상태. `pendingListState().kind` 그대로다. */
export type PendingKind = 'rows' | 'empty' | 'loading' | 'failed';

export interface OrderTabAccountScopeInput {
  side: OrderTab;
  /** 미체결 표의 지금 갈래. 정정/취소 탭이 아니면 안 본다. */
  pendingKind?: PendingKind;
  /** `kind==='empty'` 일 때 **실제로 조회해서** 0건이었나(`pendingListState` 의 `queried`). */
  pendingQueried?: boolean;
}

export interface OrderTabAccountScope {
  /** 계좌 줄의 꼬리말. 계좌 이름 뒤에 그대로 붙인다. */
  accountSuffix: string;
  /** 계좌 줄 아래 한 줄. 적을 것이 없으면 `null`. */
  accountNote: string | null;
  /** 미체결 표 위에 적을 범위 고지. 적을 것이 없으면 `null`. */
  pendingScopeNote: string | null;
}

/** 매수·매도 탭 — 이 계좌로 실제로 주문이 나간다(예전 문구 그대로). */
export const ORDER_TAB_SUFFIX_TRADE = ' 로 주문이 나갑니다';

/**
 * 정정/취소 탭 — 이 계좌는 **여기서 안 쓰인다.** 「나갑니다」라고 하면 거짓이 된다.
 * 그렇다고 줄을 지우지도 않는다(고객이 지금 고른 계좌가 무엇인지는 알아야 하고,
 * 여기서 바꿔 두는 것도 그대로 된다).
 */
export const ORDER_TAB_SUFFIX_MODIFY = ' 는 매수·매도 탭에 쓰입니다';

/** 정정/취소 탭의 계좌 줄 아래 한 줄 — 무엇이 이 버튼을 가르는지. */
export const ORDER_TAB_NOTE_MODIFY =
  '[정정]·[취소]는 주문번호로 처리되며 계좌를 가리지 않습니다.';

/**
 * 미체결 표 위 범위 고지.
 *
 * ★「전부」라고 하지 않는다★ 이 장부에 안 적히는 주문이 있다는 사실은 표 꼬리의
 * `PENDING_SCOPE_NOTE` 가 이미 말한다. 여기서 「이 계정의 미체결 주문 전부」라고
 * 적으면 그 고지와 정면으로 어긋난다 — 이 줄이 말하는 것은 **계좌로 걸러지지
 * 않는다**는 사실 하나뿐이다.
 */
export const PENDING_ACCOUNT_SCOPE_NOTE =
  '이 표는 계좌를 가리지 않습니다 — 위에서 고른 계좌만 걸러 보여 주지 않고, ' +
  '이 계정의 여러 계좌 주문이 함께 실립니다.';

function pendingNote(input: OrderTabAccountScopeInput): string | null {
  // 정정/취소 탭이 아니면 표 자체가 없다.
  if (input.side !== 'modify') return null;
  const kind = input.pendingKind;
  // 줄이 실제로 서 있을 때. 고객이 그 줄들을 「이 계좌 것」으로 읽는 순간이다.
  if (kind === 'rows') return PENDING_ACCOUNT_SCOPE_NOTE;
  // 재 봤는데 0건일 때도 말해야 한다 — 안 그러면 「계좌를 잘못 골라서 비었나 보다」로
  // 읽는다. 조회 전·조회 중·실패는 표에 사유가 대신 서 있으므로 여기서 겹쳐 말하지
  // 않는다(그때 이 줄은 고객이 지금 겪는 일과 무관하다).
  if (kind === 'empty' && input.pendingQueried === true) return PENDING_ACCOUNT_SCOPE_NOTE;
  return null;
}

export function orderTabAccountScope(
  input: OrderTabAccountScopeInput,
): OrderTabAccountScope {
  const isModify = input.side === 'modify';
  return {
    accountSuffix: isModify ? ORDER_TAB_SUFFIX_MODIFY : ORDER_TAB_SUFFIX_TRADE,
    accountNote: isModify ? ORDER_TAB_NOTE_MODIFY : null,
    pendingScopeNote: pendingNote(input),
  };
}
