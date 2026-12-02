/**
 * signupVerifyCodeRule.ts — PC 「7일 무료체험 시작」(가입) 창 › 휴대폰 본인인증
 *                           「인증번호 6자리」 칸의 규칙 (순수)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-03 · 추측 0건)★
 *
 * ⑴ ★이 칸은 [확인] 을 ‹잠그기는› 했다 — 그래서 기회를 깎지는 않았다★
 *      `TrialSignupModal.tsx` : `disabled={otpBusy || otpCode.length < 6}`
 *    즉 다섯 자만 친 회에 서버로 나가는 값은 ★0건★ 이다. 폰 앱의 같은 칸은
 *    `!code.trim()` 이라 토막 값이 나갔고(조각 ᵈʳᵛ-ˢᵘᵖᵛᶜᵈ 가 닫았다),
 *    ★PC 는 그 결함이 애초에 없다 — 이 조각은 기회를 지키는 조각이 아니다★.
 *
 * ⑵ ★대신 ‹왜 흐린가› 를 읽을 자리가 0곳이었다★ 같은 창의 이웃 칸들은
 *    누르기 전에 칸 아래에 한 줄을 세운다 —
 *      연락처 : `signupPhoneFieldNotice`  (조각 ᵈʳᵛ-ˢᵘᵖʰᵈᵍᵗ)
 *      아이디 : `signupUsernameFieldNotice` · 비밀번호 : `signupPasswordFieldNotice`
 *                                          (조각 ᵈʳᵛ-ˢᵘᵖᶜʳᵈ)
 *    ★인증번호 칸만 0곳★ 이고, 그 회에 말하는 상자(`error`)도 비어 있다
 *    (`setError` 는 요청·확인이 ★실패한 뒤★ 에만 채워진다). 그래서 SMS 를 다섯 자만
 *    옮겨 적고 멈춘 고객은 ⟪단추가 왜 흐린가⟫ 를 읽을 데가 ★한 곳도 없었다★.
 *
 * ⑶ ★이 창의 같은 칸 짝이 PC 에 이미 둘 있고, 둘 다 그 줄을 세운다★
 *      「비밀번호 재설정」 휴대폰② : `passwordResetSmsCodeFieldNotice` (조각 ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ)
 *      「비밀번호 재설정」 이메일② : `passwordResetCodeFieldNotice`
 *    ★가입 창만 0곳이었다.★
 *
 * ★새 자릿수 0개 · 새 어휘 0단어 · 새 색 0개 · 백엔드 0파일★
 *   자릿수는 `passwordResetCodeRule.RESET_CODE_LEN`(=6 · 서버
 *   `secrets.randbelow(1_000_000):06d`) ★그대로★ 이고, 문장은 같은 한 벌의
 *   `SMS_CODE_FAULT`(「SMS로 받은 인증번호 6자리를 입력해주세요.」) ★그대로★ 다 —
 *   고객이 이 앱의 「비밀번호 재설정」 휴대폰② 에서 ★이미 읽는 줄★ 이고,
 *   폰 앱 가입 화면이 세우는 줄과도 ★한 글자도 같다★(`signupVerifyCodeRule` 쌍둥이).
 *
 * ★답이 바뀌는 회는 ‹말하느냐› 뿐이다 — 잠금은 0건 바뀐다★
 *   `signupVerifyConfirmEnabled` 는 종전 `otpBusy || otpCode.length < 6` 과
 *   ★이 칸에 담길 수 있는 모든 값에서 같은 답★ 을 낸다(칸이 `replace(/[^0-9]/g,'')`
 *   `slice(0,6)` 으로 담으므로 ⟪길이 6 인데 숫자가 아닌 값⟫ 이 애초에 담기지 않는다).
 *   ★새로 막히는 가입은 0건이다.★
 *
 * ★모르는 것은 말하지 않는다(§178)★ ⟪이 번호가 맞는가⟫·⟪몇 번 남았는가⟫ 는 이 한 벌이
 *   모른다. 틀린 여섯 자가 `auth.py` `phone_verify_confirm` 에서 `pv.attempts` 를
 *   깎는 것·다섯이 차면 429 가 되는 것·5분 만료는 ★종전 그대로★ 다.
 */

import { RESET_CODE_LEN, SMS_CODE_FAULT } from './passwordResetCodeRule'

/** 이 칸이 셀 자릿수 — 형제 SMS 칸과 ★같은 하나★ 다(새 숫자 0개). */
export const SIGNUP_VERIFY_CODE_LEN = RESET_CODE_LEN

/** 이 칸이 적을 한 줄 — 형제 SMS 칸과 ★같은 글자★ 다(새 어휘 0단어). */
export const SIGNUP_VERIFY_CODE_FAULT = SMS_CODE_FAULT

/**
 * 칸에 담을 값 — ★숫자만, 여섯 자까지★.
 *
 * ★종전 JSX 에 손으로 박혀 있던 두 토막을 그대로 옮겼다★
 *   `e.target.value.replace(/[^0-9]/g, '').slice(0, 6)` — 답이 0건 바뀐다.
 * 붙여넣기·자동완성이 넣는 `１２３４５６`·`123-456` 은 여기서 떨어진다.
 */
export function signupVerifyCodeDigits(raw: string): string {
  return (raw ?? '').replace(/[^0-9]/g, '').slice(0, SIGNUP_VERIFY_CODE_LEN)
}

/** 서버가 맞다고 할 수 있는 꼴인가 — ASCII 숫자 여섯 자. */
export function signupVerifyCodeLooksIssued(code: string): boolean {
  const v = (code ?? '').trim()
  if (v.length !== SIGNUP_VERIFY_CODE_LEN) return false
  for (const ch of v) {
    if (ch < '0' || ch > '9') return false
  }
  return true
}

/**
 * 칸 아래에 ★누르기 전에★ 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★비워 둔 회는 `null` 이다★ [인증번호 받기] 를 눌러 칸이 막 열린 순간엔 비어 있다 —
 * 거기에 붉은 줄을 세우면 아직 아무것도 안 한 고객에게 틀렸다고 말하는 것이 된다.
 * (그 회의 [확인] 은 종전에도 잠겨 있었다 — 그 잠김은 0글자 바뀌지 않는다.)
 */
export function signupVerifyCodeFieldNotice(code: string): string | null {
  const v = (code ?? '').trim()
  if (v.length === 0) return null // 비워 둔 회 — 말할 것이 없다
  if (signupVerifyCodeLooksIssued(v)) return null
  return SIGNUP_VERIFY_CODE_FAULT
}

/**
 * [확인] 을 누를 수 있는가.
 *
 * ★종전과 모든 값에서 같은 답이다★ `busy` 인 회의 잠김도(`otpBusy`), 여섯 자인 회가
 * 눌리는 것도 그대로다. 길이를 세는 대신 ★꼴★ 로 세는 것은 칸 아래 줄이 서는 구간과
 * 단추가 잠기는 구간을 ★정확히 하나로 묶기 위한 것★ 이다 — 흐린 단추와 그 까닭이
 * 어긋날 수 없다.
 */
export function signupVerifyConfirmEnabled(code: string, busy: boolean): boolean {
  if (busy) return false
  return signupVerifyCodeLooksIssued(code)
}

/**
 * [확인] 을 눌렀을 때 막을 것 — 막을 것이 없으면 `null`.
 *
 * ★이것이 기회를 지키는 자리는 아니다 — 단추가 이미 잠긴다★ 그러나 잠금과 글자가
 * ★같은 한 벌★ 에서 나와야 둘이 어긋나지 않는다(형제 `passwordResetSmsCodeFault`·
 * `signupPhoneFault` 와 같은 꼴). 서버로 나가는 값은 0글자 바뀌지 않는다.
 */
export function signupVerifyCodeFault(code: string): string | null {
  if (!signupVerifyCodeLooksIssued(code)) return SIGNUP_VERIFY_CODE_FAULT
  return null
}
