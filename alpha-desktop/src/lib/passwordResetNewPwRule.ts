/**
 * passwordResetNewPwRule.ts — PC 「비밀번호 재설정」 확정 단계
 * ★「새 비밀번호」·「새 비밀번호 확인」 두 칸★ 의 규칙 (순수)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-03 · 추측 0건)★
 *
 * ⑴ ★그 두 칸은 누르기 전에 한 글자도 말하지 않았다★ `PasswordResetModal.tsx`
 *   `newPasswordFields` 는 ⟪라벨 + 칸⟫ 둘뿐이고 ★칸 아래 줄이 0곳★ 이었다.
 *   판정은 누른 뒤에만 돌았다(`validateNewPassword`) —
 *       if (newPassword.length < 4)  setError('새 비밀번호는 4자 이상 입력해주세요.')
 *       if (newPassword !== confirmPw) setError('새 비밀번호가 서로 일치하지 않습니다.')
 *   그 상자(`errorBox`)는 ★두 칸보다 아래★ 에 있고 ★한 회에 한 줄만★ 말한다.
 *
 * ⑵ ★그래서 두 잘못이 겹친 고객은 두 번 눌러야 했다★ `validateNewPassword` 가
 *   길이에서 `return false` 하므로, 짧게 적고 확인 칸까지 어긋난 회는
 *   ⟪누름 → 「4자 이상」 → 고침 → 누름 → 「일치하지 않습니다」⟫ 다.
 *
 * ⑶ ★확인 칸의 오타는 눈에 보이지 않는다★ 두 칸 다 `type="password"` 이고
 *   평문 토글(`showPw`)은 ★켜야 보이는 것★ 이다 — 끈 채로 치면 ●●●●●● 둘을 눈으로
 *   견줄 길이 0곳이다. 이 창은 ★비밀번호를 잊어 들어온 고객★ 이 쓰는 창이다.
 *
 * ⑷ ★바로 옆 형제들은 진작부터 칸 아래에 적는다 — 이 두 칸만 0곳★
 *   · 이메일① 주소 칸 — `passwordResetEmailRule` (`emailFieldNotice`)
 *   · 이메일② 코드 칸 — `passwordResetCodeRule` (`codeFieldNotice`)
 *   · 가입 창 아이디·비밀번호 칸 — `signupCredentialRule`
 *     (`signupPasswordFieldNotice` · ★같은 4자★ · 같은 `text-loss` 한 줄)
 *
 * ★새 잣대를 짓지 않았다★ `4` 는 백엔드 `password_reset.py:87`
 * `MIN_PASSWORD_LENGTH` 고, 두 문장은 이 창이 ★이미 고객에게 보내는 글자 그대로★
 * 다(시험이 `PasswordResetModal.tsx` 원문에서 읽어 견준다 · 폰
 * `passwordResetForm.RESET_PASSWORD_SHORT`·`RESET_PASSWORD_MISMATCH` 와도 0글자
 * 다름). 순서도 종전과 같다(길이 → 일치).
 *
 * ★치는 도중을 꾸짖지 않는다★ 확인 칸이 ⟪아직 앞부분까지만 친 회⟫ 는 어긋난 것이
 * 아니라 ★덜 친 것★ 이다. 그 회에 붉은 줄을 세우면 두 칸을 또박또박 치는 고객이
 * 매 글자마다 「일치하지 않습니다」 를 읽는다 — 말할 수 있는 참인 말이 아니다(§178).
 *
 * ★서버로 가는 값은 한 글자도 안 바뀐다★ 비밀번호는 ★털지 않는다★ — 서버가
 * `len(new_password)` 로 세고 `strip()` 을 0회 하므로(`:277`·`:493`), 털어서 세면
 * 「    」 네 칸 비밀번호가 ★화면에서만★ 막힌다.
 */

/** 서버가 받는 최소 길이 — `password_reset.py:87` `MIN_PASSWORD_LENGTH`. */
export const RESET_PASSWORD_MIN_LENGTH = 4

/**
 * 짧은 회의 한 줄 — ★종전 글자 그대로★(`PasswordResetModal.tsx` `validateNewPassword`).
 * 폰 `passwordResetForm.RESET_PASSWORD_SHORT` 와도 0글자 다르다.
 */
export const RESET_PASSWORD_SHORT_NOTICE = '새 비밀번호는 4자 이상 입력해주세요.'

/**
 * 두 칸이 어긋난 회의 한 줄 — ★종전 글자 그대로★.
 * 폰 `passwordResetForm.RESET_PASSWORD_MISMATCH` 와도 0글자 다르다.
 */
export const RESET_PASSWORD_MISMATCH_NOTICE = '새 비밀번호가 서로 일치하지 않습니다.'

/** 서버가 세는 자리 그대로 — ★털지 않는다★(`len(new_password)`). */
export function resetPasswordLength(value: string | null | undefined): number {
  return (value ?? '').length
}

/** 이 비밀번호로 재설정이 되는가 — 종전 앞문(`newPassword.length < 4`)과 같은 답. */
export function resetPasswordLongEnough(value: string | null | undefined): boolean {
  return resetPasswordLength(value) >= RESET_PASSWORD_MIN_LENGTH
}

/**
 * 「새 비밀번호」 칸 ★아래★ 에 적을 한 줄. 적을 말이 없으면 `null`(=0픽셀).
 *
 * ★단계가 막 넘어온 회·비운 회는 한 글자도 없다★ 아직 아무것도 안 한 고객에게
 * 틀렸다고 말하는 것은 §178 위반이다 — 그 회는 종전처럼 누른 뒤 앞문이 막는다.
 */
export function resetNewPasswordFieldNotice(value: string | null | undefined): string | null {
  const len = resetPasswordLength(value)
  if (len === 0) return null // 비운 회 — 종전 토스트의 몫이다
  if (len >= RESET_PASSWORD_MIN_LENGTH) return null
  return RESET_PASSWORD_SHORT_NOTICE
}

/**
 * 「새 비밀번호 확인」 칸 ★아래★ 에 적을 한 줄. 적을 말이 없으면 `null`(=0픽셀).
 *
 * ★세 회는 0픽셀이다★
 *   · 확인 칸을 아직 비운 회 — 어긋났다고 말할 근거가 0개다.
 *   · 두 칸이 같은 회 — 말할 것이 없다.
 *   · ★확인 칸이 위 칸의 앞부분인 회★ — 또박또박 치는 중이다(`abcd` 를 향해 가는
 *     `a`·`ab`·`abc`). 이 회를 꾸짖으면 모든 고객이 매 글자마다 붉은 줄을 읽는다.
 *
 * ★그 밖의 회는 말한다★ 한 글자라도 갈라진 회(`abx`)·위 칸보다 길어진 회(`abcde`)는
 * 지금 눌러도 ★어긋남으로 막히는 회★ 다 — 가려진 두 칸을 눈으로 견줄 길이 0곳이니
 * 화면이 그 자리에서 말해 주는 것이 유일한 길이다.
 */
export function resetConfirmPasswordFieldNotice(
  newPassword: string | null | undefined,
  confirmPw: string | null | undefined,
): string | null {
  const pw = newPassword ?? ''
  const cf = confirmPw ?? ''
  if (cf.length === 0) return null // 아직 안 건드린 회
  if (cf === pw) return null
  if (cf.length < pw.length && pw.startsWith(cf)) return null // 치는 도중이다
  return RESET_PASSWORD_MISMATCH_NOTICE
}

/**
 * [비밀번호 재설정] 을 눌렀을 때 막을 것 — 막을 것이 없으면 `null`.
 *
 * ★종전 `validateNewPassword` 와 답이 같다★ 순서(길이 → 일치)·글자 둘 다 그대로다.
 * 칸 아래 줄만으로 두지 않는 까닭은 형제 칸들과 같다 — 엔터·자동완성으로 들어오는
 * 회에도 ★같은 글자★ 로 막아야 고객이 두 말을 듣지 않는다.
 */
export function resetNewPasswordFault(
  newPassword: string | null | undefined,
  confirmPw: string | null | undefined,
): string | null {
  if (!resetPasswordLongEnough(newPassword)) return RESET_PASSWORD_SHORT_NOTICE
  if ((newPassword ?? '') !== (confirmPw ?? '')) return RESET_PASSWORD_MISMATCH_NOTICE
  return null
}
