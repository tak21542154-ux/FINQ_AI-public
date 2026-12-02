/**
 * ★모의투자 「미체결 주문」 줄 셋의 줄 높이 — 한 화면 한 벌★
 *
 * 이 셋은 **주문이 왜 아직 안 됐는지**를 말하는 문장이다(§178). 고객이 손을 써야
 * 하는 것을 말하므로 잘리면 안 된다 — 잘린 사유는 없는 사유보다 나쁘다. 고객은
 * 「지정가에 도달했지만 예수금이 모자라…」를 못 읽은 채 **되는 주문인 줄 안다**.
 * 세 자리 모두 `app/paper-account.tsx` 의 미체결 목록 안이다 ::
 *   · `tick` — 판정가 안내(`paperPendingTickNote` — 호가 단위에 안 맞는 지정가)
 *   · `hold` — 보류 사유(서버 `paper_account._hold_text`·`_closed_position_text`)
 *   · `note` — 목록 아래 설명(개장 중 체결 · 예수금 잡아둠 · 유효기간 자동취소)
 *
 * ★세 자리가 전부 145% 에서 잘렸다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱해
 * 그리고 `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight`
 * 머리주석). 적어 둔 비는 넉넉했는데 145% 에서 1.00 아래로 떨어졌다
 * (`.ai-team/measure-lineheight-ratio.py` 로 셌다) ::
 *   · 셋 다 — fs 10 / lh 14(비 1.40) → 145% 환산비 **0.966**
 * 환산비가 1.00 아래면 줄 높이가 **글자보다 작다** — 위아래가 잘린다. 한글
 * (Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘으므로 셋 다 좁다.
 *
 * ★세 값을 하나로 합치지 않았다★ 100% 로 보는 고객의 화면은 **한 픽셀도 안 바뀌어야**
 * 한다. 지금 셋이 같은 14 라도 자리마다 따로 들고 간다 — 한 자리의 글자 크기가
 * 나중에 달라져도 나머지 둘이 같이 끌려가지 않는다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`paperPendingLineHeight.test.ts`). `SESSION_CAVEAT_LINE_HEIGHTS` 가 먼저 쓴 수
 * 그대로다.
 */
export const PAPER_PENDING_LINE_HEIGHTS = {
  tick: 14,
  hold: 14,
  note: 14,
} as const;

export default PAPER_PENDING_LINE_HEIGHTS;
