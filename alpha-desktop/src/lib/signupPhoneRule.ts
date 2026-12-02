/**
 * signupPhoneRule.ts — PC 「무료체험 가입」 창의 연락처 칸 앞문 (순수)
 *   (2026-10-03 · 조각 `ᵈʳᵛ-ˢᵘᵖʰᵈᵍᵗ` ㊂ — 폰을 고친 조각이 「세어 보라」고 가리킨 사본)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 * 이 창의 번호 앞문은 한 줄이었고, ★숫자를 0번 셌다★ ::
 *
 *     if (!phone.trim()) { setError('연락처를 입력해주세요.'); return }
 *
 * 폰 쪽(`alpha-mobile/app/signup.tsx`)은 적어도 숫자 한 글자는 요구했는데
 * (`!phone.replace(/\D/g,'')`), ★PC 는 그보다도 느슨했다★ — 칸이
 * `[^0-9-]` 를 털어 내므로(`TrialSignupModal.tsx` onChange) 「-」 한 글자만 적어도
 * `trim()` 이 참이 되어 [가입하기] 가 그대로 지나갔다. 「010」·「0」·「010-123」 도
 * 전부 통과했다(시험이 그 다섯을 센다).
 *
 * ★서버도 안 걸러 준다 — 가입 경로의 번호 검사는 「숫자 한 글자」 다★
 * `alpha-backend/app/api/routes/auth.py` `_trial_signup_core` ::
 *     if not re.sub(r"\D", "", data.phone or ""):   # ← 가입의 번호 검사 전부
 *     …
 *     TrialRegistration(phone=phone_norm)           # ← 턴 그 값을 그대로 저장
 * 한 벌 `enforce_phone` 을 부르는 곳은 홈페이지·웹 신청서 둘뿐이고
 * (`trial.py` · `consult.py`) ★이 경로에서 0건★ 이다.
 *
 * ★그 뒤 고객이 잃는 것 — 복구 경로가 0개가 된다★ SMS 재설정
 * (`POST /api/auth/password/reset-by-phone/request`)은 적어 낸 번호가 ★9자리 미만이면
 * 아예 안 들어가고★(`password_reset.py` — `len(phone_in) >= 9`), 들어가도 저장된 그
 * 토막 번호로는 ★SMS 가 닿을 데가 없다★. 이 창은 이메일을 ★아예 묻지 않으므로★
 * (`trialSignup` 에 `email` 칸이 0개다 — 서버가 `services/placeholder_email` 로
 * 자리채움 주소를 박는다) 그 고객에게 남는 문은 ★0개★ 다.
 * ⟪가입 때 한 번 덜 적은 것⟫ 이 계정을 영구히 잠근다.
 *
 * ★새 자릿수·새 문장을 만들지 않았다★ 자릿수는 이 창이 ★바로 옆 버튼에 이미 쓰던★
 * 그 10이고(종전에는 JSX 안에 숫자로 박혀 있었다 — 이제 이 한 벌이 쥔다), 그 값과
 * 문장은 서버 `POST /api/auth/phone-verify/request` 가 내는 것 그대로다 ::
 *     if len(phone) < 10:
 *         raise HTTPException(status_code=400, detail="올바른 휴대폰 번호를 입력하세요.")
 * 어긋남 시험이 백엔드 소스를 읽어 견주므로 한쪽만 바뀌면 깨진다.
 *
 * ★새로 막히는 번호는 «인증번호조차 받을 수 없는 번호» 뿐이다★ 10자리 이상은 종전과
 * 한 글자도 다르지 않게 지나간다(011·016 같은 옛 번호도 그대로다 — 자릿수만 본다).
 * 빈 칸의 몫도 ★종전 글자 그대로★ 다.
 */

/**
 * 이 자릿수 미만이면 ★인증번호조차 받을 수 없다★ — 서버 `auth.py`
 * `phone-verify/request` 의 `if len(phone) < 10` 이 그 문이다.
 * 폰 쪽 한 벌은 `alpha-mobile/src/lib/phoneVerifyView.PHONE_VERIFY_MIN_DIGITS` 다.
 */
export const SIGNUP_PHONE_MIN_DIGITS = 10

/** 서버 `auth.py` `phone-verify/request` 의 400 `detail` 그대로. */
export const SIGNUP_PHONE_SHORT_NOTICE = '올바른 휴대폰 번호를 입력하세요.'

/**
 * 비워 둔 회의 문장 — ★종전 글자 그대로다★(`TrialSignupModal.tsx` 의 그 토스트).
 * 폰과 글자가 다르지만(폰은 「휴대폰 번호를 입력하세요.」) ★여기서 바꾸지 않는다★ —
 * 라벨이 서로 다르기 때문이다(PC 는 「연락처 (본인인증)」). 통일은 사람이 정할 몫이다.
 */
export const SIGNUP_PHONE_BLANK_FAULT = '연락처를 입력해주세요.'

/** 적어 낸 값에서 숫자만. 하이픈·공백은 번호가 아니다. */
export function signupPhoneDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '')
}

/**
 * 이 값으로 ★인증번호를 받을 수 있는가★ — 바로 옆 [인증번호 받기] 와 같은 답을 낸다.
 * 빈 값은 여기서 `false` 다(빈 칸의 말은 종전 문장이 따로 한다 — `signupPhoneFault`).
 */
export function signupPhoneOk(value: string | null | undefined): boolean {
  return signupPhoneDigits(value).length >= SIGNUP_PHONE_MIN_DIGITS
}

/**
 * 번호 칸 ★아래★ 에 적을 한 줄. 적을 말이 없으면 `null`(=0픽셀).
 *
 * ★창을 막 연 회는 한 글자도 없다★ 아무것도 안 했는데 틀렸다고 말하지 않는다 —
 * 그 회는 누른 뒤 `SIGNUP_PHONE_BLANK_FAULT`(종전 토스트) 의 몫이다.
 * ★모자란 회에만 말한다 — 그리고 그것이 바로 옆 버튼이 잠긴 까닭이다★
 * 1~9자리는 [인증번호 받기] 가 잠긴 구간과 ★정확히 같다★. 종전에는 그 버튼이 잠긴
 * 까닭을 말하는 자리가 ★0곳★ 이었고, 고객은 잠긴 버튼을 둔 채 [가입하기] 로 내려갔다.
 */
export function signupPhoneFieldNotice(value: string | null | undefined): string | null {
  const digits = signupPhoneDigits(value)
  if (digits.length === 0) return null
  if (digits.length >= SIGNUP_PHONE_MIN_DIGITS) return null
  return SIGNUP_PHONE_SHORT_NOTICE
}

/**
 * [가입하기] 앞문이 한 번 더 보는 자리 — 막을 말이 없으면 `null`.
 *
 * ★칸 아래 줄만으로 두지 않는다★ 그 줄을 읽지 않고 누르는 길이 있고(엔터·자동완성·
 * 큰글씨에서 잘린 창), 말없이 서버로 나가면 ★그 번호가 계정에 박힌다★.
 * 글자는 칸 아래 줄과 ★같은 하나★ 다.
 */
export function signupPhoneFault(value: string | null | undefined): string | null {
  if (signupPhoneDigits(value).length === 0) return SIGNUP_PHONE_BLANK_FAULT
  return signupPhoneFieldNotice(value)
}
