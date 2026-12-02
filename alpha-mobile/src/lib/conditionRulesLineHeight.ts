/**
 * ★조건검색 조건식 카드의 「무슨 조건인가」 줄의 줄 높이★
 *
 * 조건식 카드마다 이름 밑에 서는 규칙 요약 줄이다
 * (`app/condition-search.tsx` `styles.condRules` · 그리는 자리 **한 곳** ::
 * `{t.rules.map(ruleText).join('  ·  ')}`).
 *
 * ★왜 이 줄이 고객 가치가 큰가★ 이 줄이 **누르기 전에** 그 조건식이 무엇을 훑는지
 * 말하는 유일한 자리다(`ruleText` 머리주석 — 「조건을 모른 채 결과만 보면 추천으로
 * 읽힌다」). 뭉개져 안 읽히면 고객은 자기가 무슨 조건으로 잡은 종목인지 모른 채
 * 목록만 본다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리는 **fs 10(`FontSize.xxs`) / lh 16**
 * (비 1.60)이라 145% 환산비가 **1.103** 이다. 잘리지는 않지만(1 위다) 한글
 * (Noto Sans KR)의 자연 줄상자 1.3 보다 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다.
 * 배율로는 **124% 어름부터** 1.3 아래로 내려간다(16 / (10 × 1.24) = 1.290).
 *
 * ★안쪽 폭을 소스로 계산했다 — 318px★ 360dp 기기에서 ::
 *   360 − `ScrollView` `contentContainerStyle` 의 `padding: Spacing.lg`(12)×2 = **336**
 *   − `styles.condCard` 의 `padding: Spacing.md`(8)×2 = **320**
 *   − `styles.condCard` 의 `borderWidth: 1` ×2 = **318**
 * (336 이 아니다 — 이 줄은 카드 **안**에 있다.)
 *
 * ★그 줄이 실제로 여러 줄이 되는가 — 재 보니 갈렸다(§178)★
 * `.ai-team/measure-wrap-lines.py` 로 318px · fs 10 에서 쟀다 ::
 *
 * ⓐ **프리셋 다섯은 145% 에서도 전부 한 줄이다.** 가장 긴 것이
 *   `volume_surge_momentum`(「거래량 배수 ≥ 3  ·  등락률(%) ≥ 0  ·  등락률(%) ≤ 15」
 *   41자)로 145% 에서 **312.0px** — 폭 318px 의 **98%** 다. 즉 프리셋만 보는 고객에게
 *   이 결함은 **오늘 0건**이고, 다만 글꼴 실측이 기기 Regular 와 1~2% 다르면
 *   (`measure-wrap-lines.py` 「한계」) 그 한 줄이 두 줄로 넘어간다 — 그래서 「프리셋은
 *   안전하다」고 단언하지 않는다.
 *
 * ⓑ **「내 조건식」은 규칙을 열 개까지 담는다**(백엔드 `condition_engine.validate_rules`
 *   의 `len(rules) > 10`). 실제로 재 보면 ::
 *     · 규칙 4개(56자 「RSI < 30 · 모멘텀 0 상향돌파 · 볼린저 위치 < 0.05 ·
 *       거래량 배수 ≥ 2」) — **115% 부터 2줄**(145% 409.0px)
 *     · 규칙 4개(54자 · 프리셋5 복제 + RSI 한 줄) — **115% 부터 2줄**
 *     · 규칙 2개인데 이름이 긴 것(36자 「MACD 히스토그램 0 상향돌파 ·
 *       이동평균 이격 0 상향돌파」) — **145% 에서 2줄**(334.0px)
 *   즉 줄상자를 잃는 배율(124%)에서 이 줄은 **여러 줄이 되는 회가 실제로 있다**.
 *   조건식을 복제해 규칙을 보태 쓰는 것이 이 화면이 시키는 일이다(프리셋은 수정
 *   불가라 [복제]만 열린다 — `openEditor`).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`conditionRulesLineHeight.test.ts`).
 */
export const CONDITION_RULES_LINE_HEIGHT = 16;

export default CONDITION_RULES_LINE_HEIGHT;
