/**
 * orderSymbolField.ts — 「일반주문」 의 ⟪종목코드⟫ 칸이 ★주문이 실제로 나갈 종목과
 * 다른 값을 쥐고 있을 수 없게★ 한다는 계약(§178).
 *
 * ★왜 있는가(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★그 칸은 ⟪아무 데도 닿지 않았다⟫★ `OrderPanel.tsx` 의 종목코드 칸 원문은
 *    `<input type="text" defaultValue="005930" … />` 였다 — `value`·`onChange`·
 *    `onBlur`·`onKeyDown`·`form` 이 ★전부 0건★ 이다. 고객이 거기 적은 여섯 자리는
 *    ★어느 상태에도 담기지 않았다★.
 *  ⑵ ★그런데 주문은 ⟪다른 종목⟫ 으로 나갔다★ 같은 화면의 [매수]·[매도] 는
 *    `body: JSON.stringify({code, qty, price})` 로 ★부모가 넘긴 `code`★ 를 보낸다
 *    (`App.tsx:290` `<OrderPanel code={currentCode} …>`). 그 `code` 를 바꾸는 길은
 *    화면 맨 위 「종목 검색」(`TopToolbar` → `onStockChange` → `setCurrentCode`)과
 *    종목 클릭뿐이다 — ⟪종목코드 칸⟫ 은 그 길에 ★0건★ 이다.
 *  ⑶ ⟹ ★고객이 그 칸에 `000660` 을 적고 [매수] 를 눌러도 주문은 `005930` 으로
 *    나갔다★ — 그리고 화면은 그 어긋남을 ★한 글자도 적지 않았다★. 이 거짓은
 *    ⟪돈이 걸린다⟫(형제 조각 `ᵈʳᵛ-ᵖᵉⁿᵈᶜⁿᶜˡ` 의 죽은 [취소] 와 같은 병이다).
 *  ⑷ ★처음 뜨는 값도 ⟪남의 것⟫ 일 수 있었다★ `defaultValue="005930"` 는 손박음이라,
 *    고객이 다른 종목을 골라 둔 회에도 그 칸은 ★삼성전자 코드★ 를 적고 있었다
 *    (`defaultValue` 는 다시 그려도 바뀌지 않는다).
 *
 * ★이 파일은 주문 경로를 ⟪열지도 바꾸지도 않는다⟫★ 여기에 `fetch`·수량·가격이
 *  ★0건★ 이고, 보내는 `code` 를 ★한 글자도 바꾸지 않는다★ — 하는 일은 ⟪그 칸이
 *  나갈 종목을 그대로 비추게⟫ 하고 ⟪어디서 바꾸는지⟫ 를 적는 것뿐이다.
 *  이 칸에서 ★종목을 바꿀 수 있게 할 것인가★ 는 ⟪실자금이 걸린 소유자 판단⟫ 이라
 *  레인이 혼자 정하지 않는다(형제 한 벌 `pendingCancelAction.ts`·`futuresOrderGate.ts`
 *  와 같은 꼴). 그래서 `canEdit` 을 인자로 받는다 — 그 자리가 생기는 날 ★참을
 *  넘기면★ 종전처럼 고칠 수 있는 칸으로 돌아온다.
 */

/** 칸 위에 적히는 이름 — ★종전과 한 글자도 같다★. */
export const ORDER_SYMBOL_LABEL = "종목코드";

/**
 * 못 고치는 회에 적는 사유. ⟪어디서 바꾸면 되는지⟫ 까지 적는다 —
 * 칸을 지우면 고객은 ⟪지금 어느 종목으로 주문이 나가는지⟫ 를 또 모른다.
 * 어휘는 이 화면이 이미 쓰는 것뿐이다(「종목 검색」 — 새 어휘 0단어).
 */
export const ORDER_SYMBOL_READONLY_NOTE =
  "이 칸은 지금 주문이 나갈 종목코드를 그대로 보여 줍니다 — 여기서는 바꾸지 못합니다. " +
  "종목을 바꾸려면 화면 맨 위 「종목 검색」 에서 고르세요.";

/** 종목이 아직 정해지지 않은 회의 사유 — ⟪수를 지어내지 않는다⟫. */
export const ORDER_SYMBOL_UNSET_NOTE =
  "주문이 나갈 종목이 아직 정해지지 않았습니다 — 화면 맨 위 「종목 검색」 에서 고르세요.";

/** 고칠 수 있는 회의 모양 — ★종전 클래스 그대로★(새 색 0개). */
export const ORDER_SYMBOL_EDITABLE_CLASS = "";

/** 못 고치는 회의 손모양 — 이 화면이 이미 ⟪못 누름⟫ 에 쓰는 것이다. */
export const ORDER_SYMBOL_READONLY_CLASS = "cursor-not-allowed";

export interface OrderSymbolFieldView {
  /** 칸에 뜨는 글자 — ★주문이 나갈 그 코드★ 다(손박음 0건). */
  value: string;
  /** 고객이 고칠 수 있는가. */
  editable: boolean;
  /** `readOnly` 로 넘길 값 — `editable` 의 반대다. */
  readOnly: boolean;
  /** 왜 못 고치는지(또는 왜 비었는지). 고칠 수 있는 회에는 ★빈 글자★ 다. */
  note: string;
  /** 칸 `className` 의 손모양 몫. */
  className: string;
  /** 종목이 정해져 있는가 — 비면 `false` 다. */
  known: boolean;
}

/**
 * ⟪종목코드⟫ 칸의 상태를 고른다.
 *
 * @param code 주문이 실제로 나갈 종목코드(부모가 넘긴 것 · [매수]·[매도] 가 보내는 값).
 * @param canEdit 이 칸이 ⟪고른 종목을 바꾸는 자리⟫ 에 닿아 있는가.
 *   지금은 ★거짓★ 이다 — 닿는 자리가 0건이기 때문이다(시험이 센다).
 */
export function orderSymbolFieldView(code: unknown, canEdit: boolean): OrderSymbolFieldView {
  const value = typeof code === "string" ? code.trim() : "";
  const known = value.length > 0;
  if (canEdit) {
    return {
      value,
      editable: true,
      readOnly: false,
      note: "",
      className: ORDER_SYMBOL_EDITABLE_CLASS,
      known,
    };
  }
  return {
    value,
    editable: false,
    readOnly: true,
    note: known ? ORDER_SYMBOL_READONLY_NOTE : ORDER_SYMBOL_UNSET_NOTE,
    className: ORDER_SYMBOL_READONLY_CLASS,
    known,
  };
}
