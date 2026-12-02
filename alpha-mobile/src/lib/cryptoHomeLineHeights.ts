/**
 * ★「코인 홈」 탭의 고정 줄 높이 다섯★
 *
 * ★이 줄들이 붙으면 고객이 무엇을 잃나 — 읽기 불편이 아니다★
 * 다섯 칸은 전부 이 화면의 **§178 사유 줄**이다 — 숫자가 비었거나 낡았을 때
 * «왜 그런지»를 적는 유일한 자리다. 화면 주석이 그 뜻을 이미 못 박아 두었다 ::
 *   「빈 상태의 사유 — 한 줄로 잘리면 '왜' 가 사라지므로 줄바꿈을 허용한다」
 *   (`balanceReason`) · 「사유는 한 줄로 잘리면 '왜' 가 사라지므로 줄바꿈을
 *   허용한다」(`sectionNoticeHint`) · 「사유가 잘리지 않게 줄바꿈을 허용한다」
 *   (`staleNotice`).
 * 그 중 `staleNoticeText` 가 내는 문장은 **돈이 걸린 말**이다 ::
 *   「⛔ 켜 두셨지만 지금은 돌고 있지 않습니다 — 서버가 다시 시작되면서 실행이
 *    사라졌습니다. 기다려도 주문이 나가지 않습니다. [멈춰 있음] 을 눌러 중지로
 *    되돌린 뒤, 다시 눌러 시작해 주세요.」(`cryptoStrategyStaleRun`)
 * 고객은 전략을 **켜 둔 줄 알고** 있고, 이 줄만이 «안 돌고 있다 · 이렇게 되살려라»를
 * 말한다. 이 줄이 뭉개지면 고객은 주문이 안 나가는 줄 모르고 기다린다.
 *
 * ★줄 높이는 배율과 같이 안 커진다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱하고
 * `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight` 머리주석).
 * 다섯 칸은 밑수가 **하나**다 — fs 12(`FontSize.sm`) / lh 18 = **1.5000** ::
 *   115% **1.3043**(간신히 넘는다) · 130% **1.1538** · 145% **1.0345**
 * 즉 다섯이 **130% 에서 한꺼번에** 한글 줄상자(1.3) 아래로 떨어진다.
 *
 * ★★폭을 조상까지 셌다 — 이웃 화면의 310·336px 를 베끼지 않았다★★
 * 바깥 `ScrollView` 는 `style={styles.container}` 뿐이고 `contentContainerStyle` 이
 * **없다** — 가로로 깎는 것이 0 이다. 360 에서 그대로 시작한다.
 * 안쪽에서 다섯이 갈린다 ::
 *   `balanceReason`     → `balanceCard`(`margin: Spacing.xl` 16×2 ·
 *                          `padding: Spacing.xxl` 20×2 · `borderWidth: 1`×2) → **286**
 *   `tickerAgeNote`     → `marginHorizontal: Spacing.xl`(16)×2 만 → **328**
 *   `pnlScopeNote`      → `marginHorizontal: Spacing.xl`(16)×2 만 → **328**
 *   `sectionNoticeHint` → `sectionNotice`(`marginHorizontal: Spacing.xl` 16×2 ·
 *                          `paddingHorizontal: Spacing.xl` 16×2 · 테두리 0) → **296**
 *   `staleNoticeText`   → `staleNotice`(`marginHorizontal: Spacing.xl` 16×2 ·
 *                          `paddingHorizontal: Spacing.lg` 12×2 · 테두리 0) → **304**
 * ★`balanceCard` 는 `alignItems: 'center'` 다★ 그래서 그 칸의 글은 늘어나지 않고
 * 내용만큼만 넓어진다 — 286 은 **넘을 수 없는 최대 폭**이다. 줄 수를 그 폭으로 쟀다.
 *
 * ★«여러 줄이 되는가» 를 글꼴로 쟀다 — 비만 낮고 한 줄이면 결함이 0건이다★
 * `.ai-team/measure-wrap-lines.py` (word·char 가 전부 같았다 · 145% `cycleErr` 만 갈렸다) ::
 *   `balanceReason` 286/12 「거래소 API 키가 연결되어 있지 않아 잔고를 불러올 수 없습니다.」
 *       네 배율 다 **2줄** — 줄 사이만 좁아진다
 *   `tickerAgeNote` 328/12 「3분 전에 받은 시세입니다 — 아래로 당겨 다시 시도해 주세요.」
 *       100% **1줄** → 115% **2줄** · 130% 2 · 145% 2
 *   `pnlScopeNote` 328/12 세 갈래 ::
 *       「켜 두신 전략 중 N개는 멈춰 있고 M개는…」 네 배율 다 **2줄**
 *       「지금 도는 전략 N개만 더한 값입니다 — …」 100%·115%·130% 2줄 → 145% **3줄**
 *       「켜 두신 전략 N개가 모두 멈춰 있어…」 100%·115% 1줄 → **130% 2줄**
 *   `sectionNoticeHint` 296/12 ::
 *       `failHint`(시세) 「아래로 당겨 다시 시도해 주세요 — 시세가 없는 것이…」 네 배율 다 **2줄**
 *       `CRYPTO_TICKER_NO_SOURCE_HINT` 100% 2줄 → **115% 3줄** · 130% 3 · 145% 3
 *       `failHint`(전략) 「…실행 중이던 전략이 멈춘 것이 아닙니다.」 네 배율 다 **2줄**
 *   `staleNoticeText` 304/12 ::
 *       `cryptoStrategyStaleRun` 전문(108자) 100%·115% **4줄** → 130% **5줄** · 145% 5
 *       `cryptoStrategyCycleError` 「⚠ 전략이 이번 회차를 건너뛰었습니다(…) — <사유>」
 *         100% 2줄 → 115% 3줄 · 130% 3 · 145% 3~4(word 4 · char 3 — 경계다)
 * ★다섯 칸 전부 145% 에서 두 줄 이상이다 — 한 줄짜리가 하나도 없다.★
 *
 * ★모르는 것을 말하지 않는다(§178)★
 * · `balance.reason`(서버 문장) · `quoteFailNote` 가 만드는 사유 · `cycleErr` 의
 *   잘린 원문(`CRYPTO_CYCLE_ERROR_MAX` 160자)은 회마다 길이가 다르다 — 위에 적은 줄 수는
 *   **저장소에 정본이 있는 문장**만이다. 서버 문장의 줄 수는 적지 않는다.
 * · `sectionNoticeHint` 의 `failHint` 는 갈래에 따라 문장 안에 `\n` 을 **직접 넣는다**
 *   (`cryptoHomeSections.ts:76`) — 그 회차는 폭과 무관하게 최소 두 줄이다.
 * · 이 화면에 `numberOfLines` 가 **0건**이라 다섯 칸 전부 안 잘리고 늘어난다.
 *
 * ★이 화면에 남는 자리가 0곳이다★ `app/(tabs)/crypto-home.tsx` 의 `StyleSheet` 에 있던
 * `lineHeight` 는 이 다섯이 전부였다. 나머지 글자 줄(`balanceValue`·`balanceSub`·
 * `sectionNoticeText`·`statLabel`·`toggleBtnText` 등)은 `lineHeight` 를 **아예 안 적어**
 * RN 기본 줄 높이라 배율과 같이 커진다 — 고칠 결함이 0개라 **0줄 건드리지 않았다**.
 * 시험이 그 사실을 못 박는다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`cryptoHomeLineHeights.test.ts`).
 *
 * ★이웃 한 벌을 안 끌어다 붙였다★ 이웃 벌들(`telegramLinkLineHeights` 등)은 폭도
 * 문장도 다른 자리의 값이다 — 시험이 0곳 들여왔음을 못 박는다.
 */

/**
 * 「코인 홈」의 고정 줄 높이 **다섯 칸**. ★앞 화면의 수를 베끼지 마라★ —
 * 폭 셈과 줄 수 실측이 위 머리주석에 있다.
 */
export const CRYPTO_HOME_LINE_HEIGHTS = {
  /** 잔고가 빈 이유 — fs 12 · 폭 286 · 네 배율 다 2줄. */
  balanceReason: 18,
  /** 시세의 나이 — fs 12 · 폭 328 · 100% 1줄 → 115% 2줄. */
  tickerAgeNote: 18,
  /** 합계가 무엇을 뺀 값인지 — fs 12 · 폭 328 · 갈래에 따라 1~3줄. */
  pnlScopeNote: 18,
  /** 빈·실패 칸의 사유 둘째 줄 — fs 12 · 폭 296 · 2~3줄(`\n` 이 들어가는 갈래도 있다). */
  sectionNoticeHint: 18,
  /** 「켜 뒀는데 안 돈다」·「회차를 건너뛰었다」 — fs 12 · 폭 304 · 2~5줄. */
  staleNoticeText: 18,
} as const;

export default CRYPTO_HOME_LINE_HEIGHTS;
