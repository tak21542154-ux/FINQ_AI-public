/**
 * passwordResetPhoneRule.ts — PC 「비밀번호 재설정」 › ★휴대폰 탭★ 의 번호 규칙 (순수)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-03 · 추측 0건)★
 * ⑴ ★이 창의 ‹기본› 탭이 바로 이 탭이다★ `PasswordResetModal.tsx` 는
 *   `useState<Method>('phone')` 로 열린다 — 머리주석이 적어 둔 그 까닭대로
 *   「무료체험 가입은 이메일이 '선택'이라 대부분 이메일 코드를 못 받는다 → 폰이 기본」.
 *   즉 비밀번호를 잊은 고객이 ★가장 먼저 보는 칸★ 이 이 번호 칸이다.
 * ⑵ ★그런데 누르기 전에 말해 주는 자리가 ★0곳★ 이었다★ 번호 칸 아래는 비어 있고
 *   [인증번호 받기] 는 ★언제나 눌리는 모양★ 이었다(`submitButton('인증번호 받기')` —
 *   `blocked` 를 안 넘겼다). 바로 옆 「이메일」 탭은 2026-10-03(`c857fb0f8`)부터
 *   칸 아래 한 줄 + 단추 잠금을 ★둘 다★ 갖고 있다 — ★보조문만 갖고 기본문은 없었다.★
 * ⑶ ★눌렀을 때 듣는 말이 «자릿수» 가 아니라 «일치» 였다★ 종전 앞문은 인라인 한 줄
 *   `if (phone.replace(/\D/g, '').length < 9)` 였고(`PasswordResetModal.tsx:215`),
 *   그 회에 띄우는 글자가 「가입 시 입력한 휴대폰 번호를 정확히 입력해주세요.」 다.
 *   번호를 ★덜 적었을 뿐★ 인 고객이 그 말을 들으면 «내 계정은 다른 번호로 되어 있나»
 *   로 읽는다 — 그리고 이 탭은 enumeration 방지 때문에 ⟪맞았는지 틀렸는지⟫ 를
 *   ★영원히 말할 수 없는 탭★ 이다(`password_reset.py` `_GENERIC_PHONE_REQUEST_MESSAGE`
 *   — 찾든 못 찾든 같은 응답). 그래서 그 자리에서 돌아선 고객에게 남는 문은
 *   「이메일」 탭 하나인데, 무료체험 가입은 이메일이 선택이라 ★그 문이 없는 고객★ 이 있다.
 * ⑷ ★잣대가 두 벌이었다★ 숫자 `9` 가 이 창 JSX 안에 박혀 있었고, 폰에는 같은 값이
 *   이름을 갖고 있다(`alpha-mobile/src/lib/passwordResetForm.PHONE_MIN_DIGITS = 9`).
 *
 * ★자릿수는 9 다 — 10 이 아니다★ 가입 칸(`signupPhoneRule`)은 10 을 요구하지만
 * 그것은 ⟪SMS 인증번호를 받을 수 있는가⟫(`phone-verify/request`)의 문이고,
 * 이 창의 문은 ⟪서버가 재설정 요청을 들여다보는가⟫ 다 —
 * `password_reset.py` 의 두 라우트가 똑같이 `RESET_PHONE_MIN_DIGITS`(=9) 로 가른다
 * — 2026-10-16·10-17 에 두 라우트가 그 수에 ★이름★ 을 붙였다(값은 9 그대로다).
 * 여기에 10 을 들이면 ★가입 칸이 10 을 세기 전에 9자리로 박힌 옛 회원★, 즉
 * 이 창이 있어야 하는 바로 그 고객을 우리가 막는 것이 된다(§178).
 *
 * ★새 어휘 0글자★ 문장은 종전 그대로고(`PasswordResetModal.tsx:216` ·
 * 폰 `passwordResetForm.RESET_PHONE_FAULT` 와 ★같은 글자★), 자릿수는 백엔드 값이다.
 */

/**
 * 서버가 재설정 요청을 들여다보는 최소 자릿수.
 * ★백엔드에서 온 값이다★ `password_reset.py` ::
 *   `reset_by_phone_request`  — `_reset_phone_fault(username, data.phone)` 앞문
 *   `reset_by_phone_confirm`  — ★같은 앞문★ + `len(phone_in) >= RESET_PHONE_MIN_DIGITS`
 * ★두 라우트가 ⟪같은 한 벌⟫ 을 쓴다★ ②확인은 2026-10-17(`ᵈʳᵛ-ʳˢᵗᵖʰᶜᶠᵐ`)까지 그 문이
 * 0개여서, 꼴이 어긋난 번호가 ⟪자릿수⟫ 대신 「입력하신 정보 또는 인증번호가 올바르지
 * 않거나 만료되었습니다」 를 받았다 — 이 창이 ⑶ 에서 걱정한 그 오독이다.
 * 폰 형제(`passwordResetForm.PHONE_MIN_DIGITS`)와도 같은 값이다 — 시험이 셋을 견준다.
 */
export const RESET_PHONE_MIN_DIGITS = 9

/**
 * 번호가 모자란 회의 문장 — ★종전 글자 그대로다★
 * (`PasswordResetModal.tsx:216` · 폰 `passwordResetForm.RESET_PHONE_FAULT`).
 * 한 글자도 안 바꿨다 — 바뀌는 것은 ★언제 읽히는가★ 다(누른 뒤 → 치는 동안).
 */
export const RESET_PHONE_FAULT = '가입 시 입력한 휴대폰 번호를 정확히 입력해주세요.'

/** 하이픈·공백은 자릿수로 세지 않는다 — 서버 `_digits` 와 같은 눈이다. */
export function resetPhoneDigits(value: string): string {
  return (value || '').replace(/\D/g, '')
}

/**
 * 번호 칸 아래에 ★누르기 전에★ 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★비워 둔 회는 `null` 이다★ 창을 연 순간부터 빨간 줄이 서 있으면 고객이 아직
 * 아무것도 안 했는데 틀렸다고 말하는 것이 된다 — 「이메일」 탭과 같은 규약이고,
 * 그 회는 누른 뒤 앞문(`passwordResetPhoneFault`)의 몫이다.
 *
 * ★형식(011·016·02)은 보지 않는다★ 이 줄이 보는 것은 ★자릿수 하나★ 다.
 * 이 창은 ⟪그 번호가 이 계정의 번호인가⟫ 를 알 수 없고(enumeration 방지),
 * 모르는 것은 말하지 않는다(§178).
 */
export function passwordResetPhoneFieldNotice(value: string): string | null {
  const digits = resetPhoneDigits(value)
  if (digits.length === 0) return null // 비워 둔 회 — 앞문의 몫이다
  if (digits.length >= RESET_PHONE_MIN_DIGITS) return null
  return RESET_PHONE_FAULT
}

/**
 * [인증번호 받기] 를 눌렀을 때 막을 것 — 막을 것이 없으면 `null`.
 *
 * ★단추를 잠그는 것만으로 두지 않는다★ 엔터·자동완성으로 잠금이 풀리는 길이
 * 늘어도 ★말없이 서버로 나가지 않는다★. 글자는 칸 아래 줄과 ★같은 하나★ 다.
 *
 * ★아이디가 먼저다 — 종전 순서 그대로다★ (`handlePhoneRequest` · 폰
 * `phoneRequestFault` 와도 같은 순서). `idBlankNote` 는 이 창이 이미 쓰는
 * `loginIdInput.RESET_ID_BLANK_NOTE` 를 그대로 받는다 — 사본을 두지 않는다.
 */
export function passwordResetPhoneFault(
  username: string,
  phone: string,
  idBlankNote: string,
): string | null {
  if (!(username || '').trim()) return idBlankNote
  if (resetPhoneDigits(phone).length < RESET_PHONE_MIN_DIGITS) return RESET_PHONE_FAULT
  return null
}
