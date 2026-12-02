// 폰 「주문 > 매수/매도」 탭의 **수량 단위 버튼 [주]·[가]** — 순수 판정
// (2026-09-05, 조각 ㋿¹⁹⁵′ᶜ³ — BACKLOG 가 「★먼저 정하라★」 로 못박은 갈림길)
//
// ★고치기 전 소스(추측 0건)★
//   app/order.tsx  <BeigeBtn label="주" />   ← onPress 0개
//                  <BeigeBtn label="가" />   ← onPress 0개
// `BeigeBtn` 의 `active` 기본값이 `true`(`src/ui/FormRow.tsx`)라 **둘 다 살아 있는
// 베이지색으로 보인다.** 눌러도 아무 일도 일어나지 않고, 어느 쪽이 켜져 있는지도 알 수
// 없다. HTS 에서 이 자리는 수량 단위(주 ↔ 금액) 전환이다.
//
// ★갈림길을 이 파일이 정한다 — 「금액 주문은 이 앱에 없다」★ 지어낸 판단이 아니라
// 전송 경로를 끝까지 따라가 셌다(2026-09-05 실측):
//   · 폰 전송: `app/order.tsx` → `api.placeInstanceOrder(id, { side, symbol,
//     quantity, price, order_type })` — **금액 칸이 없다.**
//   · 백엔드: `alpha-backend/app/api/routes/instances.py:440` `POST
//     /api/instances/{id}/order` 의 body 는 `{ side, symbol, quantity, price?,
//     order_type? }` 이고 `qty = float(body.get("quantity") or 0)` 로만 읽는다.
//     **금액을 받는 필드가 라우트 전체에 0개다.**
// 즉 이 폼이 낼 수 있는 단위는 **주 하나뿐**이다. 그러면 [가] 는 켤 수 없는 갈래다.
//
// ★그래서 무엇을 하는가 — 지우지 않고 **말하게** 한다★ 이 코드베이스가 [정정] 에 이미
// 쓴 방식이다(`modifyPendingOrder` 이전 회차: 죽은 채로 두지 않고 왜 못 하는지 말한다).
//   1) [주] 는 **지금 켜져 있는 단위**라 살아 있는 색이다. 눌러도 바뀔 것이 없으므로
//      할 말이 없다(`pickOrderKind` 가 `changed:false` 에 아무 말도 안 만드는 것과 같다).
//   2) [가] 는 **꺼진 색**으로 내린다 — 켤 수 없는 갈래가 켜진 것처럼 보이면 안 된다.
//      누르면 왜 못 쓰는지와 **대신 무엇을 하면 되는지**를 말한다.
//   3) ★새 어휘를 짓지 않는다★ '주'·'금액' 은 이 폼이 이미 화면에 쓰는 말이고
//      (`styles.numUnit` 의 「주」), 라우트 한 줄은 `pendingOrdersView` 와 같은 형식이다.
//
// ★이 파일은 주문 전송에 한 글자도 끼어들지 않는다★ 여기서 나오는 것은 버튼 색과
// 안내 문구뿐이다. `quantity` 를 계산하거나 바꾸지 않는다.

/** 수량 칸이 뜻할 수 있는 단위. 화면 글자는 짧다([주]·[가]) — 뜻은 이 이름이 갖는다. */
export type QtyUnit = '주' | '금액';

/** 버튼에 찍히는 글자. 화면이 쓰던 그대로다. */
export const QTY_UNIT_BUTTON: Record<QtyUnit, string> = {
  주: '주',
  금액: '가',
};

/** 이 폼이 **실제로 전송하는** 단위. 백엔드가 `quantity` 만 받는다
 *  (`alpha-backend/app/api/routes/instances.py:440`). */
export const QTY_UNIT_SENT: QtyUnit = '주';

/** [가] 를 눌렀을 때 하는 말. 왜 못 쓰는지 + 대신 무엇을 하면 되는지. */
export const QTY_UNIT_AMOUNT_NOTE =
  '금액(원) 단위 주문은 폰에서 아직 제공하지 않습니다. ' +
  '수량 칸에 몇 주를 낼지 주 단위로 입력해 주세요.';

/** 지금 켜져 있는 단위인가 — 버튼 색이 이것을 따른다. */
export function qtyUnitActive(unit: QtyUnit): boolean {
  return unit === QTY_UNIT_SENT;
}

/** 이 폼으로 낼 수 있는 단위인가. */
export function qtyUnitAvailable(unit: QtyUnit): boolean {
  return unit === QTY_UNIT_SENT;
}

export type QtyUnitPressResult = {
  /** 눌린 뒤의 단위. 켤 수 없는 갈래를 눌러도 **바뀌지 않는다.** */
  unit: QtyUnit;
  /** 실제로 바뀌는가. 지금은 늘 `false` — 갈래가 하나뿐이다. */
  changed: boolean;
  /** 남길 말. 없으면 `null` — 할 말이 없으면 아무 말도 만들지 않는다. */
  note: string | null;
};

/**
 * 단위 버튼을 눌렀을 때 무엇이 바뀌고 무엇을 말해야 하는가.
 *
 * ★§178 — 켤 수 없는 것을 켜지 않는다★ [가] 는 눌러도 단위가 바뀌지 않는다.
 * 바뀐 척하면 고객은 수량 칸에 **금액**을 치게 되고, 그 숫자가 그대로 `quantity` 로
 * 나간다(백엔드는 `quantity > 0` 만 본다). 100만원어치를 사려다 100만주를 내는 자리다.
 */
export function pressQtyUnit(unit: QtyUnit): QtyUnitPressResult {
  if (qtyUnitAvailable(unit)) {
    // 이미 켜져 있는 단위다 — 바뀔 것도, 할 말도 없다.
    return { unit: QTY_UNIT_SENT, changed: false, note: null };
  }
  return { unit: QTY_UNIT_SENT, changed: false, note: QTY_UNIT_AMOUNT_NOTE };
}

/** 가격 칸의 단위. 이 폼은 **국내주식 전용**이라(`phoneOrderTarget` 이 코인·해외주식을
 *  막는다) 통화는 원 하나뿐이다. 고를 것이 없으므로 버튼이 아니라 **글자**다. */
export const PRICE_UNIT_TEXT = '원';
