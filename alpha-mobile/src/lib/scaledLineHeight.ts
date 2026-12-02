/**
 * ★큰글씨를 쓰는 고객의 줄간격★
 *
 * React Native 의 `Text` 는 `fontSize` 를 **시스템 글씨 배율(fontScale)로 곱해서**
 * 그리지만, `StyleSheet` 에 적은 `lineHeight` 는 **곱하지 않는다**. 그래서 배율을
 * 올린 고객 화면에서는 글자만 커지고 줄 높이는 그대로라 줄과 줄이 붙고, 배율이
 * 조금만 더 높으면 글자가 줄 상자 밖으로 나가 **위아래가 잘린다**.
 *
 * 보기 :: `fontSize: 13 · lineHeight: 20`(비 1.54) 을 145% 로 보면
 *   글자는 18.85 로 커지는데 줄 높이는 20 그대로 — 비가 **1.06** 으로 떨어진다.
 *   한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘으므로 1.06 은
 *   줄상자보다 좁다.
 *
 * 그래서 화면이 적어 둔 줄 높이를 **글씨 배율만큼 같이 키운다** — 비(1.54)가
 * 배율과 무관하게 지켜진다.
 *
 * ★모르는 것을 말하지 않는다(§178)★
 * · 배율을 못 읽은 회(수가 아니거나 0 이하)에는 **적어 둔 값을 그대로** 돌려준다.
 *   모르는 채 키우는 것이 더 나쁜 거짓이다.
 * · 배율이 1 아래인 회(작은 글씨)에는 **한 픽셀도 안 줄인다** — 그쪽은 줄이 오히려
 *   넉넉해지므로 고칠 결함이 없다. 없던 문제를 만들지 않는다.
 * · 줄 높이 자체가 수가 아니면 그대로 돌려준다.
 */
export function scaledLineHeight(baseLineHeight: number, fontScale: number | undefined | null): number {
  if (typeof baseLineHeight !== 'number' || !Number.isFinite(baseLineHeight)) return baseLineHeight;
  if (typeof fontScale !== 'number' || !Number.isFinite(fontScale) || fontScale <= 1) return baseLineHeight;
  return Math.round(baseLineHeight * fontScale);
}

export default scaledLineHeight;
