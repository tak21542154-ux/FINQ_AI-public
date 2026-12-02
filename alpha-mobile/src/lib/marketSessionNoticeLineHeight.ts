/**
 * ★「장 마감」 상자의 본문 줄 높이 — ★이 시리즈에서 조상이 **세 겹**인 첫 자리★★
 *
 * ★이 줄이 붙으면 고객이 무엇을 잃나 — 남은 스물넷 중 돈에 가장 가까운 문장이다★
 * `closedBody` 가 말하는 것은 **주문이 체결되는가**다 ::
 *   「시장가는 장중에만 체결됩니다. 지정가로 넣으면 예약주문으로 접수되어
 *     개장 후 가격에 닿으면 체결됩니다.」
 * 이 상자는 **주문 폼 안**에 선다(`app/paper-account.tsx` — 매수/매도 세그먼트 바로
 * 아래). 즉 고객이 수량을 넣기 **직전에** 읽는 줄이다. 안 읽히면 장 밖에 시장가를
 * 넣고 «주문이 안 들어갔다»고 믿는다 — 지정가로 바꿔 넣으면 접수된다는 **길**이
 * 바로 이 두~세 줄에만 적혀 있다.
 *
 * ★줄 높이는 배율과 같이 안 커진다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱하고
 * `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight` 머리주석).
 * 이 자리는 fs **11** / lh **16** 이라 밑수가 **1.4545** 다 ::
 *   115% **1.2648** · 130% 1.1189 · 145% **1.0031**.
 * 한글(Noto Sans KR)의 자연 줄상자 1.3 을 **115% 에서 이미** 밑돈다.
 * (`.ai-team/measure-lineheight-ratio.py` 를 이 회차에도 **다시 돌렸다** ::
 *  비를 낸 스타일 131건 · 145% 환산비 1.00 아래 3건 · 밑수 1.4545 띠 **24곳** —
 *  이 자리가 그 24곳 중 하나였다.)
 *
 * ★`fontSize` 가 **토큰이 아니라 날수 11** 이다★ `closedBody: { … fontSize: 11 … }` —
 * `FontSize.xs` 를 고쳐도 이쪽은 **안 움직인다**. 같은 상자의 `closedTitle` 은
 * `FontSize.xs` 토큰을 쓰는데 둘이 눈으로는 구분이 안 된다(값이 같다).
 * 시험이 그 구분을 글자 그대로 못 박는다.
 *
 * ★★★폭 **314px** — 조상을 직접 세 겹 거슬러 올라가 셌다(베끼지 않았다)★★★
 *   `styles.screen`(ScrollView · `flex`·배경만) → **360**
 *   − `contentContainerStyle={{ padding: Spacing.md }}`(**8**)×2 → 344
 *   − 주문 카드 `styles.card` 의 `padding: Spacing.md`(**8**)×2 · 테두리 없음 → 328
 *   − 이 파일 `styles.closed` 의 `padding: Spacing.sm`(**6**)×2 → 316
 *   − 이 파일 `styles.closed` 의 `borderWidth: 1` → **양쪽** 1×2 → **314**
 *
 * ★★앞 회차가 「314 는 **없는 수**」라고 적었다 — 그 말은 **그 회차의 셈**에서만 맞다★★
 * `venuesLineHeight` 는 `borderLeftWidth: 3` 을 버릇대로 ×2 하면 314 가 나온다고
 * 경고했다. 여기 314 는 **전혀 다른 셈**(세 겹 · `borderWidth` 는 진짜 양쪽)으로
 * 나온 실측이다. ★수가 같다고 셈이 같은 것이 아니고, 한 번 틀린 수라고 영영 틀린
 * 수가 아니다★ — 한 벌로 묶는 기준은 **수가 아니라 셈**이다.
 *
 * ★★조상이 «세 겹» 인 것도 이 시리즈에서 처음이다★★ 앞 자리들은 화면 → 상자 두 겹이
 * 많았고, `venues` 는 ScrollView 에 `contentContainerStyle` 이 **아예 없어** 360 이
 * 그대로 내려왔다. 여기는 그 바깥 padding 이 **실제로 폭을 깎는다** — 그것을 빼면
 * 330 이라는 없는 수가 나온다. 시험이 세 겹을 다 못 박는다.
 *
 * ★★★BACKLOG `ᵈʳᵛ-ᵉᵐᵖᵗʸˡʰ²⁸⁸` ⓒ 가 **틀렸다** — 조상 사슬은 «둘» 이 아니라 «하나» 다★★★
 * 항목은 「`app/(tabs)/market.tsx` 와 `app/paper-account.tsx` **두 화면이 그린다**」고
 * 적었다. 소스를 열어 세어 보니 `market.tsx` 는 이 조각을 **그리지 않는다** —
 * `import` 가 0건이고, 나오는 자리는 주석 한 줄(`:543` — 「이 앱의 모의투자 화면이
 * 이미 그 규약이다」)뿐이다. 그리는 곳은 `paper-account.tsx:724` **한 곳**이다.
 * 그래서 폭도 한 수(314)뿐이고 줄 수도 한 벌뿐이다. §178 — 근거를 부풀린 채 두지
 * 않으려고 시험(`조상 사슬은 하나다`)에 이 정정을 박아 두었다.
 *
 * ★«여러 줄이 되는가» 를 갈래마다 따로 쟀다 — 한 줄짜리를 고쳤다고 적지 않기 위해★
 * `.ai-team/measure-wrap-lines.py 314 11 …` ::
 *   · `closedBody`(57자 · 앱이 박아 둔 **한 갈래**) ::
 *     100% **2줄**(468px) · 115% **2줄** · 130% word 3 / char 2 · 145% **3줄**(710).
 *     ★100% 에서 이미 두 줄이다★ — 115%(비 1.2648)면 그 둘이 바로 붙는다.
 *   · `countdownStale`(31자 · 「개장 시각이 지났습니다 — …」) :: 100~115% 1줄 ·
 *     130~145% **2줄**. ★이 갈래는 이번에 **안 고쳤다**★ — `StyleSheet` 에
 *     `lineHeight` 를 **아예 안 적은** 자리라 배율과 같이 커진다(자연 줄상자).
 *     띠에 들어 있지 않다 — 없는 문제를 만들지 않는다(§178).
 *
 * ★같이 안 고친 자리 셋(§178)★
 *   · `closedTitle`·`countdown`·`countdownSoon`·`caveat` — `lineHeight` 가 0건이다.
 *   · 이 파일의 `caveat` 는 `session.caveat`(휴장일 단서)를 그리지만
 *     `SESSION_CAVEAT_LINE_HEIGHTS` **네 자리에 들어 있지 않다** — 그쪽 네 곳은
 *     `lineHeight` 를 적어 둔 자리들이고 여기는 안 적었다. 합치면 100% 화면이
 *     바뀐다(지금은 안 바뀌는 것이 옳다). 시험이 이 구분을 못 박는다.
 *   · `openRow` 갈래(장중)는 이 상자를 아예 안 그린다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`marketSessionNoticeLineHeight.test.ts`).
 */

/**
 * 「장 마감」 상자 본문 — 폭 **314px** · fs **날수 11**.
 * (360 − contentContainer `padding: Spacing.md` 8×2 − card `padding: Spacing.md` 8×2
 *  − closed `padding: Spacing.sm` 6×2 − closed `borderWidth` 1×**2**)
 *
 * ★한 벌이 한 자리뿐인 이유★ 같은 상자의 다른 갈래들은 `lineHeight` 를 아예 안 적어
 * 이 띠가 아니다. 늘리려면 그 자리의 폭·줄 수를 **따로 재고** 적어라.
 */
export const MARKET_SESSION_NOTICE_LINE_HEIGHTS = {
  closedBody: 16,
} as const;

export default MARKET_SESSION_NOTICE_LINE_HEIGHTS;
