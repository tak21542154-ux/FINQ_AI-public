/**
 * ★인스턴스 목록 맨 아래 «요약 상자 둘»의 줄 높이 — 돈이 안 움직이는 계좌를 한 번에 말하는 자리★
 *
 * 이 둘은 `app/(tabs)/instances.tsx` 의 `deadSummaryText`·`noOrderSummaryText` 다.
 * 카드마다 붙는 띠(`deadText`·`noOrderText`)와 달리 이 상자는 **목록 끝에서 계좌
 * 이름을 묶어** 한 번에 말한다 — 계좌가 여러 개인 고객은 카드를 끝까지 스크롤하지
 * 않으므로 «내 계좌 중 무엇이 주문을 못 내는가»를 여기서 처음 읽는다.
 *   · `deadSummaryText` — 「⛔ 시작할 수 없는 계좌 — {이름들}: …」
 *   · `noOrderSummaryText` — 「⚠ 주문이 전송되지 않는 계좌 — {이름들}: 국내 선물·옵션은
 *     지금 주문이 증권사로 나가지 않습니다…」
 * 이 두 상자가 흐린 덩어리로 뭉개지면 고객은 **주문이 안 나가는 계좌에 전략을 걸어
 * 두고 나간다** — 화면은 「실행중」이라 적혀 있다(§178).
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 둘 다 **fs 11 / lh 16**(비 1.4545)이라
 * 145% 환산비가 **1.003** 으로 떨어진다 — 글자는 15.95 로 커지는데 줄 높이가 16
 * 그대로다. 한글(Noto Sans KR)의 자연 줄상자는 글자의 1.3 배가 넘으므로 줄끼리 붙는다.
 *
 * ★폭을 소스로 셌다(2026-09-28 · 추측 0건)★ 두 상자는 폭이 다르다 ::
 *   · `deadSummary` 안쪽 **320px** = 360dp − `marginHorizontal`(`Spacing.lg` 12)×2
 *     − `paddingHorizontal`(`Spacing.md` 8)×2 — **테두리가 없다**
 *   · `noOrderSummary` 안쪽 **318px** = 320 − `borderWidth` 1×2
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 글귀를 지어내지 않았다 — `deadInstanceLines` 를 **실제로 불러** 나온 문장 그대로
 * 넣어 쟀다(계좌 이름은 「내 계좌」 하나). 안드로이드 기준(`char`) ::
 *   · 시작 불가 요약 · 320px — 갈래 넷을 다 쟀다(넷이 문장이 다르다)
 *       `ibkr`(343자) 100% **9줄** → 145% **13줄**
 *       `yuanta`(300자) 100% 8줄 → 145% **12줄**
 *       `nxt`(373자) 100% 10줄 → 145% **14줄**
 *       `samsung`(358자) 100% 9줄 → 145% **13줄**
 *   · 주문 미전송 요약(97자 · 318px) — 100% **3줄** · 130% 4줄 · **145% 4줄**
 * 한 줄뿐이라 고칠 결함이 0개인 자리가 아니다 — 가장 짧은 갈래도 배율 1 에 이미 3줄이고,
 * 시작 불가 쪽은 145% 에서 **열두 줄 넘게** 붙는다.
 *
 * ★계좌 이름이 들어와 더 길어진다★ 두 문장 다 `{names.join(' · ')}` 를 품는다 —
 * 계좌가 늘면 줄도 늘므로 위 수는 **한 계좌 기준의 하한**이다.
 *
 * ★두 값을 하나로 합치지 않았다★ 지금은 둘 다 16 이지만 폭도(320 vs 318) 글자 색도
 * 다르고(`error` vs `warning`) 문장을 짓는 곳도 다르다(`deadInstanceLines` vs 화면
 * 안의 글귀) — 자리마다 따로 들고 간다.
 *
 * ★카드 안의 띠는 여기 없다★ `deadText`·`noOrderText`(카드 안 · 폭이 또 다르다)는
 * 이 조각이 손대지 않았다 — 같은 파일에 남은 9곳은 BACKLOG 에 남긴다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`instancesSummaryLineHeight.test.ts`).
 */
export const INSTANCES_SUMMARY_LINE_HEIGHTS = {
  deadSummaryText: 16,
  noOrderSummaryText: 16,
} as const;

export default INSTANCES_SUMMARY_LINE_HEIGHTS;
