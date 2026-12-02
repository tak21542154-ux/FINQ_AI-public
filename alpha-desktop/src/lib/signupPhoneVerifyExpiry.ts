/**
 * signupPhoneVerifyExpiry.ts — PC 「무료체험 가입」 창의 ★본인인증이 삭은 회★ 를 푸는 한 벌 (순수)
 *   (2026-10-08 · 조각 `ᵈʳᵛ-ˢᵘᵖᵛʳᶠᵉˣᵖ`)
 *
 * ★지어낸 문제가 아니다 — 서버와 화면 소스로 셌다(추측 0건)★
 * 서버의 가입 경로는 본인인증을 ★30분★ 만 인정한다 ::
 *     `alpha-backend/app/api/routes/auth.py:703`
 *       def _is_phone_verified(db, phone_norm, within_min: int = 30) -> bool
 *       ... return (now - va).total_seconds() <= within_min * 60
 *     `auth.py:149`
 *       if sms_service.is_configured() and not _is_phone_verified(db, phone_norm):
 *           raise HTTPException(403, "휴대폰 본인인증을 먼저 완료해주세요.")
 *
 * ★그런데 화면은 그 30분이 지난 뒤 ⟪되돌아갈 길이 0곳⟫ 이었다★
 * `TrialSignupModal.tsx` 에서 `phoneVerified` 가 참이 되면 ::
 *   · 연락처 칸이 `disabled={phoneVerified}`(`:253`) 로 잠긴다
 *   · [인증번호 받기] 도 `disabled={otpBusy || phoneVerified || …}`(`:259`) 로 잠기고
 *     글자가 「인증완료」(`:262`) 로 바뀐다
 *   · 화면은 「✓ 휴대폰 본인인증 완료」(`:295`) 를 계속 그린다
 * 그리고 `setPhoneVerified(false)` 를 부르는 자리는 ★그 잠긴 칸의 `onChange` 하나★ 였다
 * (`grep -n 'setPhoneVerified' src` → 선언 1 · `onChange` 1 · `onConfirmCode` 1).
 * ⟹ 잠긴 칸은 `onChange` 를 못 내므로 그 호출은 ★영원히 도달하지 못한다★.
 *
 * ★고객이 겪던 일★ 인증을 끝낸 뒤 약관을 읽거나 비밀번호를 고민하며 30분을 넘기면,
 * 화면은 「✓ 휴대폰 본인인증 완료」 인데 [가입하기] 는 403 「휴대폰 본인인증을 먼저
 * 완료해주세요.」 만 되풀이한다 — 그 상자는 ★약관 체크박스 아래★ 라 작은 창·큰글씨에서는
 * 눌러 놓고 안 보이는 자리이고, 보여도 ★다시 인증할 손잡이가 화면에 0개★ 다.
 * 창을 닫고 처음부터 다시 적는 것이 유일한 길이었다(이름·연락처·아이디·비밀번호 전부).
 *
 * ★새 숫자·새 문장을 지어내지 않는다(§178)★
 * 30 은 서버 `within_min` 그대로고, 첫 문장은 서버가 그 회에 내는 `detail` 그대로다.
 * 이 파일이 덧붙이는 것은 ⟪그래서 지금 무엇을 누르면 되는가⟫ 한 토막뿐이다.
 */

/** 서버 `auth.py:703` `_is_phone_verified(..., within_min: int = 30)` 가 쥔 그 창. */
export const SIGNUP_PHONE_VERIFY_VALID_MIN = 30

/** 서버 `auth.py:150` 이 그 회에 내는 403 `detail` ★글자 그대로★. */
export const SIGNUP_PHONE_VERIFY_GATE_DETAIL = '휴대폰 본인인증을 먼저 완료해주세요.'

/**
 * 「✓ 휴대폰 본인인증 완료」 옆에 서는 토막 — ★삭기 전에 미리 말한다★
 * 이 한 줄이 서면 30분을 넘기는 회 자체가 줄고, 넘겨도 무슨 일인지 바로 읽힌다.
 */
export const SIGNUP_PHONE_VERIFY_VALID_NOTICE = `(${SIGNUP_PHONE_VERIFY_VALID_MIN}분간 유효)`

/**
 * 403 을 만난 회에 상자가 할 말 — ★앞은 서버 문장 그대로, 뒤는 누를 곳★
 * 이 말과 함께 화면은 연락처 칸과 [인증번호 받기] 를 ★다시 열어 준다★
 * (`signupPhoneVerifyReopen` 이 그 판정이다). 적어 둔 값은 한 글자도 안 지운다.
 */
export const SIGNUP_PHONE_VERIFY_EXPIRED_NOTICE =
  `${SIGNUP_PHONE_VERIFY_GATE_DETAIL} 본인인증은 ${SIGNUP_PHONE_VERIFY_VALID_MIN}분간만 유효합니다 — `
  + '[인증번호 받기] 를 다시 눌러 주세요.'

/**
 * 이 실패가 ★본인인증 문★ 인가 — 참이면 화면은 인증을 처음 상태로 되돌린다.
 *
 * ★`detail` 이 그대로 올라온다★ `backend.ts:423` 의 `trialSignup` 은 `apiFetch` 를
 * 쓰지 않고 `{ detail }` 을 뽑아 `new Error(detail)` 로 던진다 — 접두사가 0글자다.
 * 그래도 ★품은 꼴★ 로 센다: 다른 경로를 타 `/api/auth/trial-signup → 403: {...}` 꼴로
 * 올라와도, 혹은 `apiErrorText` 를 지난 표시용 문장으로 들어와도 같은 답을 내야 한다.
 */
export function isSignupPhoneVerifyGate(value: unknown): boolean {
  const msg = value && typeof value === 'object' && 'message' in value
    ? String((value as { message?: unknown }).message ?? '')
    : String(value ?? '')
  return msg.includes(SIGNUP_PHONE_VERIFY_GATE_DETAIL)
}

/** 화면이 인증을 처음 상태로 되돌려야 하는가 — 지금은 ⑴ 과 같은 답이지만 부르는 쪽의 뜻이 다르다. */
export function signupPhoneVerifyReopen(err: unknown, shownText: string): boolean {
  return isSignupPhoneVerifyGate(err) || isSignupPhoneVerifyGate(shownText)
}
