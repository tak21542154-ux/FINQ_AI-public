/**
 * passwordResetResend.ts — 「비밀번호 재설정」 두 갈래의 ★재전송 손잡이★ 한 벌 (순수)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-03 · 추측 0건)★
 *
 * ⑴ ★이메일② 에는 재전송 손잡이가 0개였다★ `PasswordResetModal.tsx` 의 이메일 확정
 *   단계에 있던 손잡이는 하나뿐이고 그 이름이 「이메일을 다시 입력할게요」 다
 *   (`setEmailStage('request')`). 바로 옆 휴대폰② 는 진작부터 ★제자리 재전송★ 을
 *   갖고 있었다 — 「인증번호 재전송」 + 60초 카운트다운(`resendLeft`).
 *
 * ⑵ ★그런데 이 창이 고객에게 시키는 일이 바로 «코드를 다시 요청» 이다★
 *   · 서버 429 :: 「재설정 시도 횟수를 초과했습니다. ★코드를 다시 요청해주세요.★」
 *     (`password_reset.py:288`·`:305`)
 *   · 서버 400 :: 「재설정 코드가 만료되었습니다. ★다시 요청해주세요.★」(`:297`)
 *   · 이 창이 칸 밑에 적는 줄 :: 「5회 실패 시 ★코드를 다시 요청★ 해야 합니다.」
 *     (`passwordResetCodeRule.RESET_CODE_TTL_NOTE`)
 *   ★그 말이 가리키는 손잡이가 화면에 0개였다.★ 고객이 그 세 문장을 읽고 찾을 수
 *   있는 것은 「이메일을 다시 입력할게요」 뿐이고, 그것은 ⟪주소를 잘못 적었나⟫ 로
 *   읽히는 이름이다(주소는 맞았고 코드만 죽은 회다).
 *
 * ⑶ ★그 한 번이 고객에게 돌려주는 것 — 서버가 이미 그렇게 짜여 있다★
 *   `POST /api/auth/password/reset-request` 는 부를 때마다 새 코드를 내고
 *   ★`user.reset_attempts = 0`★ 으로 되돌린다(`password_reset.py:246`). 즉 다섯이
 *   차서 429 로 막힌 고객을 ★푸는 유일한 길★ 이 이 호출이다. 종전에는 그 길이
 *   ⟪손잡이 → 요청 단계 → [재설정 코드 받기]⟫ 두 걸음이었다.
 *
 * ⑷ ★쿨다운 `60` 이 사본이었다★ 휴대폰 갈래가 `setResendLeft(60)` 로 두 자리에
 *   숫자를 박고 있었고(`requestSmsCode` · 주석), 라벨 템플릿도 JSX 에 박혀 있었다.
 *   이 한 벌이 그 둘을 쥔다 — ★휴대폰 탭 화면은 0글자·0픽셀 바뀜★ 이다.
 *
 * ★새 어휘 0단어★ 「재설정 코드」 는 이 탭이 이미 쓰는 말이고(`재설정 코드 받기` ·
 * `재설정 코드 (6자리)`), 「재전송 (N초 후 가능)」 꼴은 형제 휴대폰② 의 글자
 * ★그대로★ 다 — 시험이 `PasswordResetModal.tsx` 원문에서 읽어 견준다.
 *
 * ★enumeration 방지는 한 줄도 안 건드린다★ 재전송의 응답·안내는 요청 단계와
 * ★같은 한 벌★ 이고(`_GENERIC_REQUEST_MESSAGE`), ⟪그 주소가 등록돼 있는가⟫ 는
 * 이 한 벌이 모르고 모르면 말하지 않는다(§178).
 */

/**
 * 재전송 쿨다운(초) — ★종전 휴대폰 갈래의 숫자 그대로다★
 * (`PasswordResetModal.tsx` `requestSmsCode` 의 `setResendLeft(60)`).
 *
 * ★백엔드에 이메일 쪽 쿨다운은 0줄이다(§178 — 없는 것을 있다고 적지 않는다)★
 * `reset-request` 는 부를 때마다 바로 새 코드를 낸다. 이 60초는 ⟪메일 폭탄⟫ 을
 * 막는 ★화면 쪽 문★ 이고, 그래서 형제(SMS 과금)와 같은 값으로 둔다 — 다르게
 * 두면 같은 창에서 두 손잡이가 다른 속도로 풀려 고객이 그 차이를 물을 자리가 없다.
 */
export const RESET_RESEND_COOLDOWN_SEC = 60

/** 휴대폰② 손잡이 글자 — ★종전 JSX 템플릿 그대로★ 다. */
export const SMS_RESEND_NOUN = '인증번호'

/** 이메일② 손잡이 글자 — ★이 탭이 이미 쓰는 말★ 이다(「재설정 코드 받기」). */
export const RESET_CODE_RESEND_NOUN = '재설정 코드'

/**
 * 손잡이에 적을 글자. ★남은 시간을 지어내지 않는다★ 0 이하·숫자가 아닌 회는
 * 「바로 누를 수 있다」고만 말한다(폰 `passwordResetForm.smsResendLabel` 과 같은 규약).
 *
 * 남은 초는 ★올림★ 이다 — 0.2초가 남았는데 「0초 후 가능」 이라 적으면서 잠겨 있는
 * 것이 거짓이다.
 */
export function resendLabel(noun: string, secondsLeft: number): string {
  const left = Number.isFinite(secondsLeft) ? Math.ceil(secondsLeft) : 0
  return left > 0 ? `${noun} 재전송 (${left}초 후 가능)` : `${noun} 재전송`
}

/** 휴대폰② 손잡이 글자(종전 0글자 바뀜). */
export function smsResendLabel(secondsLeft: number): string {
  return resendLabel(SMS_RESEND_NOUN, secondsLeft)
}

/** 이메일② 손잡이 글자 — 형제와 ★같은 꼴★ 이고 낱말 하나만 이 탭의 말이다. */
export function resetCodeResendLabel(secondsLeft: number): string {
  return resendLabel(RESET_CODE_RESEND_NOUN, secondsLeft)
}

/**
 * 지금 재전송을 누를 수 있는가 — ★종전 휴대폰 갈래의 판정 그대로★ 다
 * (`handleSmsResend` 의 `if (loading || resendLeft > 0) return` ·
 *  JSX 의 `disabled={loading || resendLeft > 0}`).
 *
 * ★두 자리가 같은 답을 봐야 한다★ 잠긴 단추를 엔터·스페이스로 누르는 길이 남아도
 * 손잡이가 말없이 한 통 더 보내지 않는다.
 */
export function resendReady(secondsLeft: number, loading: boolean): boolean {
  if (loading) return false
  return !(Number.isFinite(secondsLeft) && secondsLeft > 0)
}
