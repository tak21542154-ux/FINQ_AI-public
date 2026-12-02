/**
 * subStrategyStock.ts — 「보조전략」 의 ⟪종목⟫ 두 칸을 ★저장하고 보여주는⟫ 한 벌.
 *
 * ★종전 결함(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★고친 종목이 저장되지 않았다★ 수정 경로가 `name`·`config`·`invest_amount`
 *    세 칸만 보냈고(`SubStrategy.tsx` `handleSave` 의 PUT), 서버도 받는 칸이
 *    그 셋뿐이었다(`strategy_main_sub.py` `SubStrategyUpdate`) ⇒ 고객이 편집
 *    화면에서 종목코드·종목명을 바꿔 [저장] 을 눌러도 ★종목은 그대로★ 였고
 *    화면은 「✅ 저장 완료」 를 띄웠다. ⟪말없이 버린 것⟫ 이다.
 *  ⑵ ★이미 비워 저장된 전략의 이름을 되찾아 적을 길이 0개였다★ 직전 조각
 *    (`7b51919a4`)이 ⟪새로 만들 때⟫ 코드→이름 되찾기를 세웠지만, 어제까지
 *    비워 저장한 전략은 좌측 카드의 종목명 줄이 ★빈 줄★ 이고 고쳐 저장해도
 *    ⑴ 때문에 되돌아왔다.
 *
 * ★이 한 벌이 지키는 것★
 *  · 저장 본문과 카드 글자를 ★한자리에서★ 낸다(갈라지면 화면이 거짓을 말한다).
 *  · ★이름을 지어내지 않는다★ 종목명이 없으면 ⟪코드⟫ 를 적고, 둘 다 없으면
 *    ★0글자★ 다 — 「미지정」 같은 말을 만들어 넣지 않는다(§178).
 *  · 앞뒤 공백은 보내지 않는다(서버도 같게 자른다).
 */

const trim = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export interface SubStrategyStockFields {
  shcode?: string | null;
  hname?: string | null;
}

/**
 * 좌측 목록 카드에 적을 ⟪종목⟫ 한 줄.
 *
 * 종목명이 있으면 그것, 없으면 ★종목코드★ — 어느 종목의 전략인지 알 수 있게 한다.
 * 둘 다 없으면 `""`(0픽셀) 로, 없는 종목을 지어내지 않는다.
 */
export function subStrategyCardSymbol(item: SubStrategyStockFields | null | undefined): string {
  if (!item) return "";
  return trim(item.hname) || trim(item.shcode);
}

export interface SubStrategyUpdateInput extends SubStrategyStockFields {
  name?: string | null;
  config?: unknown;
  invest_amount?: number;
}

/**
 * 수정(PUT) 본문 — ⟪종목⟫ 두 칸을 ★반드시 싣는다★.
 *
 * 서버는 보낸 칸만 쓴다(안 보낸 칸은 그대로). 종목코드를 ⟪비우는⟫ 요청은
 * 서버가 사유와 함께 거절하므로(종목 없는 전략은 돌 수 없다) 화면은 그 사유를
 * 그대로 보여 준다 — 되는 척하지 않는다.
 */
export function subStrategyUpdateBody(input: SubStrategyUpdateInput): {
  name: string;
  shcode: string;
  hname: string;
  config: unknown;
  invest_amount: number | undefined;
} {
  return {
    name: trim(input.name),
    shcode: trim(input.shcode),
    hname: trim(input.hname),
    config: input.config,
    invest_amount: input.invest_amount,
  };
}
