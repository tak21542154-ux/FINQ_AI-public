/**
 * ★홈 탭 「AI 시황 한 줄」의 줄 높이 — 한 자리 한 벌★
 *
 * `app/(tabs)/index.tsx` 의 `styles.aiStripText` 다. 앱을 열면 처음 보는 화면에서,
 * **오늘 시장이 어떤지**를 말하는 자리가 여기 하나뿐이다 —
 * `api.getAiCommentary()`(`/api/ai/commentary`)의 `text` 를 `numberOfLines={2}` 로 싣는다.
 * 위쪽 2×2 액션 카드는 「시스템트레이딩 · 전략 등록·관리」처럼 **갈 곳의 이름만**
 * 적고, 아래 「전체 메뉴」는 접혀 있다. 즉 이 줄이 안 읽히면 홈 화면은 오늘 시장에
 * 대해 **한 글자도** 말하지 않는다(눌러 들어가야 비로소 읽는다).
 *
 * ★앞 조각이 근거를 적어 빼 둔 자리다★ `homeAssetNoteLineHeights` 머리주석이
 * 「같은 화면의 `licSub` 17 · `aiStripText` 19 는 **다른 상자**라 여기 없다 — 폭을
 * 따로 재야 한다」고 적어 두었다. `licSub` 는 `homeAlertSubLineHeight`(258px)로
 * 닫혔고, 남은 `aiStripText` 를 이 벌이 닫는다. 폭을 베끼지 않고 **따로 쟀다**.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리는 fs **12**(`FontSize.sm`) / lh **19** 라
 * 밑수가 **1.5833** 이다 — 이웃 `licSub` 의 1.5455 를 베끼지 않고 따로 셌다.
 *
 * ★★폭이 배율에 따라 «줄어든다» — 이 자리는 그래서 따로 재야 했다★★
 * `aiStrip` 은 `flexDirection: 'row'` 이고 왼쪽에 배지 `🤖`(`aiStripBadge` fontSize **18**)가
 * 선다. 그 배지는 `allowFontScaling` 을 **안 껐으므로** 글씨 배율로 같이 커지고,
 * `flex: 1` 인 글자 칸은 그만큼 **좁아진다** ::
 *     360dp − `contentContainerStyle` `padding`(`Spacing.md` **8**)×2 = 344
 *           − `aiStrip` `padding` **14**×2 = 316
 *           − `aiStrip` `borderLeftWidth` **3** (`borderRight` 는 0건) = 313
 *           − `gap` **10** (아이가 둘이라 틈은 하나다) = 303
 *           − 배지 실폭(아래 `HOME_AI_STRIP_BADGE_WIDTH`) = 아래 표
 * ★배지 폭은 실측이다(§178)★ `_measure_aistrip.cjs` 로 `🤖` 를 fontSize 18×배율에
 * 그려 재고, 대체 글꼴과 이모지 글꼴 중 **넓은 쪽**을 썼다 — 배지가 넓으면 글자 칸이
 * 좁아 줄이 더 생긴다. 다만 기기 이모지 글꼴(안드로이드 `Noto Color Emoji`)이
 * 실측에 쓴 글꼴과 다르면 이 폭이 몇 px 다를 수 있다 — 그래서 **줄 수를 이 값으로
 * 단정하지 않고** 한 줄에 드는 글자 수로만 남긴다(아래).
 *
 * ★★«언제부터 붙는가» — 두 잣대가 갈렸다. 밑수가 띠보다 «높아서»다★★
 *   ⓐ 비(1.3) 잣대   :: 100% 1.5833 · 115% **1.3768**(아직 1.3 위) ·
 *                       130% **1.2179**(아래) → ★130% 부터★
 *   ⓑ 실측 줄상자 잣대 :: 아래 `HOME_AI_STRIP_NATURAL_LINE_BOX` 가 17·20·22·25 다.
 *                       lh 19 는 100% 에 17 보다 넉넉하지만 **115% 의 20 보다 좁다**
 *                       → ★115% 부터★
 * ★두 잣대가 한 칸 갈린 까닭을 앞 회차가 이미 부등식으로 적어 두었다★
 * 둘이 만나는 띠는 «1.3 ≤ 밑수 < 1.495» 다(`marketplaceDetailLineHeight` — 밑수 1.4545).
 * 이 자리의 1.5833 은 그 띠보다 **높으므로** 비 잣대가 한 칸 늦는 쪽이다 —
 * 예측한 대로 나왔다. 시험이 그 부등식을 이 수로 다시 못 박는다.
 * ★«115% 부터 붙는다» 고 고객 화면 기준으로 단정하지 않았다★ 갈린 두 답 중 **이른
 * 쪽(115%)** 을 적고, 늦은 쪽도 지우지 않고 같이 남긴다(§178).
 *
 * ★★`numberOfLines={2}` 라서 «붙는» 데서 끝나지 않고 «잘린다»★★
 * 두 줄 상자의 높이는 2 × lh 로 **고정**(38px)인데 글자가 필요로 하는 높이는 배율과
 * 같이 커진다 :: 100% 34 · 115% **40** · 130% **44** · 145% **50**.
 * 즉 115% 부터 상자가 모자라 위아래가 잘린다(145% 에 **12px**). 고친 뒤의 상자는
 * 2 × `scaledLineHeight` = 38 · **44 · 50 · 56** 이라 네 배율 다 넉넉하다.
 * ★`numberOfLines={2}` 자체의 잘림(세 줄째가 안 보이는 것)은 이 벌의 결함이 아니다★
 * 이 벌이 고치는 것은 «보이는 두 줄이 읽히는가» 뿐이다.
 *
 * ★줄 수를 안 적었다 — 글귀를 서버가 짓는다(§178)★ `/api/ai/commentary` 의 `text` 는
 * 저장소에 정본이 **0건**이고 운영 DB 가 죽어(Neon 「quota exceeded」) 실제 값을 한 건도
 * 못 봤다. 지어낸 문장으로 「몇 줄이 된다」를 적지 않고 **자로만** 남긴다 — 한 줄에
 * 드는 한글은 `HOME_AI_STRIP_CHARS_PER_LINE` 이다(100% 25자 → 145% **15.38자**).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`homeAiStripLineHeight.test.ts`).
 */
export const HOME_AI_STRIP_LINE_HEIGHT = 19;

/** `aiStripText` 의 글자 크기 — `FontSize.sm` = 12. */
export const HOME_AI_STRIP_FONT_SIZE = 12;

/**
 * 배지 `🤖`(fontSize 18)의 실측 폭 — ★배율로 같이 커진다★
 * `_measure_aistrip.cjs` · 대체 글꼴과 이모지 글꼴 중 넓은 쪽.
 */
export const HOME_AI_STRIP_BADGE_WIDTH = {
  100: 24.72,
  115: 28.44,
  130: 32.14,
  145: 35.84,
} as const;

/**
 * `flex: 1` 글자 칸의 실제 폭 — 360dp 에서 303 − 배지 폭.
 * ★배율이 오르면 «좁아진다»★ 배지가 같이 커지기 때문이다.
 */
export const HOME_AI_STRIP_TEXT_WIDTH = {
  100: 278.28,
  115: 274.56,
  130: 270.86,
  145: 267.16,
} as const;

/**
 * 배율별 **자연 줄상자**(글꼴이 정하는 한 줄 높이) — `_measure_aistrip.cjs` 실측.
 * ★폭과 무관하다★ 앞 조각들이 277·279·287·310·336 에서 재도 17·20·22·25 였고,
 * 이 자리의 267~278 에서도 같았다 — 이 벌이 그 «폭과 무관하다» 의 네·다섯째 폭이다.
 */
export const HOME_AI_STRIP_NATURAL_LINE_BOX = {
  100: 17,
  115: 20,
  130: 22,
  145: 25,
} as const;

/** 한 줄에 드는 한글 글자 수 — 폭이 좁아지고 글자가 커져 양쪽에서 줄어든다. */
export const HOME_AI_STRIP_CHARS_PER_LINE = {
  100: 25,
  115: 20,
  130: 16.67,
  145: 15.38,
} as const;

export default HOME_AI_STRIP_LINE_HEIGHT;
