/**
 * orderInputReset.ts — 「일반주문」 패널의 ★[매수]·[매도] 바로 옆에 선 세 번째 단추★ 가
 * ⟪주문 취소⟫ 로 읽히면서 ★아무 것도 하지 않던★ 것을 닫는다는 계약(§178).
 *
 * ★왜 있는가(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★그 단추는 ⟪아무 것도 부르지 않았다⟫★ `OrderPanel.tsx` 의 원문은
 *    `<button className="py-2 rounded text-xs font-bold bg-[#2a2a4a] text-[#9999bb]
 *    hover:bg-[#3a3a6a] transition-all col-span-1">취소</button>` 였다 —
 *    `onClick`·`type`·`disabled`·`title` 이 ★전부 0건★ 이다. 누르면 상태 0칸·
 *    네트워크 0건·안내 0글자다.
 *  ⑵ ★그 옆의 둘은 ⟪실제로 돈이 나가는⟫ 단추다★ 같은 `grid grid-cols-3` 안에서
 *    [매수] 는 `POST /order/buy` · [매도] 는 `POST /order/sell` 을 브릿지로 보낸다.
 *    ⟹ 주문을 낸 직후 ★바로 옆★ 에 「취소」 가 서 있고, 누르면 ⟪취소됐다⟫ 고
 *    읽을 수밖에 없는데 ★요청은 0건★ 이었다. 그래서 이 거짓은 ★돈이 걸린다★.
 *  ⑶ ★이 패널에서 ⟪주문 취소⟫ 는 애초에 불가능하다★ 패널이 쥔 상태는
 *    `activeTab`·`orderType`·`qty`·`price`·`stockName`·`deposit`·`orderable`
 *    일곱뿐이고 ★주문번호(`order_no`)가 0칸★ 이다. 브릿지의 취소
 *    (`POST /order/cancel`)는 `orig_order_no` 를 받는다(`bridgeApi.ts`) —
 *    즉 이 자리에서는 ★넘길 값이 없다★.
 *  ⑷ ★그래서 ⟪할 수 있는 정직한 일⟫ 은 하나다★ 이 패널이 제 손으로 되돌릴 수 있는
 *    것은 제가 쥔 입력(`qty`·`price`) 두 칸이다.
 *
 * ★이 한 벌이 ⟪하지 않는 일⟫★ 여기에 `fetch`·주문번호·주문 전송이 ★0건★ 이다.
 *  ⟪낸 주문을 취소하는 길⟫ 을 이 조각이 열지 않는다 — 그것은 실자금 경로이고
 *  ⟪열 것인가⟫ 는 소유자 판단이다(형제 한 벌 `pendingCancelAction.ts` 와 같은 꼴).
 *  대신 ★단추가 제 뜻을 제 글자로 말하게★ 하고, ⟪주문 취소는 어디서 하는지⟫ 를
 *  같은 자리에서 적는다.
 *
 * ★어휘를 새로 짓지 않았다★ 「입력」·「지우기」 는 이 제품이 이미 쓰는 말이고
 *  (`AccessibilitySettings.tsx` [지우기] · `MyLogsPanel.tsx` 「검색어 지우기」),
 *  「키움 영웅문」 은 형제 한 벌이 이미 적는 그 자리다.
 */

/** 단추에 적히는 글자 — ⟪주문 취소⟫ 로 읽힐 수 없는 말이어야 한다. */
export const ORDER_RESET_LABEL = "입력 지우기";

/**
 * 누를 수 있는 회에 쥐는 말. ⟪이것이 주문 취소가 아니라는 것⟫ 과
 * ⟪주문 취소는 어디서 하는지⟫ 를 ★같은 자리에서★ 적는다.
 */
export const ORDER_RESET_NOTE =
  "입력한 수량·가격을 지웁니다 — 낸 주문을 취소하지 않습니다. 주문 취소는 키움 영웅문에서 해주세요.";

/** 지울 것이 0칸인 회에 쥐는 말 — 없는 일을 할 수 있다고 말하지 않는다. */
export const ORDER_RESET_EMPTY_NOTE = "지울 입력이 없습니다.";

/** 누를 수 있는 회의 모양 — ★종전 클래스 그대로★(새 색 0개). */
export const ORDER_RESET_LIVE_CLASS =
  "bg-[#2a2a4a] text-[#9999bb] hover:bg-[#3a3a6a]";

/** 못 누르는 회의 모양 — 이 앱이 이미 ⟪꺼짐⟫ 에 쓰는 색이다(`#555577`). */
export const ORDER_RESET_DEAD_CLASS =
  "bg-[#2a2a4a] text-[#555577] cursor-not-allowed";

/** 지운 뒤의 값 — 두 칸 모두 ★빈 글자★ 다. */
export const ORDER_RESET_CLEARED = "";

/**
 * 그 칸에 ⟪지울 것이 있는가⟫.
 *
 * 쉼표·공백을 걷고 남은 것이 빈 글자이거나 ★0뿐★ 이면 지울 것이 없다 —
 * 주문 앞문도 그 값을 `parseInt(... || "0")` 으로 ⟪0⟫ 으로 읽으므로
 * (`OrderPanel.tsx` [매수]·[매도]) ★고객이 보는 뜻과 같다★.
 * `orderType` 이 「시장가」 라 가격 칸이 회색이어도 ★그 칸의 글자는 남아 있고★
 * 「지정가」 로 돌아가면 그대로 되살아나므로 ⟪지울 것⟫ 으로 센다.
 */
export function orderInputHasValue(v: string | null | undefined): boolean {
  if (v == null) return false;
  const bare = v.replace(/[,\s]/g, "");
  if (bare === "") return false;
  return !/^0+$/.test(bare);
}

export interface OrderResetAction {
  /** 단추를 누를 수 있는가. */
  enabled: boolean;
  /** 적히는 글자 — 어느 회에도 같다. */
  label: string;
  /** `title`·`aria-label` 에 쥐는 말. 꺼진 회에도 ★왜 못 누르는지★ 를 적는다. */
  note: string;
  /** 단추 `className` 의 색·손모양 몫. */
  className: string;
}

/**
 * [입력 지우기] 단추의 상태를 고른다.
 *
 * ★판정과 글자를 같은 함수에서 낸다★ 갈라지면 화면이 또 거짓을 말한다.
 */
export function orderResetAction(qty: string, price: string): OrderResetAction {
  const hasSomething = orderInputHasValue(qty) || orderInputHasValue(price);
  if (!hasSomething) {
    return {
      enabled: false,
      label: ORDER_RESET_LABEL,
      note: ORDER_RESET_EMPTY_NOTE,
      className: ORDER_RESET_DEAD_CLASS,
    };
  }
  return {
    enabled: true,
    label: ORDER_RESET_LABEL,
    note: ORDER_RESET_NOTE,
    className: ORDER_RESET_LIVE_CLASS,
  };
}
