/**
 * ★계좌 카드 «안»에 붙는 고지 띠 셋의 줄 높이 — 그 계좌 하나에 대해 말하는 자리★
 *
 * 이 셋은 `app/(tabs)/instances.tsx` 의 `deadText`·`noOrderText`·`botText` 다.
 * 목록 끝의 요약 상자(`lib/instancesSummaryLineHeight`)가 계좌 **이름만** 묶어
 * 말하는 것과 달리, 여기는 카드 안에서 **그 계좌에 무슨 일이 나는지 전문**을 적는다
 * — 폰에는 툴팁이 없어 짧게 줄일 자리가 없다(세 문장 다 화면 안 주석에 이유가 있다).
 *   · `deadText`(⛔ `deadBox`) — 「시작해도 시세·잔고·주문이 한 건도 나가지 않습니다…」
 *   · `noOrderText`(⚠ `noOrderBox`) — 「국내 선물·옵션은 지금 주문이 증권사로
 *     전송되지 않습니다 — 모의투자로 켜셔도 같습니다…」
 *   · `botText`(⛔/🤖 `botBox`) — 「계좌는 「중지」인데 코인 봇(WILD_SNIPER)은 아직
 *     돌고 있습니다 — 실계좌에서 주문이 계속 나갈 수 있습니다…」
 * 이 셋이 흐린 덩어리로 뭉개지면 고객은 **돈이 안 움직이는(또는 혼자 움직이는)
 * 계좌**를 「실행중」 배지만 보고 그대로 둔다(§178).
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 셋 다 **fs 11 / lh 16**(비 1.4545)이라
 * 145% 환산비가 **1.003** 으로 떨어진다 — 글자는 15.95 로 커지는데 줄 높이는 16
 * 그대로다. 한글(Noto Sans KR)의 자연 줄상자는 글자의 1.3 배가 넘으므로 줄이 붙는다.
 *
 * ★폭을 소스로 셌다(2026-09-28 · 추측 0건 · 요약 상자의 320/318px 가 아니다)★
 * 세 상자(`deadBox`·`noOrderBox`·`botBox`)는 테두리·안쪽여백이 **글자까지 같아**
 * 폭이 하나다 — 안쪽 **294px** ::
 *   360dp − `instCard.marginHorizontal`(`Spacing.lg` 12)×2 = 336
 *         − `instCard` 테두리(`instCardActive`/`instCardLinked` 일 때 1)×2 = 334
 *         − `instAccent.width` 3 = 331
 *         − `instBody.padding`(`Spacing.lg` 12)×2 = 307
 *         − 상자 `paddingHorizontal`(`Spacing.sm` 6)×2 = 295
 *         − 상자 `borderWidth` 1×2 = **293~294**
 * (카드 테두리가 `StyleSheet.hairlineWidth` 인 회는 294 다 — 고른 계좌·알림이 짚은
 *  계좌만 1px 이 된다. 좁은 쪽 293 으로 재도 아래 줄 수는 같았다.)
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 글귀를 지어내지 않았다 — 세 함수를 **실제로 불러** 나온 문장 그대로 넣어 쟀다.
 * 안드로이드 기준(`char`, 폭 294px) ::
 *   · `deadText` — 갈래를 다 쟀다(증권사마다 문장이 다르다)
 *       `nxt`(353자) 100% **10줄** → 145% **15줄**   ← 가장 길다
 *       `samsung`·`mirae`·`daishin`·`nh`(338~340자) 9 → **14줄**
 *       `ibkr`·`schwab`(323~327자) 9 → **14줄**
 *       `yuanta`·`kb`(279~280자) 8 → **12줄**
 *   · `noOrderText`(140자) — 100% **4줄** · 115% 5 · 130% 6 · **145% 6줄**
 *   · `botText`(146~148자) — 100% **4줄** · 115% 5 · 130% 5 · **145% 6줄**
 * 한 줄뿐이라 고칠 결함이 0개인 자리가 아니다 — 가장 짧은 갈래도 배율 1 에 이미 4줄이고,
 * 시작 불가 띠는 145% 에서 **열두 줄 넘게** 붙는다.
 *
 * ★세 값을 하나로 합치지 않았다★ 지금은 셋 다 16 이지만 글자 색이 갈리고
 * (`error` / `warning` / `warning`+`botTextAlert` 로 빨강) 문장을 짓는 곳도 셋 다
 * 다르다(`deadInstanceNotice` · `liveOrderBlockedNotice` · `instanceBotRowNote`) —
 * 자리마다 따로 들고 간다.
 *
 * ★요약 상자 둘은 여기 없다★ `deadSummaryText`·`noOrderSummaryText` 는
 * `lib/instancesSummaryLineHeight` 가 들고 있다(폭 320/318px · 다른 조각에서 닫혔다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`instancesCardNoticeLineHeight.test.ts`).
 */
export const INSTANCES_CARD_NOTICE_LINE_HEIGHTS = {
  deadText: 16,
  noOrderText: 16,
  botText: 16,
} as const;

export default INSTANCES_CARD_NOTICE_LINE_HEIGHTS;
