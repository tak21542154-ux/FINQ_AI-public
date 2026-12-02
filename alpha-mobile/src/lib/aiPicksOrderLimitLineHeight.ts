/**
 * ★「AI 포착」 간편 등록 모달의 ⟪종목당 주문 한도⟫ 경고 줄 높이★
 *
 * 이 줄은 조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵖᵏᵒʳᵈˡⁱᵐ` 이 새로 세운 자리다 — `strategyOrderLimitNote()`
 * 가 내는 한 문장으로, ⟪이 금액은 내 등급에서 전송조차 되지 않는다⟫ 를 등록 **전에**
 * 말한다. 비면 안 그린다(§178).
 *
 * ★`AI_PICKS_MODAL_LINE_HEIGHTS` 에 넣지 않았다★ 그 파일이 스스로 적어 둔 범위가
 * 「고객이 **금액을 넣기 전까지** 읽는 글」 셋이다. 이 줄은 ★금액을 넣은 뒤★ 그
 * 금액 때문에 서는 줄이라 근거가 다르고, 폭도 그 셋(320/336/320px)과 갈린다 —
 * 제 상자 안이다(336 − 테두리 1×2 − `paddingHorizontal` 10×2 = **314px**).
 *
 * ★수를 새로 정하지 않았다 — 같은 문장을 그리는 폰의 다른 화면에서 가져왔다★
 * `app/scheduled-new.tsx` 가 ★같은 한 벌의 같은 문장★ 을 `dcaGateNote`(fs 11)로
 * 그리고 줄 높이는 `SCHEDULED_DCA_GATE_LINE_HEIGHT` = 16 이다. 같은 글자 크기의
 * 같은 문장을 두 화면이 다른 줄 높이로 그리면 상담이 갈라진다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석) ::
 *   · fs 11(`FontSize.xs`) / lh 16 · 비 1.4545 · 145% 환산비 **1.003**
 * 한글(Noto Sans KR) 자연 줄상자 1.3 에 ★겨우 닿는다★ — 이 파일에서 환산비가 가장
 * 낮은 축(거래소 판정 줄과 같다)이라 큰글씨 고객 화면에서 가장 심하게 붙는다.
 *
 * ★여러 줄이 되는가 — 글자 수로 센다(§178 · 픽셀로는 안 쟀다)★
 * 이 문장은 ⑴ 몇 차 얼마가 ⑵ 어느 한도를 넘어 ⑶ 몇 개 회차가 막히고 ⑷ 한도를 어디서
 * 보는지 넷을 담아 ★어느 갈래든 100자를 넘는다★(글귀는 `strategyOrderLimitNote` 를
 * 실제로 불러 받는다 — 베끼지 않았다). 314px · fs 11 에 한 줄로 드는 한글은 약 28자다
 * ⟹ ★모든 배율에서 여러 줄★ 이다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다.
 */
export const AI_PICKS_ORDER_LIMIT_LINE_HEIGHTS = {
  orderLimitNote: 16,
} as const;

export default AI_PICKS_ORDER_LIMIT_LINE_HEIGHTS;
