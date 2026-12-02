/**
 * ★큰글씨를 쓰는 고객의 「휴대폰 번호」 한 줄★
 *
 * 가입 화면의 휴대폰 칸은 [인증번호 받기] 와 **한 줄**에 선다
 * (`signup.tsx` 의 `verifyRow`). 그런데 React Native 는 ::
 *   · `fontSize` 는 시스템 글씨 배율(fontScale)로 **곱해서** 그리지만
 *   · `padding`·`minWidth` 는 **안 곱한다**
 *   · `flexShrink` 기본값이 **0** 이라(웹은 1) 버튼은 **안 줄고** 입력칸만 준다
 * 그래서 배율을 올리면 버튼 글자가 커진 만큼 입력칸이 **일방적으로 깎인다**.
 *
 * ★쟀다(2026-10-01 · `_measure_phvbtn.cjs` · 추측 0건)★ 폭 360dp 에서 ::
 *   · 100% — 입력칸 속 193.8, 「010-1234-5678」 96.3 → 97.5 남음
 *   · 145% — 속 159.5, 필요 139.6 → **19.9 남음**(★아슬아슬하게 버틴다★)
 *   · 160% — 속 148.0, 필요 154.1 → **6.0 모자란다 — 고객이 제가 적은 번호를 못 본다**
 * 390·412·430dp 는 160% 에서도 버틴다(24.0·46.0·64.0 남음) — ★좁은 폰만의 일이다★.
 *
 * 그래서 «한 줄에 세우면 입력칸이 제 내용보다 좁아지는 회» 에만 버튼을
 * **아랫줄 전폭**으로 내린다(`stack`). 내리면 어느 폭·어느 배율에서도 남는다
 * (360dp·160% 에서 151.9 남음 — 쟀다).
 *
 * ★모르는 것을 말하지 않는다(§178)★ 폭이나 배율을 못 읽은 회에는 **종전 그대로**
 * `'row'` 를 돌려준다 — 모르는 채 화면 모양을 바꾸는 것이 더 나쁜 거짓이다.
 * 배율이 1 아래인 회도 손대지 않는다(그쪽은 오히려 넉넉하다 — 없던 문제를 만들지 않는다).
 */

/** 잰 값(2026-10-01 · `_measure_phvbtn.cjs`). 화면의 style 과 1:1 로 맞물린다. */
export const PHONE_VERIFY_ROW_METRICS = {
  /** `styles.container` paddingHorizontal(Spacing.lg=12) 양쪽 */
  containerPadding: 24,
  /** `styles.verifyRow` gap */
  rowGap: 8,
  /** `styles.input` paddingHorizontal(14) 양쪽 + borderWidth(1) 양쪽 */
  inputChrome: 30,
  /** `styles.verifyBtn` paddingHorizontal(14) 양쪽 */
  buttonChrome: 28,
  /** `styles.verifyBtn` minWidth — ★배율을 안 탄다★ */
  buttonMinWidth: 96,
  /** 「인증번호 받기」를 FontSize.sm(12) bold 로 그린 폭 — 종전 네 라벨 중 가장 넓다 */
  buttonLabelWidth: 76.2,
  /**
   * 「재발송 (60초 후 가능)」 를 같은 꼴로 그린 폭 — ★쟀다(2026-10-08 ·
   * `_measure_phvbtn_cd.cjs` · 추측 0건)★ 이제 ⟪가장 넓은 라벨⟫ 이고 종전보다
   * ★43.0px 넓다★(버튼 폭 104.2 → 147.2 @100%).
   *
   * ★이 칸이 왜 생겼는가★ 쿨다운 글자는 번호 칸을 그만큼 ⟪더⟫ 깎는다. 종전 76.2
   * 로 재면 ⟪한 줄로 버틴다⟫ 고 나오는데 실제로는 못 버티는 자리가 생긴다 — 쟀다 ::
   *   · 360dp @130% :: 칸 속 115.0 · 「010-1234-5678」 125.2 → ★10.2 모자란다★
   *   · 390dp @145% :: 속 127.2 · 필요 139.6 → ★12.4 모자란다★
   *   · 430dp @160% :: 속 149.3 · 필요 154.1 → ★4.8 모자란다★
   * ⟹ 그 회에 고객은 ★제가 적은 번호를 못 본다★. 그래서 쿨다운이 설 수 있는
   * 구간(`stage === 'sent'`)에는 ★이 폭으로 재서★ 버튼을 아랫줄로 내린다.
   */
  resendCountdownLabelWidth: 119.2,
  /** 「010-1234-5678」을 FontSize.md(14) 로 그린 폭 */
  phonePlaceholderWidth: 96.3,
} as const;

export type PhoneVerifyRowLayout = 'row' | 'stack';

/**
 * 한 줄에 섰을 때 입력칸 **속**에 남는 폭(px). 잰 식 그대로다.
 *
 * @param labelWidth 그 회에 버튼에 설 수 있는 ★가장 넓은 라벨★ 의 폭.
 *   안 주면 종전 그대로 「인증번호 받기」(76.2) 로 잰다 — ★종전 호출은 0줄 바뀜★.
 */
export function phoneVerifyInputInnerWidth(
  width: number,
  fontScale: number,
  labelWidth: number = PHONE_VERIFY_ROW_METRICS.buttonLabelWidth,
): number {
  const m = PHONE_VERIFY_ROW_METRICS;
  const label = Number.isFinite(labelWidth) ? labelWidth : m.buttonLabelWidth;
  return (
    width -
    m.containerPadding -
    m.rowGap -
    Math.max(m.buttonMinWidth, m.buttonChrome + label * fontScale) -
    m.inputChrome
  );
}

/** 그 배율에서 「010-1234-5678」이 차지하는 폭(px). */
export function phoneVerifyNeededWidth(fontScale: number): number {
  return PHONE_VERIFY_ROW_METRICS.phonePlaceholderWidth * fontScale;
}

/**
 * @param labelWidth 그 회에 설 수 있는 가장 넓은 라벨의 폭 — 쿨다운 글자가 설 수
 *   있는 구간에서는 `PHONE_VERIFY_ROW_METRICS.resendCountdownLabelWidth` 를 준다.
 *   안 주면 ★종전과 한 글자도 같다★.
 */
export function phoneVerifyRowLayout(
  width: number | undefined | null,
  fontScale: number | undefined | null,
  labelWidth: number = PHONE_VERIFY_ROW_METRICS.buttonLabelWidth,
): PhoneVerifyRowLayout {
  if (typeof width !== 'number' || !Number.isFinite(width) || width <= 0) return 'row';
  if (typeof fontScale !== 'number' || !Number.isFinite(fontScale) || fontScale <= 1) return 'row';
  return phoneVerifyInputInnerWidth(width, fontScale, labelWidth) <
    phoneVerifyNeededWidth(fontScale)
    ? 'stack'
    : 'row';
}

export default phoneVerifyRowLayout;
