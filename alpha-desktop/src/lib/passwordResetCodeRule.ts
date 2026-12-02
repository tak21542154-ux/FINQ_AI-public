/**
 * passwordResetCodeRule.ts — PC 「비밀번호 재설정」 › 이메일② 「재설정 코드」 칸의 규칙 (순수)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-03 · 추측 0건)★
 *
 * ⑴ ★이 칸의 앞문은 ‹비었는가› 하나였다★ `PasswordResetModal.tsx:304`
 *       if (!code.trim()) { setError('이메일로 받은 코드를 입력해주세요.'); return }
 *   그 뒤 `confirmPasswordReset(email, code.trim(), newPassword)` 로 ★그대로 나간다★.
 *   칸에는 `maxLength` 가 ★없고★ 숫자만 남기는 손질도 ★0줄★ 이다(`onChange` 가
 *   `setCode(e.target.value)` 하나다) — 「12」·「12345」·「1234567」·「코드123456」 이
 *   전부 서버로 갔다.
 *
 * ⑵ ★서버가 내는 코드는 언제나 ‹숫자 여섯 자› 다★ `password_reset.py:130`
 *       def _new_code() -> str: return f"{secrets.randbelow(1_000_000):06d}"
 *   즉 ⟪여섯 자 숫자가 아닌 값⟫ 은 ★맞을 수가 없다★. 그런데도 그 값이 서버에
 *   닿으면 해시 대조에서 떨어지고 —
 *       user.reset_attempts = (user.reset_attempts or 0) + 1   (`:302`)
 *   ★고객의 남은 기회 다섯 중 하나를 깎는다★(`MAX_RESET_ATTEMPTS = 5` · `:86`).
 *   다섯이 차면 429 「재설정 시도 횟수를 초과했습니다. 코드를 다시 요청해주세요.」
 *   (`:288`·`:305`)가 되고, ★그 카운터는 새 코드를 요청할 때까지 0으로 돌아가지
 *   않는다★(`:246` 이 발급 때만 0으로 둔다). 코드 수명은 15분이다
 *   (`RESET_CODE_TTL_MINUTES = 15` · `:85`).
 *
 * ⑶ ★바로 옆 「휴대폰」 탭은 진작부터 여섯 자를 세고 있었다 — 이 칸만 0번 셌다★
 *       휴대폰② : 라벨 「인증번호 (6자리)」 · `maxLength={6}` ·
 *                 `onChange` 가 `replace(/\D/g, '')` · 앞문 `smsCode.trim().length !== 6` ·
 *                 칸 밑에 ★수명·잠금을 적는 줄★ 이 있다(「인증번호는 5분간 유효합니다. …」)
 *       이메일② : 라벨 「재설정 코드」 · `maxLength` 없음 · 손질 0줄 · 앞문 ‹비었는가› 하나 ·
 *                 ★수명·기회를 적는 줄 0곳★
 *   폰 앱도 휴대폰 갈래는 센다(`passwordResetForm.SMS_CODE_LEN`) — 이메일 갈래만
 *   `!code.trim()` 이다(`passwordResetForm.resetConfirmFault`). ★남은 자리가 둘이고
 *   이 조각은 PC 를 집는다★(폰은 BACKLOG 에 남긴다).
 *
 * ★새 잣대를 짓지 않았다★ `6`·`5`·`15` 셋 다 위 백엔드 상수에서 왔고, 문장은
 * 형제 탭이 이미 고객에게 보내는 글자를 그 자리에 맞게 쓴 것이다 — 시험이
 * `PasswordResetModal.tsx` 원문에서 그 글자를 직접 읽어 견준다.
 *
 * ★enumeration 방지는 한 줄도 안 건드린다★ 막는 것은 ⟪서버가 맞다고 할 수조차 없는
 * 꼴⟫ 뿐이다. ⟪이 코드가 맞는가⟫·⟪이 주소가 등록돼 있는가⟫ 는 이 한 벌이 모르고,
 * 모르면 말하지 않는다(§178).
 */

/** 서버가 발급하는 코드의 자릿수 — `password_reset.py:130` `_new_code` 의 `:06d`. */
export const RESET_CODE_LEN = 6

/** 다섯 번 틀리면 잠긴다 — `password_reset.py:86` `MAX_RESET_ATTEMPTS`. */
export const RESET_CODE_MAX_ATTEMPTS = 5

/** 이메일 코드 수명(분) — `password_reset.py:85` `RESET_CODE_TTL_MINUTES`. */
export const RESET_CODE_TTL_MINUTES = 15

/**
 * 비워 둔 회의 문장 — ★종전 글자 그대로다★(`PasswordResetModal.tsx:305`).
 * 폰 `passwordResetForm.RESET_CODE_FAULT` 도 같은 글자다 — 한 글자도 안 바꿨다.
 */
export const RESET_CODE_BLANK_FAULT = '이메일로 받은 코드를 입력해주세요.'

/**
 * 꼴이 어긋난 회의 한 줄.
 *
 * ★새 어휘가 아니다★ 형제 「휴대폰」 탭이 같은 자리에서 이미 보내는 글자가
 * 「SMS로 받은 인증번호 6자리를 입력해주세요.」 이고, 이 탭이 비운 회에 보내는 글자가
 * 「이메일로 받은 코드를 입력해주세요.」 다. 이 문장은 그 둘이 겹치는 자리에
 * ★형제의 「6자리」 를 그대로 끼운 것★ 이다 — 이 탭이 말할 수 있는 참인 말이다.
 */
export const RESET_CODE_SHAPE_NOTICE =
  `이메일로 받은 코드 ${RESET_CODE_LEN}자리를 입력해주세요.`

/**
 * 칸 밑에 늘 서 있는 줄 — ★수명과 남은 기회★.
 *
 * ★형제 탭이 이미 적는 줄의 이 탭 몫이다★ 휴대폰② 는 「인증번호는 5분간
 * 유효합니다. 5회 실패 시 15분간 잠깁니다.」 를 적는데, 이메일② 는 ★0글자★ 였다.
 * 두 숫자는 백엔드 상수고, 뒷말은 ★시간 잠금을 지어내지 않는다★ — 이메일 갈래에
 * 시계 잠금은 없고(`phone_reset_locked_until` 은 휴대폰 전용) 서버가 그 회에
 * 실제로 내는 말이 「… 코드를 다시 요청해주세요.」(`:289`·`:306`)다.
 */
export const RESET_CODE_TTL_NOTE =
  `코드는 ${RESET_CODE_TTL_MINUTES}분간 유효합니다. ` +
  `${RESET_CODE_MAX_ATTEMPTS}회 실패 시 코드를 다시 요청해야 합니다.`

/** 서버가 맞다고 할 수 있는 꼴인가 — 숫자 여섯 자. */
export function resetCodeLooksIssued(code: string): boolean {
  const v = code.trim()
  if (v.length !== RESET_CODE_LEN) return false
  // ★숫자만이다 — `:06d` 가 내는 것은 ASCII 숫자 여섯 자다★ `Number.isInteger` 류로
  //   세면 전각 숫자(`１２３４５６`)·공백·부호가 섞여 들어 서버에서 떨어진다.
  for (const ch of v) {
    if (ch < '0' || ch > '9') return false
  }
  return true
}

/**
 * 코드 칸 아래에 ★누르기 전에★ 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★비워 둔 회는 `null` 이다★ 단계가 막 넘어온 순간엔 칸이 비어 있다 — 거기에
 * 빨간 줄을 세우면 아직 아무것도 안 한 고객에게 틀렸다고 말하는 것이 된다.
 * 그 회는 누른 뒤 `RESET_CODE_BLANK_FAULT`(종전 토스트) 의 몫이다.
 *
 * ★치는 도중의 회도 말한다★ 다섯 자까지는 아직 「덜 적은」 회지만, 그 줄이
 * 서 있는 것과 [비밀번호 재설정] 이 잠겨 있는 것이 ★기회를 깎지 않는 유일한 길★
 * 이다(잠금이 풀린 채 엔터가 들어가면 그 회에 하나가 깎인다).
 */
export function passwordResetCodeFieldNotice(code: string): string | null {
  const v = code.trim()
  if (v.length === 0) return null // 비워 둔 회 — 종전 문장의 몫이다
  if (resetCodeLooksIssued(v)) return null
  return RESET_CODE_SHAPE_NOTICE
}

/**
 * [비밀번호 재설정](이메일②) 을 눌렀을 때 막을 것 — 막을 것이 없으면 `null`.
 *
 * ★단추를 잠그는 것만으로 두지 않는다★ 엔터·자동완성으로 잠금이 풀리는 길이
 * 늘어도 ★말없이 서버로 나가 기회를 깎지 않는다★. 글자는 칸 아래 줄과
 * ★같은 하나★ 다. 비운 회의 글자는 ★종전 그대로★ 다.
 */
export function passwordResetCodeFault(code: string): string | null {
  if (code.trim().length === 0) return RESET_CODE_BLANK_FAULT
  return passwordResetCodeFieldNotice(code)
}

// ─────────────────────────────────────────────────────────────────────────────
// 휴대폰② 「인증번호 (6자리)」 칸 — 2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ
//
// ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
//
// ⑴ ★이 창이 기본으로 여는 탭이 「휴대폰」 이다★ `PasswordResetModal.tsx`
//    `useState<Method>('phone')` 이고 그 위 주석이 까닭을 적어 둔다 — 「무료체험
//    가입은 이메일이 '선택'이라 대부분 이메일 코드를 못 받는다 → 폰이 기본」.
//    즉 비밀번호를 잊은 고객이 ★가장 많이 지나는 길★ 이 휴대폰② 다.
//
// ⑵ ★그 탭의 확정 화면에서 세 칸 중 둘은 누르기 전에 말하고 이 칸만 0곳이었다★
//    새 비밀번호·확인 두 칸은 `lib/passwordResetNewPwRule` 의 두 줄을 칸 아래에
//    세운다(조각 ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ ㊂). 인증번호 칸은 ★칸 아래 줄 0곳★ 이고
//    [비밀번호 재설정] 도 `submitButton('비밀번호 재설정')` ★인자 없이★ 였다 —
//    바로 옆 이메일② 는 `codeFieldNotice !== null` 로 잠긴다. ★같은 창의 같은
//    이름의 단추가 탭에 따라 다르게 굴었다.★
//
// ⑶ ★말하는 때는 누른 뒤 하나였고 그 상자는 어느 칸인지 가리키지 않았다★
//    `handlePhoneConfirm` 의 `if (smsCode.trim().length !== 6)` 가
//    「SMS로 받은 인증번호 6자리를 입력해주세요.」 를 `error` 상자에 넣는데,
//    그 상자(`errorBox`)는 ★새 비밀번호 두 칸보다 아래★ 에 선다. 그래서 다섯 자만
//    친 고객은 ⟪새 비밀번호를 두 번 치고 → 누르고 → 두 칸 아래의 상자를 읽고 →
//    위로 올라가 어느 칸인지 찾는⟫ 길을 걸었다.
//
// ⑷ ★자릿수 `6` 과 그 문장이 이 창에 손으로 박혀 있었다★ 라벨 「인증번호 (6자리)」 ·
//    `maxLength={6}` · 앞문의 `!== 6` 셋이 따로였고, 바로 아래 이메일② 는 이미
//    이 한 벌의 `RESET_CODE_LEN` 을 본다.
//
// ★답은 0건 바뀐다★ 아래 `passwordResetSmsCodeFault` 가 내는 답은 종전 앞문과
// ★모든 값에서 같다★ — 서버가 내는 SMS 인증번호도 숫자 여섯 자이기 때문이다
// (`password_reset.py` 가 이메일 코드와 같은 `_new_code()` 를 쓴다). 칸이
// `replace(/\D/g, '')` 로 손질되므로 ⟪길이 6 이지만 숫자가 아닌 값⟫ 은 이 칸에
// 애초에 담기지 않는다 — 그래서 ★새로 막히는 재설정은 0건★ 이다.
//
// ★시계 잠금은 이 갈래에만 있다 — 그래도 이 줄은 그 말을 하지 않는다(§178)★
// 휴대폰 갈래는 다섯이 차면 `phone_reset_locked_until` 로 15분 잠긴다
// (`PHONE_LOCK_MINUTES = 15`). 그 사실은 ★칸 밑에 늘 서 있는 줄★ 이 이미 적는다
// (「인증번호는 5분간 유효합니다. 5회 실패 시 15분간 잠깁니다.」) — 이 줄은
// ⟪지금 적은 값의 꼴⟫ 만 말하고 같은 말을 두 번 하지 않는다.

/**
 * 휴대폰② 가 종전에 쓰던 그 문장 — ★한 글자도 안 바꿨다★
 * (`PasswordResetModal.tsx` `handlePhoneConfirm` 의 `setError` 본문).
 *
 * 이 갈래는 ⟪비운 회⟫ 와 ⟪덜 적은 회⟫ 를 ★한 문장으로★ 말해 왔다
 * (앞문이 `length !== 6` 하나였다) — 그 꼴을 그대로 둔다.
 */
export const SMS_CODE_FAULT = `SMS로 받은 인증번호 ${RESET_CODE_LEN}자리를 입력해주세요.`

/**
 * 인증번호 칸 아래에 ★누르기 전에★ 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★비워 둔 회는 `null` 이다★ 단계가 막 넘어온 순간엔 칸이 비어 있다 — 형제
 * 이메일② `passwordResetCodeFieldNotice` 와 ★같은 까닭·같은 답★ 이다.
 */
export function passwordResetSmsCodeFieldNotice(code: string): string | null {
  const v = code.trim()
  if (v.length === 0) return null // 비워 둔 회 — 누른 뒤 `SMS_CODE_FAULT` 의 몫이다
  if (resetCodeLooksIssued(v)) return null
  return SMS_CODE_FAULT
}

/**
 * [비밀번호 재설정](휴대폰②) 을 눌렀을 때 막을 것 — 막을 것이 없으면 `null`.
 *
 * ★단추를 잠그는 것만으로 두지 않는다★ 엔터·자동완성으로 잠금이 풀려도 종전과
 * ★같은 글자★ 로 막는다. 비운 회의 답도 종전 그대로다.
 */
export function passwordResetSmsCodeFault(code: string): string | null {
  if (!resetCodeLooksIssued(code)) return SMS_CODE_FAULT
  return null
}
