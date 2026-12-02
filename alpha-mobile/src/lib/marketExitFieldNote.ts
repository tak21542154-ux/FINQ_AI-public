/**
 * 폰 「새 전략 등록」(예약 매매) 폼의 «매도는 시장가» 스위치를 **끈 순간** 그 줄
 * 바로 아래에 서는 한 줄 — 폰 (2026-10-16 · 조각 `ᵈʳᵛ-ᵐᵏᵉˣᵗᶠˡᵈᵖʰⁿ`)
 *
 * ★없던 사실이 아니다 — 등록 «전에» 그 위험을 말하는 자리가 폰에 0곳이었다(소스로 셌다)★
 * ⑴ ★스위치는 ⟪무엇인가⟫ 만 적고 ⟪그래서 어떻게 되는가⟫ 는 0글자였다★
 *   `app/scheduled-new.tsx` 의 그 줄은 「체결 우선 (권장). 끄면 마지막 가격 지정가」
 *   뿐이다 — ⟪지정가⟫ 라는 이름은 대지만, 그 값으로 등록하면 ★익절선에 닿아도
 *   체결되지 않고 보유가 그대로 남을 수 있다★ 는 말이 그 폼 어디에도 없었다.
 * ⑵ ★엔진은 자산군을 가리지 않는다★ 청산 네 자리가 **전부** 이 값으로 주문 종류를
 *   가르고(`app/engine/scheduled_strategy_engine.py:2582`·`:3295`·`:3437`·`:3847` —
 *   `"market" if strategy.use_market_exit else "limit"`), 지정가 쪽 한도가격은
 *   ⟪그 시점의 `current_price`⟫ 다. 2026-10-16 에 그 네 자리를 다시 열어 셌다.
 * ⑶ ★폰은 등록 «뒤» 만 말하고 있었다★ 같은 값을 읽는 자리는 예약매매 카드
 *   (`lib/exitOrderTypeSaved` · 2026-10-15)와 전략마켓 상세 표
 *   (`lib/marketplaceMarketExitRow` · 2026-10-14)뿐이다 ⇒ ★고르는 그 순간★ 에는
 *   아무도 말하지 않았고, PC 는 같은 자리에 2026-10-15 부터 적고 있었다
 *   (`alpha-desktop/src/lib/marketExitClone.ts` `marketExitFieldNote` →
 *   `components/trading/StrategyForm.tsx:1838`).
 *
 * ★PC 짝과 ⟪고치는 법 한 마디⟫ 만 다르다 — 베낄 수 없어서가 아니라 ⟪가리킬 칸⟫ 이
 * 다르기 때문이다★ PC 는 `<select>` 라 「시장가 (체결 우선)」 을 ⟪고르세요⟫ 라고
 * 적지만, 폰은 ⟪스위치⟫ 다 — 그대로 베끼면 폰에 0개인 선택지를 가리키는 말이 된다
 * (2026-10-16 회차가 `halfSellQtyFloor`·`scheduledHalfSellMinOrderNote` 에서 같은
 * 사정을 적어 둔 그 규칙이다). 판정(`sent === false` 한 갈래)과 위험을 말하는 두
 * 문장은 ★한 글자도 바꾸지 않았다★.
 *
 * ★기본값(시장가)에서는 0픽셀이다★ 서버·모델 기본값이 `True` 이고
 * (`models.py:572` · `routes/scheduled_strategy.py:119`) 폼도 켠 채로 열린다 ⇒
 * 끄지 않은 고객의 화면은 ★한 픽셀도 안 바뀐다★.
 *
 * ★막지 않는다 — 말하고 보낸다★ 지정가 청산은 고객이 고를 수 있는 멀쩡한 모드다.
 * 이 줄은 등록을 멈추지 않고(`Alert` 0회 · 보내는 값 0글자 바뀜), 저장된 값도
 * 바꾸지 않는다. 실자금 주문 경로 0줄.
 * ★금액·수익률을 한 글자도 말하지 않는다★ 어떻게 파는가만 적는다.
 */

/**
 * 스위치를 끈 회에만 서는 그 한 줄.
 *
 * 앞 두 문장은 PC `MARKET_EXIT_LIMIT_FIELD_NOTE` 와 같은 글자이고, 마지막 한 마디만
 * ⟪이 화면에 있는 손잡이⟫ 를 가리킨다.
 */
export const MARKET_EXIT_LIMIT_FIELD_NOTE =
  '지정가 청산은 그 시점의 조회가에 걸립니다 — 가격이 그 아래로 지나가면 체결되지 않고 보유가 그대로 남습니다. 즉시 청산하려면 「매도는 시장가」 를 켜세요.';

/** 스위치 아래 한 줄. 기본값(시장가)에서는 `null`(침묵 · 0픽셀). */
export function marketExitFieldNote(sent: boolean): string | null {
  return sent ? null : MARKET_EXIT_LIMIT_FIELD_NOTE;
}
