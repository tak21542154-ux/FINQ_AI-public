/**
 * signupCredentialRule.ts — PC 「무료체험 가입」 창의 ★아이디·비밀번호 두 칸★ 앞문 (순수)
 *   (2026-10-03 · 조각 `ᵈʳᵛ-ˢᵘᵖᶜʳᵈ` — 조각 `ᵈʳᵛ-ˢᵘᵖʷᵈᶜᶠᵐ` ㊁ 가 「따로 잴 몫」으로
 *    남긴 그 두 칸이다)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 * 이 창에서 「누르기 전에 말해 주는 자리」를 가진 칸은 ★연락처 하나★ 였다
 * (`signupPhoneFieldNotice` · `TrialSignupModal.tsx:78` · 칸 아래 `:240`).
 * ★아이디·비밀번호 두 칸은 0곳★ 이었고, 말하는 때는 ★누른 뒤★ 창 아래 상자
 * (`setError`) 하나였다 ::
 *
 *     if (username.trim().length < 4) { setError('아이디는 4자 이상 입력해주세요.'); return }
 *     if (password.length < 4)        { setError('비밀번호는 4자 이상 입력해주세요.'); return }
 *
 * ★그 상자는 한 회에 한 칸만 말한다★ 앞문이 ⟪이름 → 연락처 → 아이디 → 비밀번호 →
 * 약관⟫ 순서로 `return` 하므로, 두 칸을 다 짧게 적은 고객은 ⟪누름 → 아이디 → 고침 →
 * 누름 → 비밀번호 → 고침 → 누름⟫ 으로 ★세 번 눌러야★ 들어갔다. 그 사이 상자는
 * 약관 체크박스 아래에 있어 큰글씨·작은 창에서는 ★눌러 놓고 안 보이는 자리★ 다.
 *
 * ★자릿수·문장은 서버가 쥔 그대로다 — 새 숫자 0개 · 새 문장 0글자★
 * `alpha-backend/app/api/routes/auth.py` `_trial_signup_core` 가 같은 두 줄을 들고
 * 있고(`:139`·`:141`) 문장도 ★글자 그대로 같다★ ::
 *     if len((data.username or "").strip()) < 4:
 *         raise HTTPException(400, "아이디는 4자 이상 입력해주세요.")
 *     if len(data.password or "") < 4:
 *         raise HTTPException(400, "비밀번호는 4자 이상 입력해주세요.")
 * 어긋남 시험이 그 백엔드 소스를 읽어 견주므로 한쪽만 바뀌면 깨진다.
 *
 * ★새로 막히는 가입은 0건이다★ 종전 앞문이 막던 그 두 회에 ★같은 글자를 한 줄 먼저★
 * 적는 것뿐이다. 4자 이상은 종전과 한 글자도 다르지 않게 지나가고, 서버로 보내는 값도
 * 종전 그대로다(`username.trim()` · `password`).
 *
 * ★자릿수를 제품 전체로 통일하지 않는다(사람이 정할 몫)★ 폰 가입 창은 비밀번호를
 * ★6자★ 로 요구한다(`alpha-mobile/src/lib/signupPasswordRule`). 이 파일은 ★이 창의
 * 서버 경로가 쥔 4자★ 만 쓴다 — 한쪽으로 맞추면 고객이 보던 글자가 바뀌거나 가입이
 * 새로 막힌다(BACKLOG 조각 `ᵈʳᵛ-ˢᵘᵖʷᵈᶜᶠᵐ` ㊂).
 */

/** 서버 `auth.py` `_trial_signup_core` 의 `len((data.username or "").strip()) < 4` 가 그 문이다. */
export const SIGNUP_USERNAME_MIN_LENGTH = 4

/** 서버 `auth.py` `_trial_signup_core` 의 `len(data.password or "") < 4` 가 그 문이다. */
export const SIGNUP_PASSWORD_MIN_LENGTH = 4

/** 서버 `auth.py` 가 그 회에 내는 400 `detail` 그대로 (= 종전 상자 문장 그대로). */
export const SIGNUP_USERNAME_SHORT_NOTICE = '아이디는 4자 이상 입력해주세요.'

/** 서버 `auth.py` 가 그 회에 내는 400 `detail` 그대로 (= 종전 상자 문장 그대로). */
export const SIGNUP_PASSWORD_SHORT_NOTICE = '비밀번호는 4자 이상 입력해주세요.'

/**
 * 아이디로 세는 길이 — ★서버와 같은 자리에서 센다★
 * 서버는 `(data.username or "").strip()` 을 센다. 화면이 `trim()` 을 빼고 세면
 * 「  홍길  」 처럼 앞뒤 공백으로 4자를 채운 회가 화면은 통과시키고 서버가 막는다.
 */
export function signupUsernameLength(value: string | null | undefined): number {
  return (value ?? '').trim().length
}

/**
 * 비밀번호로 세는 길이 — ★여기서는 `trim()` 을 하지 않는다★
 * 서버가 `data.password or ""` 를 ★그대로★ 세고(`strip()` 0회), 보내는 값도 그대로다.
 * 공백도 비밀번호의 한 글자다 — 화면이 털어 내면 서버보다 ★조이는★ 쪽이 되어
 * 「    」 네 칸으로 만든 비밀번호가 화면에서만 막힌다.
 */
export function signupPasswordLength(value: string | null | undefined): number {
  return (value ?? '').length
}

/** 이 아이디로 가입이 되는가 — 종전 앞문(`username.trim().length < 4`)과 같은 답. */
export function signupUsernameOk(value: string | null | undefined): boolean {
  return signupUsernameLength(value) >= SIGNUP_USERNAME_MIN_LENGTH
}

/** 이 비밀번호로 가입이 되는가 — 종전 앞문(`password.length < 4`)과 같은 답. */
export function signupPasswordOk(value: string | null | undefined): boolean {
  return signupPasswordLength(value) >= SIGNUP_PASSWORD_MIN_LENGTH
}

/**
 * 아이디 칸 ★아래★ 에 적을 한 줄. 적을 말이 없으면 `null`(=0픽셀).
 *
 * ★창을 막 연 회·비운 회는 한 글자도 없다★ 아직 아무것도 안 한 고객에게 틀렸다고
 * 말하는 것은 §178 위반이다 — 그 회는 종전처럼 누른 뒤 앞문이 막는다(`signupUsernameFault`).
 */
export function signupUsernameFieldNotice(value: string | null | undefined): string | null {
  const len = signupUsernameLength(value)
  if (len === 0) return null
  if (len >= SIGNUP_USERNAME_MIN_LENGTH) return null
  return SIGNUP_USERNAME_SHORT_NOTICE
}

/**
 * 비밀번호 칸 ★아래★ 에 적을 한 줄. 적을 말이 없으면 `null`(=0픽셀).
 * 빈 회가 0픽셀인 까닭은 아이디 줄과 같다.
 */
export function signupPasswordFieldNotice(value: string | null | undefined): string | null {
  const len = signupPasswordLength(value)
  if (len === 0) return null
  if (len >= SIGNUP_PASSWORD_MIN_LENGTH) return null
  return SIGNUP_PASSWORD_SHORT_NOTICE
}

/**
 * [가입하기] 앞문이 보는 자리 — 막을 말이 없으면 `null`.
 *
 * ★칸 아래 줄만으로 두지 않는다★ 그 줄을 읽지 않고 누르는 길이 있다(엔터·자동완성·
 * 큰글씨에서 잘린 창). 글자는 칸 아래 줄과 ★같은 하나★ 이고, ★빈 회의 글자도 종전
 * 그대로★ 다 — 종전 앞문도 빈 칸에 같은 문장을 냈다(`length < 4` 가 0 도 포함한다).
 */
export function signupUsernameFault(value: string | null | undefined): string | null {
  return signupUsernameOk(value) ? null : SIGNUP_USERNAME_SHORT_NOTICE
}

/** 비밀번호 쪽 앞문. 까닭은 `signupUsernameFault` 와 같다. */
export function signupPasswordFault(value: string | null | undefined): string | null {
  return signupPasswordOk(value) ? null : SIGNUP_PASSWORD_SHORT_NOTICE
}
