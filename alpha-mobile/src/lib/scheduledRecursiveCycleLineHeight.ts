/**
 * ★예약매매 카드의 「반복매매 진행·한도」 한 줄의 줄 높이★
 *
 * 이 줄은 청산 뒤 **엔진이 몇 번 더 자동으로 재진입하는가**를 적는 자리다
 * (`lib/recursiveCycleNote`) :: 「↻ 반복매매 3회 중 1회 끝 — 2회 더 재진입합니다」 ·
 * 「✓ 반복매매 3회를 다 채웠습니다 — 청산해도 다시 진입하지 않습니다」 ·
 * 「↻ 반복매매 재진입 누적 4회 — 만료 전까지 횟수 제한이 없습니다」.
 * **폰에는 전략 상세 화면이 없다** — 「최대 3회」로 걸어 둔 전략이 한도를 다 채워
 * 엔진이 영영 재무장을 그만두었는지(`scheduled_strategy_engine.py:4714`)를 고객이
 * 볼 곳은 이 카드의 이 한 줄뿐이다. 못 읽으면 **다시 살 줄 알고 기다린다**.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — **fs 11 / lh 16**(비 1.4545)이라
 * 145% 환산비가 **1.003** 이다. 잘리지는 않지만(1 위다) 한글(Noto Sans KR)의 자연
 * 줄상자 1.3 보다 훨씬 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다. 배율로는 **112%
 * 어름부터** 1.3 아래로 내려간다(16 / (11 × 1.12) = 1.299).
 *
 * ★두 갈래가 같은 값이다 — 폭도 글자도 같기 때문이다★ 화면은 한도를 다 채웠는지로
 * 색만 가른다(`recursiveCycleNote` 차분한 색 · `recursiveCycleDoneNote` 흐린 색 —
 * 「반복 ON」으로 읽히지 않게 가른 것이다). **같은 삼항의 두 갈래**라 자리·폭이
 * 한 곳이므로 값을 하나로 든다 — 한쪽만 키우면 같은 줄이 상태에 따라 다른 높이로
 * 그려진다(`SCHEDULED_DCA_GATE_LINE_HEIGHT` 가 먼저 쓴 꼴 그대로다).
 *
 * ★안쪽 폭을 소스로 계산했다 — 312px★ 360dp 기기에서 360 − `itemCard`
 * marginHorizontal(`Spacing.lg` = 12)×2 − `itemCard` paddingHorizontal 12×2 다.
 * 이 `<Text>` 는 **`itemCard` 직속**이고 상자가 안 씌워져 있다(JSX 조상을 파서로
 * 훑어 확인했다 — `app/(tabs)/scheduled.tsx:956` 이 유일한 조상 `<View>` 다).
 *
 * ★한 줄뿐인 회가 없다 — 그래서 고칠 결함이 있다★ 판정 함수를 **실제로 불러** 받은
 * 여섯 글귀를 `.ai-team/measure-wrap-lines.py` 로 쟀다(312px · fs 11) ::
 *   · 「✓ 반복매매 3회를 다 채웠습니다 — …」(38자) **115%부터 2줄**
 *   · 「✓ 반복매매 100회를 다 채웠습니다 — …」(40자) **100%에서 이미 2줄**
 *   · 「↻ 반복매매 재진입 누적 4회 — …」(37자) **115%부터 2줄**
 *   · 「↻ 반복매매 3회 중 1회 끝 — …」(30자) **145%부터 2줄**
 * 145% 에서는 **여섯이 전부 2줄**이다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`scheduledRecursiveCycleLineHeight.test.ts`).
 */
export const SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT = 16;

export default SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT;
