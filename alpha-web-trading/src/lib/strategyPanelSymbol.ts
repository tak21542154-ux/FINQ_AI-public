/**
 * strategyPanelSymbol.ts — 「전략매매」 패널이 ⟪고객이 고른 적 없는 종목⟫ 으로
 * 전략을 걸 수 없게 한다는 계약(§178).
 *
 * ★왜 있는가(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★그 패널은 로그인하면 늘 서 있다★ `App.tsx:330`
 *    `<StrategyPanel onOpenSettings={…} />` — 화면 가운데왼쪽 기둥 Zone 4 다.
 *  ⑵ ★그런데 `strategyId` 를 ⟪아무도 넘기지 않는다⟫★ 그 자리의 props 는
 *    `onOpenSettings` 하나뿐이라 `strategyId` 가 늘 `undefined` 이고,
 *    전략을 불러오는 `useEffect` 는 `if (strategyId)` 라 ★한 번도 돌지 않는다★.
 *    ⟹ 패널이 그리는 것은 언제나 `defaultStrategy` 다.
 *  ⑶ ★그 `defaultStrategy` 가 ⟪삼성전자⟫ 를 못박고 있었다★
 *    `shcode: "005930"`·`hname: "삼성전자"` — 고객이 한 글자도 고르지 않았는데
 *    패널 머리가 「전략매매 — 삼성전자 005930 ◌ 대기」 라고 적었다. 그 두 칸은
 *    `placeholder` 가 아니라 ★`value` 로 드는 상태★ 라, 고객 눈에는 ⟪내가 걸어 둔
 *    전략⟫ 으로 보였다(형제 조각 `ᵈʳᵛ-ᵐᵉᵐᵒˢᵃᵛᵉ`·`ᵈʳᵛ-ᑫᵏᵉˣᵈᵉᵃᵈ` 와 같은 병이다).
 *  ⑷ ★그리고 그 값이 그대로 나갔다★ `handleStart` 의 본문이
 *    `{ shcode: stg.shcode, hname: stg.hname, … }` 라, 아무것도 안 건드리고
 *    [▶ 전략실행] 을 누르면 ★고객이 고르지 않은 종목★ 으로 전략이 걸렸다.
 *    앞문은 `apiStatus === 'loading' || stg.status === 'running'` 둘뿐이었다 —
 *    ⟪종목이 비었는가⟫ 를 보는 자리가 ★0곳★ 이었다.
 *
 * ★이 파일은 주문 경로를 ⟪열지도 바꾸지도 않는다⟫★ 여기에 `fetch`·수량·가격이
 *  ★0건★ 이고, 보내는 본문의 칸 이름·값을 ★한 글자도 바꾸지 않는다★ — 하는 일은
 *  ⟪비어 있으면 못 나가게 막고 그 사유를 적는 일⟫ 하나다. 막는 일이지 여는 일이
 *  아니다(형제 한 벌 `orderSymbolField.ts`·`futuresOrderGate.ts` 와 같은 꼴).
 *
 * ★종목을 ⟪화면 맨 위 종목 검색과 잇는 것⟫ 은 이 조각이 하지 않았다★
 *  그 패널에 `code` 를 흘려 넣을지는 ⟪고객이 고른 종목으로 전략을 건다⟫ 는 제품
 *  판단이라 레인이 혼자 정하지 않는다 — 지금은 고객이 두 칸에 ★직접 적는다★
 *  (종전에도 그 두 칸은 `onChange` 로 고칠 수 있었다 · 0글자 안 바꿨다).
 */

/** 종목코드는 KRX 여섯 자리다 — 이 패널이 보내는 `shcode` 의 꼴. */
export const STRATEGY_CODE_LEN = 6;

/** 종목명 칸이 비었을 때 ⟪예시로만⟫ 뜨는 글자. ★`value` 가 아니다★ */
export const STRATEGY_NAME_PLACEHOLDER = "종목명";

/** 종목코드 칸이 비었을 때 ⟪예시로만⟫ 뜨는 글자. ★`value` 가 아니다★ */
export const STRATEGY_CODE_PLACEHOLDER = "코드 6자리";

/** 두 칸이 다 빈 회의 사유. */
export const STRATEGY_SYMBOL_BLANK_FAULT =
  "전략을 걸 종목을 먼저 적어주세요 — 패널 머리의 종목명·종목코드 칸입니다.";

/** 종목명만 빈 회의 사유. */
export const STRATEGY_NAME_BLANK_FAULT =
  "종목명을 적어주세요 — 패널 머리의 종목명 칸입니다.";

/** 종목코드가 비었거나 여섯 자리가 아닌 회의 사유. */
export const STRATEGY_CODE_FAULT =
  `종목코드 ${STRATEGY_CODE_LEN}자리를 적어주세요 — 패널 머리의 종목코드 칸입니다.`;

/**
 * [▶ 전략실행] 이 ★나가면 안 되는 사유★. 나가도 되면 `null`.
 *
 * ★꼴만 본다 — ⟪그 종목이 실재하는가⟫ 는 모르고 말하지 않는다(§178)★
 *  상장 여부·거래정지는 이 함수가 알 수 없다. 여기서 막는 것은 ⟪고객이 아무것도
 *  고르지 않았는데 나가는 회⟫ 하나다 — 그 판정은 서버가 종전대로 한다.
 */
export function strategyStartFault(shcode: unknown, hname: unknown): string | null {
  const code = typeof shcode === "string" ? shcode.trim() : "";
  const name = typeof hname === "string" ? hname.trim() : "";
  if (code.length === 0 && name.length === 0) return STRATEGY_SYMBOL_BLANK_FAULT;
  if (!/^\d{6}$/.test(code)) return STRATEGY_CODE_FAULT;
  if (name.length === 0) return STRATEGY_NAME_BLANK_FAULT;
  return null;
}
