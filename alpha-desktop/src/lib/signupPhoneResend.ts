/**
 * signupPhoneResend.ts — 「무료체험 가입」 휴대폰 인증번호 ★[재발송] 손잡이★ 한 벌 (순수)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-08 · 추측 0건 · 조각 `ᵈʳᵛ-ˢᵘᵖʳˢⁿᵈᶜᵈ`)★
 *
 * ⑴ ★서버는 60초 쿨다운과 ⟪하루 5통⟫ 상한을 둘 다 갖고 있다★
 *   `alpha-backend/app/api/routes/auth.py:753` ::
 *     `if (now - ca).total_seconds() < 60:` → 429 「잠시 후 다시 시도하세요 (1분 간격).」
 *   같은 함수 `:759` ::
 *     `if day_count >= 5:` → 429 「오늘 인증 요청 한도를 초과했습니다. 내일 다시
 *     시도하세요.」 (주석이 그 까닭을 적어 두었다 — 「I-5: SMS 폭탄/과금 어뷰징 방지」)
 *   그리고 성공한 회에는 ★남은 시간을 응답으로 알려 준다★ ::
 *     `return {"ok": True, "resend_after": 60}` (`:788`)
 *
 * ⑵ ★그런데 그 칸을 읽는 자리가 PC·폰 전체에 0곳이었다★
 *   `grep -rn 'resend_after\|resendAfter' alpha-desktop/src alpha-mobile` = ★0건★.
 *   가입 창의 [재발송] 은 `disabled={otpBusy || phoneVerified || !signupPhoneOk(phone)}`
 *   하나였고 — `otpBusy` 는 요청이 ★날아가 있는 동안만★ 참이다 ⟹ 응답이 오는 그
 *   순간부터 단추는 ★다시 멀쩡히 눌렸다★. 누른 까닭이 「문자가 안 왔다」 인 고객에게
 *   화면은 「0초 뒤에도 눌러도 된다」 고 말한 셈이다.
 *
 * ⑶ ★그 한 번이 고객에게서 빼앗는 것 — 두 가지이고 둘 다 서버에 적혀 있다★
 *   · 60초 안에 누른 회 :: ★아무것도 안 나간다★ · 돌아오는 것은 429 한 줄이고,
 *     그 줄이 서는 상자는 ★약관 체크박스 아래★ 다(형제 조각 `ᵈʳᵛ-ˢᵘᵖᵛʳᶠᵉˣᵖ` ⑵ 가
 *     이미 센 그 자리 — 작은 창·큰글씨에서는 눌러 놓고 안 보인다).
 *   · 60초를 넘겨 누른 회 :: ★나간다 — 그리고 하루 다섯 중 하나를 깎는다★ ·
 *     다섯이 차면 「내일 다시 시도하세요」 다 ⟹ ★그 고객은 그날 가입을 못 한다★.
 *     SMS 는 통당 과금이라 우리 돈도 같이 나간다.
 *
 * ⑷ ★한쪽이 이미 고친 자국이다 — 정책이 아니라 누락이다★
 *   같은 앱의 「비밀번호 재설정」 은 두 갈래 다 ★60초 카운트다운★ 을 갖고 있고
 *   (`PasswordResetModal.tsx:698`·`:782` · `passwordResetResend.resendReady`),
 *   폰의 같은 화면도 갖고 있다(`alpha-mobile/app/password-reset.tsx` `resendLeft`).
 *   ★가입 창만 0곳★ 이었다 — 돈 내는 고객이 ⟪가장 먼저⟫ 지나는 자리다.
 *
 * ★새 정책·새 한도를 만들지 않는다(§178)★ 이 한 벌은 수를 ★지어내지 않는다★ —
 * 서버가 `resend_after` 로 말해 준 초를 쓰고, 그 칸이 없는 회(구버전 서버)에만
 * 형제가 쓰는 `RESET_RESEND_COOLDOWN_SEC` 으로 떨어진다. 서버보다 ★짧게 두지
 * 않는다★ — 짧으면 화면이 「이제 된다」 고 말한 뒤 서버가 429 를 낸다.
 *
 * ★화면을 더 막지 않는다★ 잠기는 것은 [재발송] 하나뿐이다 · [확인]·[가입하기]·
 * 입력칸은 한 줄도 안 건드린다 · 이미 받은 인증번호를 치는 길은 그대로 열려 있다.
 */

import { RESET_RESEND_COOLDOWN_SEC, resendLabel, resendReady } from './passwordResetResend'

/**
 * 단추에 적혀 있던 ★그 낱말 그대로★ 다 — 새 어휘 0글자
 * (`TrialSignupModal.tsx` :: `codeSent ? '재발송' : '인증번호 받기'`).
 *
 * 형제 「비밀번호 재설정」 은 같은 뜻을 「인증번호 재전송」 으로 적는데, 이 단추는
 * 입력칸과 ★한 줄에 나란히★ 서는 좁은 자리(`shrink-0 px-3`)라 그 쪽 낱말을 가져오면
 * 번호 칸을 밀어낸다. 낱말은 이 창의 것을 두고 ★괄호 토막만★ 형제와 같게 쓴다.
 */
export const SIGNUP_RESEND_NOUN = '재발송'

/**
 * 서버가 말해 준 쿨다운(초). ★없으면 지어내지 않고 형제의 값으로 떨어진다★
 *
 * `phone-verify/request` 의 성공 응답은 `{"ok": true, "resend_after": 60}` 다.
 * 구버전 서버·프록시가 그 칸을 떼먹은 회에는 `RESET_RESEND_COOLDOWN_SEC` 을 쓴다 —
 * ★0 으로 떨어지지 않는다★. 0 이면 쿨다운이 없는 것과 같아, 고치려던 것이 그대로다.
 */
export function signupResendCooldownSec(res: unknown): number {
  const raw = (res as { resend_after?: unknown } | null | undefined)?.resend_after
  const sec = typeof raw === 'number' ? raw : Number(raw)
  if (Number.isFinite(sec) && sec > 0) return Math.ceil(sec)
  return RESET_RESEND_COOLDOWN_SEC
}

/**
 * 단추에 적을 글자. ★괄호 토막은 형제와 글자 그대로 같다★
 * (`passwordResetResend.resendLabel` 이 내는 「 (N초 후 가능)」 · 시험이 그 한 벌의
 * 출력에서 읽어 견준다 — 두 자리가 따로 흐를 수 없다).
 *
 * 남은 초는 ★올림★ 이다 — 형제와 같은 규약이고, 「0초 후 가능」 이라 적으면서 잠겨
 * 있는 것이 거짓이기 때문이다.
 */
export function signupResendLabel(secondsLeft: number): string {
  const left = Number.isFinite(secondsLeft) ? Math.ceil(secondsLeft) : 0
  return left > 0 ? `${SIGNUP_RESEND_NOUN} (${left}초 후 가능)` : SIGNUP_RESEND_NOUN
}

/**
 * 지금 [재발송] 을 누를 수 있는가 — ★형제의 판정 ‹그 한 벌›을 그대로 부른다★
 * (`passwordResetResend.resendReady` · 새 판정 0줄).
 *
 * `busy` 는 가입 창의 `otpBusy` 다. 잠긴 단추를 엔터·스페이스로 누르는 길이 남아도
 * 손잡이가 말없이 한 통 더 보내지 않도록, 손잡이와 `disabled` 가 ★같은 답★ 을 본다.
 */
export function signupResendReady(secondsLeft: number, busy: boolean): boolean {
  return resendReady(secondsLeft, busy)
}

/** 형제의 괄호 토막을 시험이 읽어 견주기 위한 재노출(새 글자 0개). */
export { resendLabel as siblingResendLabel }
