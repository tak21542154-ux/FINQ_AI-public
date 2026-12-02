/**
 * ★모의투자 화면 맨 아래 «실 매매가 일어나지 않습니다» 면책 줄의 줄 높이★
 *
 * ★이 줄이 붙으면 고객이 무엇을 잃나★
 * `app/paper-trading.tsx`(📈 실전 모의투자) 맨 아래에 선 이 상자가 ::
 *   「⚠️ 본 모의투자는 가상 자본 + 실시간 시세 시뮬레이션이며, 실 매매가 일어나지
 *    않습니다. 백테스트 챔피언 전략의 실시간 검증 목적입니다.」
 * ★이것은 컴플라이언스 정본이다★(CLAUDE.md 절대 원칙이 **글자로 닿는** 자리다) —
 * 화면 위쪽은 「총 자산」·「수익률 +1.58%」·체결 목록을 **실제 매매처럼** 그린다.
 * 그것이 가상 자본이라고 말하는 문장은 **이 상자 하나뿐이다**. 큰글씨 고객에게
 * 이 줄들이 서로 붙어 뭉개지면, 고객은 그 수익률을 **제 돈이 번 것으로 읽는다**.
 * ★글귀는 한 글자도 안 바꿨다 — 그리는 높이만 바꾼다.★
 *
 * ★줄 높이는 배율과 같이 안 커진다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱하고
 * `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight` 머리주석).
 *
 * ★★이 자리는 **115% 부터** 깨진다 — 방금 닫은 login(1.6 · 130%)의 문장을 베끼면 틀린다★★
 * fs **`FontSize.xs`(11)** / lh **16** 이라 밑수가 **1.4545** 다 ::
 *   115% **1.2648** — 한글(Noto Sans KR) 자연 줄상자 1.3 을 ★이미 밑돈다★
 *   130% **1.1189** · 145% **1.0031** — ★1.00 아래는 아니다(「잘린다」고 적지 않는다)★
 *
 * ★★폭은 **312px** — 이 화면은 «테두리가 0건»이다★★
 *      루트 `ScrollView` `styles.container`(`flex: 1` · padding 0건 ·
 *        `contentContainerStyle` **0건**) → **360**
 *      − `styles.disclaimer` `marginHorizontal: Spacing.lg`(**12**) ×2 → **336**
 *      − 같은 스타일 `padding: **12**` ×2 → **312**
 *   `styles.disclaimer` 에 `border*` 는 **0건**이다(`backgroundColor` + `borderRadius`
 *   뿐) — login 의 `borderTopWidth`, signup 의 `borderWidth` 와 또 다른 갈래다.
 *   `disclaimerText` 자신은 padding·border·flex 가 **0건**이고 형제 아이콘도 **0개**다
 *   (경고 표시 ⚠️ 는 별도 `Ionicons` 가 아니라 **문장 안의 글자**다).
 *
 * ★★줄 수를 쟀다 — ★줄바꿈 표식이 **0건**이라 토막이 «하나»다★★
 * `.ai-team/measure-wrap-lines.py 312 11 "<78자 한 토막>"` ::
 *   100% 611.0px → word **2** · char 2 · 115% 744.0 → **3** · 3 ·
 *   130% 801.0 → **3** · 3 · 145% 933.0 → **4** · 4
 * ★100% 에서 이미 두 줄이고, 145% 에서 **네 줄**로 늘어난다★ — 줄 수가 배율에 따라
 * 실제로 늘어나는 자리다(방금 닫은 login 은 네 배율 다 네 줄이었다 — 베끼지 마라).
 * 줄이 늘어날수록 붙는 줄의 수도 같이 는다.
 *
 * ★★«같은 이름 `disclaimerText`» 가 **여섯 화면에 더** 남아 있다 — 사본이 아니다★★
 * ai-research · ai-workflows · briefing · live-signals · my-audit · paper-stats 가
 * 같은 이름·같은 밑수(1.4545)를 쓰지만 ★글귀가 여섯 다 다르고 폭 셈도 다르다★.
 * 그래서 이 한 벌에 칸을 **안 늘렸다** — 화면마다 폭과 줄 수를 따로 재야 한다
 * (BACKLOG `ᵈʳᵛ-ᵉᵐᵖᵗʸˡʰ²⁹⁴` 함정 ①·④). 특히 `ai-research` 는 글귀가 **서버에서**
 * 오므로(`{best?.disclaimer || …}`) 붙박이로 재면 모자란다.
 * `app/login.tsx`(`FontSize.xxs` 10 · 밑수 1.6 · 폭 288)·`app/signup.tsx`
 * (폭 290 · 아이콘 형제)도 이미 **따로** 닫힌 한 벌이다.
 *
 * ★★이 화면은 `ScrollView` 가 **있다** — login 과 반대다★★
 * 이 상자는 맨 아래(그 아래는 높이 40 여백뿐)라 줄 높이를 키우면 더 아래로 밀리지만,
 * ★밀려도 스크롤로 따라갈 수 있다★. login 에서 「밀리면 못 본다」고 적었던 위험이
 * 이 자리에는 **없다**(§178 — 자리마다 세어 보고 적는다).
 *
 * ★같이 안 고친 자리★ 이 화면에 남는 고정 줄높이는 **0건**이 된다 — 시험이 그 0건을 잰다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`paperTradingDisclaimerLineHeight.test.ts`).
 */

/**
 * 모의투자 면책 문장 — 폭 **312px** · fs **`FontSize.xs`(11)** · 밑수 **1.4545**.
 *
 * ★한 칸뿐인 이유★ 이 화면의 다른 고정 줄높이가 0건이고, 같은 이름이 남은 여섯 화면은
 * 글귀·폭이 달라 **한 벌을 같이 쓰면 안 된다**(머리주석).
 */
export const PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS = {
  disclaimerText: 16,
} as const;

export default PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS;
