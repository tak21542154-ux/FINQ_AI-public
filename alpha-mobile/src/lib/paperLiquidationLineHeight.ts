/**
 * ★모의투자 「강제청산」 상자 줄 둘의 줄 높이 — 한 상자 한 벌★
 *
 * 이 둘은 **돈이 오간 결과**를 적는 문장이다(§178). 증거금을 전액 잃고 포지션이
 * 사라진 회에 화면이 무슨 일이 있었는지 말하는 자리라, 줄이 붙어 읽기 어려우면
 * 고객은 잔고만 줄어 있는 것을 보고도 **까닭을 못 읽는다**. 두 자리 모두
 * `app/paper-account.tsx` 의 강제청산 상자(`liqCard`) 안이다 ::
 *   · `liq`    — 청산 한 줄(`liqRow` — 종목 · 배수 · 진입 → 청산 · 손실 금액)
 *   · `liqSub` — 함께 취소된 청산 예약 줄(`liqSubRow` — 「↳ …건도 함께 취소됨 (…)」)
 *
 * ★둘 다 여러 줄이 되는 배율이 있다 — 지어낸 문제가 아니다★
 * `.ai-team/measure-wrap-lines.py` 로 폭 326px(360 − ScrollView `Spacing.md`(8)×2
 * − `liqCard` `padding`(8)×2 − `borderWidth`(1)×2)에서 실제 글꼴로 셌다 ::
 *   · `liq`    — 100% 는 한 줄인데 **115% 부터 두 줄**이다
 *                (「BTCUSDT 10배 · 진입 $60,000.00 → 청산 $54,300.00 · 손실 $1,200.00」
 *                 326.0 → 389.0px).
 *   · `liqSub` — **100% 에 이미 두 줄**이고 145% 에 세 줄이 된다(443.0 → 655.0px).
 *
 * ★그런데 줄 높이는 안 커진다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱해 그리고
 * `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight` 머리주석).
 * 둘 다 fs 11 / lh 16(비 1.45)이라 145% 환산비가 **1.003** 으로 떨어진다 — 한글
 * (Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘으므로, 그 배율에서는
 * 줄상자가 글자와 거의 같아져 **윗줄 받침과 아랫줄 첫 획이 닿는다**.
 * (환산비가 1.00 아래는 아니다 — 잘리는 것이 아니라 붙는 쪽이다. 못 본 것을 본
 *  것처럼 적지 않는다.)
 *
 * ★두 값을 하나로 합치지 않았다★ 100% 로 보는 고객의 화면은 **한 픽셀도 안 바뀌어야**
 * 한다. 지금 둘이 같은 16 이라도 자리마다 따로 들고 간다 — 한 자리의 글자 크기가
 * 나중에 달라져도 나머지가 같이 끌려가지 않는다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`paperLiquidationLineHeight.test.ts`). `PAPER_PENDING_LINE_HEIGHTS` 가 같은
 * 화면에서 먼저 쓴 방식 그대로다.
 */
export const PAPER_LIQUIDATION_LINE_HEIGHTS = {
  liq: 16,
  liqSub: 16,
} as const;

export default PAPER_LIQUIDATION_LINE_HEIGHTS;
