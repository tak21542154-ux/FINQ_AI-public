/**
 * pendingCancelAction.ts — 「미체결」 탭의 [취소] 가 ★하지 않는 일을 할 수 있는 것처럼
 * 서 있지 않게★ 한다는 계약(§178).
 *
 * ★왜 있는가(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★그 단추는 ⟪아무 것도 부르지 않았다⟫★ `Portfolio.tsx` 의 미체결 줄은
 *    `<button className="ml-1 text-[#FF231F] text-[9px] hover:underline">취소</button>`
 *    였다 — `onClick` 이 ★0건★ 이고 `type` 도 없었다. 누르면 네트워크 0건·안내 0글자다.
 *  ⑵ ★그런데 ⟪눌릴 수 있는 모양⟫ 이었다★ 상승 빨강(`#FF231F`)에 `hover:underline` 까지
 *    달려 있어, 고객이 ⟪취소 요청이 나갔다⟫ 고 읽을 수밖에 없었다.
 *  ⑶ ★그 줄은 ⟪실제로 살아 있는 주문⟫ 이다★ 그 표는 브릿지 `/chejan` 의
 *    `remain_qty > 0` 만 걸러 그린다(`Portfolio.tsx`) — 즉 ★시장에 남아 체결될 수 있는
 *    주문★ 이다. 취소된 줄 알고 기다리는 동안 그 주문은 그대로 체결될 수 있었다.
 *  ⑷ ★취소 자체는 ⟪길이 있다⟫ — 다만 이 화면이 안 썼다★ 브릿지에 `POST /order/cancel`
 *    이 실재하고(`broker_bridge/bridge_server.py`) 앱에도 `bridgeApi.orderCancel()` 이
 *    이미 있다 — 그런데 ★이 앱 어디에서도 부르는 자리가 0건★ 이다(시험이 센다).
 *
 * ★이 파일은 주문 취소를 ⟪열지 않는다⟫★ 여기에 `fetch`·주문번호·수량이 ★0건★ 이다.
 *  미체결 취소를 실제로 나가게 할 것인가는 ⟪실자금이 걸린 소유자 판단⟫ 이다
 *  (형제 한 벌 `futuresOrderGate.ts` 와 같은 꼴 — ⟪가짜 성공⟫ 만 닫고 길은 사람이 연다).
 *  그래서 `canSend` 를 인자로 받는다 — 보내는 자리가 생기는 날 ★참을 넘기면 그대로
 *  종전 모양으로 돌아온다★(글자·색을 다시 짓지 않는다).
 */

/** 단추에 적히는 글자 — ★종전과 한 글자도 같다★. */
export const PENDING_CANCEL_LABEL = "취소";

/**
 * 못 하는 회에 적는 사유. ⟪어디서 하면 되는지⟫ 까지 적는다 —
 * 단추를 지우면 고객은 ⟪어디서 취소하지⟫ 를 또 모른다.
 * 어휘는 이 화면이 이미 쓰는 것뿐이다(「키움」·「영웅문」 — 새 어휘 0단어).
 */
export const PENDING_CANCEL_UNAVAILABLE_NOTE =
  "이 화면에서는 미체결 주문을 취소하지 못합니다 — 취소는 키움 영웅문에서 해주세요.";

/** 보낼 수 있는 회의 모양 — ★종전 클래스 그대로★(새 색 0개). */
export const PENDING_CANCEL_LIVE_CLASS = "text-[#FF231F] hover:underline";

/** 못 보내는 회의 모양 — 이 화면이 이미 ⟪꺼짐⟫ 에 쓰는 색이다(`#555577`). */
export const PENDING_CANCEL_DEAD_CLASS = "text-[#555577] cursor-not-allowed";

export interface PendingCancelAction {
  /** 단추를 누를 수 있는가. */
  enabled: boolean;
  /** 적히는 글자. */
  label: string;
  /** 왜 못 누르는지. `enabled` 가 참이면 ★빈 글자★ 다(적을 것이 없다). */
  note: string;
  /** 단추 `className` 의 색·손모양 몫. */
  className: string;
}

/**
 * [취소] 단추의 상태를 고른다.
 *
 * @param canSend 이 화면이 ⟪취소 요청을 실제로 보내는 자리⟫ 를 쥐고 있는가.
 *   지금은 ★거짓★ 이다 — 보내는 자리가 0건이기 때문이다(시험이 센다).
 */
export function pendingCancelAction(canSend: boolean): PendingCancelAction {
  if (canSend) {
    return {
      enabled: true,
      label: PENDING_CANCEL_LABEL,
      note: "",
      className: PENDING_CANCEL_LIVE_CLASS,
    };
  }
  return {
    enabled: false,
    label: PENDING_CANCEL_LABEL,
    note: PENDING_CANCEL_UNAVAILABLE_NOTE,
    className: PENDING_CANCEL_DEAD_CLASS,
  };
}
