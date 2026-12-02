/**
 * ★「AI 포착」 목록 화면(`app/ai-picks.tsx`)의 ⟪추천 종목수 제한⟫ 안내 줄 높이★
 *
 * 이 줄은 조각 `ᵈʳᵛ-ᵖʰⁿʳᶜᵛˡⁱᵐ` 이 새로 세운 자리다 — `aiPickLimitCap().note` 가
 * 내는 한 문장으로, ★카드 몇 장이 왜 빠졌는지★ 를 말한다. 비면 안 그린다.
 *
 * ★`AI_PICKS_LIST_LINE_HEIGHTS` 에 넣지 않았다★ 그 파일이 스스로 적어 둔 규칙이다 —
 * 「근거가 다른 값을 한 이름에 묶으면 한쪽이 바뀔 때 다른 쪽이 조용히 끌려간다」.
 * 저쪽 셋은 배너(312px)·카드 안쪽(311px) 이고, 이 줄은 ★카드 밖 전폭★
 * (= 360 − `ScrollView` contentContainer padding `Spacing.lg` 12×2 = **336px**) 이다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 그래서 큰글씨 고객 화면에서는 비가 떨어진다 ::
 *   · `capNote` — fs 12(`FontSize.sm`) / lh 18 · 비 1.50 · 145% 환산비 **1.034**
 * 한글(Noto Sans KR) 자연 줄상자 1.3 에 못 미쳐 ★잘리지는 않고 붙는다★ —
 * 카드 근거(`reasonText`)와 같은 글자 크기·같은 수라 비가 같다.
 *
 * ★여러 줄이 되는가 — 글자 수로 센다(§178 · 픽셀로는 안 쟀다)★
 * 가장 짧은 갈래조차 ⑴ 어디에 있는 칸인지 ⑵ 몇 개를 뺐는지 ⑶ 되돌릴 길 셋을 담아
 * 60자를 넘는다. 336px · fs 12 에서 한 줄에 드는 한글은 약 28자다 ⟹ ★모든 배율에서
 * 여러 줄★ 이다. (문장은 `aiPickLimitCap` 의 것 그대로이고 지어내지 않았다.)
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다.
 */
export const AI_PICKS_CAP_NOTE_LINE_HEIGHTS = {
  capNote: 18,
} as const;

export default AI_PICKS_CAP_NOTE_LINE_HEIGHTS;
