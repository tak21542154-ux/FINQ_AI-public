/**
 * ★폰에 마지막까지 남아 있던 ⟪맨 literal lineHeight⟫ 셋 — 글리프 한 자가 서는 자리★
 *
 * ★왜 이 셋만 따로 있나★ BACKLOG(P00 `ᵈʳᵛ-ᵉᵐᵖᵗʸˡʰ²⁹⁵`)는 이 셋을 ⟪못 가른다⟫ 로
 * 빼 두었다 — 「한 글자·짧은 글자를 가깝게 붙이려고 처음부터 좁게 잡은 값이라
 * 글리프의 실제 잉크가 그 안에 드는지는 ★자연 줄상자로 못 가른다★」. 맞는 말이다:
 * 이 셋은 글귀가 아니라 ★글자 하나★ 라 ⑴ 늘 한 줄이고 ⑵ 줄 수가 폭으로 안 변하고
 * ⑶ 밑수(lh/fs)가 1.07~1.15 로 처음부터 자연 줄상자 아래다. 그래서 이 시리즈가
 * 열세 회 써 온 두 잣대(밑수·줄 수)가 ★둘 다 답을 못 낸다★.
 *
 * ★그래서 잣대를 바꿔 쟀다 — ⟪글리프가 실제로 칠하는 잉크⟫ 다★
 * 하네스 `_measure_moblh3.cjs`(오프스크린 Chromium · canvas `TextMetrics` 의
 * `actualBoundingBoxAscent`/`Descent`). 줄상자 안 베이스라인은 반 leading 규칙
 * 그대로 `(L − (A+D))/2 + A` 로 놓고, 잉크가 그 상자 위·아래로 나간 양을 쟀다.
 * 글자 셋 × 배율 여섯(100·115·130·145·160·200%) × 전/후 = ★36행★.
 *
 * ★잰 값 — ⟪제외해 둔 근거가 틀렸다★ 셋 다 ⟪아래쪽⟫ 이 잘려 있었다 ::
 *   `marketplaceStar`  '★' fs 26 / lh 30 :: 130% **−3px** · 145% −5 · 160% −7.5 · 200% −12.5
 *   `headerLogoAlpha`  'α' fs 30 / lh 32 :: 145% **−2px** · 160% −4 · 200% −10
 *   `loginLogoAlpha`   'α' fs 88 / lh 96 :: 145% **−7px** · 160% −12.5 · 200% −27
 * ★별점의 ★ 는 130% 에서 이미 잘린다★ — 안드로이드 「글꼴 크기」 를 한 칸만 올려도
 * 닿는 자리다. `scaledLineHeight` 를 끼운 꼴로 같은 하네스를 돌리니 ★잘림 0행★ 이다.
 *
 * ★왜 ⟪한 벌⟫ 에 셋을 같이 두나 — 이 시리즈의 ⑸ 를 어기는 것이 아니다★
 * ⑸ 는 「한 벌은 화면마다 따로」 인데, 그 까닭은 ⟪폭이 줄 수를 정하기⟫ 때문이다
 * (같은 이름의 `disclaimerText` 가 288·312 로 갈렸다). 이 셋은 ★글자 하나★ 라
 * 폭이 아무것도 정하지 않는다 — 갈라 둘 값이 0개이고, 근거도 ★한 번의 측정★ 이다.
 *
 * ★값은 종전 그대로다★ 100% 에서는 `scaledLineHeight` 가 ⟪적어 둔 값을 그대로⟫
 * 돌려주므로(`scaledLineHeight.ts:26`) 기본 글씨의 그림은 ★한 픽셀도 안 바뀐다★.
 *
 * ★모르면 종전 값을 쓴다(§178)★ 배율을 못 읽은 회(`undefined`·`NaN`)·1 이하인 회는
 * 적어 둔 값 그대로다 — 그 한 벌이 이미 그렇게 판정한다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`glyphInkLineHeights.test.ts`).
 */
export const GLYPH_INK_LINE_HEIGHTS = {
  /** `src/ui/TopHeader.tsx` 왼쪽 'α' 로고 — fs 30 / italic 700. */
  headerLogoAlpha: 32,
  /** `app/login.tsx` 가운데 'α' 로고 — fs 88 / italic bold. */
  loginLogoAlpha: 96,
  /** `app/marketplace-detail.tsx` 「템플릿 별점」 의 누르는 '★' 다섯 — fs 26. */
  marketplaceStar: 30,
} as const;

export default GLYPH_INK_LINE_HEIGHTS;
