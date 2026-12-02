/**
 * ★예약매매 목록(`app/(tabs)/scheduled.tsx`)의 「지금 무엇을 못 하고 있나」 세 줄의 줄 높이★
 *
 * 앞 조각(`e4aa7b3fb`)이 고친 `pauseBox` 는 **이미 멈춘** 전략을 말한다. 이 세 줄은
 * 그 반대다 — 배지가 「진행 중」이라고 찍혀 있는데 **실제로는 주문이 안 나가거나
 * 반쪽만 나가는** 줄이다. 못 읽으면 고객은 «돌고 있다» 고 믿은 채 기다린다 ::
 *   · `buyHalted`   — ⏸ 매수정지. **신규매수만** 막혀 있다는 말(매도는 계속된다).
 *     일시정지해 둔 줄에서는 「재개해도 신규매수는 계속 막혀 있다」는 고지가 된다
 *     (`buyHaltedLineText` — `/resume` 가 `buy_halted` 를 안 지운다).
 *   · `noLiveOrder` — ⚠ 상자 셋이 같이 쓴다 :: NXT 회원이 아니어서 15:30 이후
 *     거절될 수 있다는 경고 · 실주문 미지원 자산군 · 인스턴스가 멈췄다는 서버 고지.
 *   · `deadRow`     — ⛔ 붙을 수 없는 계좌로 걸린 줄. **조건감시조차 못 한다** —
 *     배지는 영원히 「진행 중」이고 주문은 한 건도 안 나간다(`scheduledRowDeadNotice`).
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 세 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — 셋 다 `fontSize` 11 인데
 * `buyHalted` 만 lh 17(비 1.545)이고 나머지 둘은 **lh 16(비 1.455)** 이다.
 * 145%(fs 15.95)에서 환산비가 **1.066 / 1.003 / 1.003** 으로 떨어진다 —
 * `noLiveOrder`·`deadRow` 는 앞 조각이 고친 상자(1.066)보다도 **더 좁아** 줄상자가
 * 사실상 남지 않는다.
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 360dp 기기 · 안드로이드 · Noto Sans KR 기준. 안쪽 폭이 **두 가지**라 섞지 않았다 ::
 *   ⓐ `buyHalted` 는 `itemCard` 직속이라 **312px**(360 − margin 12×2 − padding 12×2)
 *     · 「⏸ 매수정지 — 신규매수만 차단, 매도(청산)는 계속됩니다」(32자) —
 *       100·115% 1줄 · **130%부터 2줄**
 *     · 일시정지 회의 고지(60자) — **100% 2줄 · 115%부터 3줄**
 *   ⓑ `noLiveOrder`·`deadRow` 는 상자 안이라 **298px**(312 − padding 6×2 − 테두리 1×2)
 *     · 「⚠ 실주문 전송 미지원 — 조건이 맞아도 주문이 나가지 않습니다.」(36자) —
 *       100% 1줄 · **115%부터 2줄**
 *     · ⚠ NXT 경고(한국투자증권이 회원 목록에 없는 회 · 판정 함수가 낸 원문 236자) —
 *       **100% 7줄 · 145% 10줄**
 *     · ⛔ 계좌 고지(유안타증권 회 · 판정 함수가 낸 원문 280자) —
 *       **100% 8줄 · 145% 12줄**
 *   즉 세 자리 다 **여러 줄이 되는 회가 있다** — 한 줄뿐인 자리가 하나도 없다.
 *
 * ★세 값을 하나로 합치지 않았다★ 지금도 17 과 16 으로 갈려 있고, 나중에 한 자리의
 * 글자 크기가 달라져도 다른 둘이 같이 끌려가지 않게 자리마다 따로 들고 간다
 * (`SCHEDULED_PAUSE_LINE_HEIGHTS`·`ORDER_PENDING_LINE_HEIGHTS` 가 먼저 쓴 수 그대로다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`scheduledRowNoticeLineHeight.test.ts`).
 *
 * ★`nxtOkText`(「회원 목록에 있습니다」)는 여기 없다★ 그 줄은 아무 일도 없다는 **확인**
 * 이고 경고 상자도 안 씌운다 — 이 축(「못 하고 있는 일」)이 아니다. 따로 잰다.
 */
export const SCHEDULED_ROW_NOTICE_LINE_HEIGHTS = {
  buyHalted: 17,
  noLiveOrder: 16,
  deadRow: 16,
} as const;

export default SCHEDULED_ROW_NOTICE_LINE_HEIGHTS;
