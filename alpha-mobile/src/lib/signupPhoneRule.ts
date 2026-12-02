/**
 * signupPhoneRule.ts — 폰 「회원가입」 휴대폰 번호 칸의 앞문 (순수)
 *   (2026-10-03 · 조각 `ᵈʳᵛ-ˢᵘᵖʰᵈᵍᵗ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 * 이 화면의 번호 앞문은 **한 줄이었고 「숫자가 한 글자라도 있으면 통과」였다** ::
 *
 *     if (!phone.replace(/\D/g, '')) return Alert.alert('입력 누락', '휴대폰 번호를 입력하세요.');
 *
 * 그래서 `010` 세 글자로도 [가입하기] 가 그대로 지나갔고, 그 값이 **계정의 연락처로
 * 박혔다** — 백엔드 `_trial_signup_core` 는 숫자만 턴 그 값을 그대로 저장한다
 * (`alpha-backend/app/api/routes/auth.py` — `phone_norm = re.sub(r"[^\d]", "", data.phone)` ·
 * `TrialRegistration(phone=phone_norm)` · `lc.notes = "… / 연락처:{phone_norm} / …"`).
 * 그 라우트의 번호 검사도 **같은 「숫자 한 글자」** 라 서버가 걸러 주지도 않는다.
 *
 * ★그 뒤에 고객이 잃는 것★ 비밀번호를 잊었을 때 SMS 로 되찾는 문
 * (`POST /api/auth/password/reset-by-phone/request`)은 적어 낸 번호가 **9자리 미만이면
 * 아예 들어가지 못하고**(`password_reset.py` — `len(phone_in) >= 9`), 들어가더라도
 * 저장된 그 토막 번호로는 **SMS 가 닿을 데가 없다**. 이메일은 이 화면에서 **선택**이라
 * 자리채움 주소가 박히는 고객도 있다(`services/placeholder_email`) — 그 고객의 복구
 * 경로는 **0개**가 된다. 즉 ⟪가입 때 한 번 덜 적은 것⟫ 이 계정을 영구히 잠근다.
 *
 * ★새 자릿수·새 정책을 만들지 않았다★ 자릿수는 이 화면이 **바로 옆 버튼에 이미 쓰는**
 * `phoneVerifyView.PHONE_VERIFY_MIN_DIGITS`(=10) 그대로이고, 그 값은 서버의
 * `POST /api/auth/phone-verify/request` 가 400 으로 돌려보내는 문
 * (`auth.py` — `if len(phone) < 10`)과 PC 가입 창에서 온 것이다. 문장도 서버가 그 회에
 * 내는 `detail` **그대로**다 — 우리가 새로 쓰지 않는다. 어긋남 시험이 세 파일을 읽어
 * 견주므로 한쪽만 바뀌면 깨진다.
 *
 * ★여기서 새로 막히는 번호는 «인증번호조차 받을 수 없는 번호» 뿐이다★ 10자리 이상은
 * 종전과 한 글자도 다르지 않게 지나간다(011·016 같은 옛 번호도 그대로다 — 자릿수만
 * 본다). 빈 칸의 몫도 종전 그대로 「휴대폰 번호를 입력하세요.」 다.
 */

import { PHONE_VERIFY_MIN_DIGITS } from './phoneVerifyView';

/** 서버 `auth.py` `phone-verify/request` 의 400 `detail` 그대로. */
export const SIGNUP_PHONE_SHORT_NOTICE = '올바른 휴대폰 번호를 입력하세요.';

/** 적어 낸 값에서 숫자만. 하이픈·공백·괄호는 번호가 아니다. */
export function signupPhoneDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

/**
 * 이 값으로 **인증번호를 받을 수 있는가** — 바로 옆 [인증번호 받기] 와 같은 답을 낸다.
 * 빈 값은 여기서 `false` 다(빈 칸의 말은 종전 문장이 따로 한다 — `signupPhoneFault`).
 */
export function signupPhoneOk(value: string | null | undefined): boolean {
  return signupPhoneDigits(value).length >= PHONE_VERIFY_MIN_DIGITS;
}

/**
 * 번호 칸 **아래**에 적을 한 줄. 적을 말이 없으면 `null`(=0픽셀).
 *
 * ★빈 회·멀쩡한 회는 한 글자도 없다★ 창을 막 열었을 때는 아무 말도 하지 않는다.
 * ★모자란 회에만 말한다 — 그리고 그것이 바로 옆 버튼이 잠긴 까닭이다★ 1~9자리는
 * `phoneVerifyView.buttonEnabled` 가 거짓인 구간과 **정확히 같다**. 종전에는 그 버튼이
 * 잠긴 까닭을 말하는 자리가 **0곳**이었고, 고객은 잠긴 버튼을 둔 채 [가입하기] 로
 * 내려갔다.
 */
export function signupPhoneFieldNotice(value: string | null | undefined): string | null {
  const digits = signupPhoneDigits(value);
  if (digits.length === 0) return null;
  if (digits.length >= PHONE_VERIFY_MIN_DIGITS) return null;
  return SIGNUP_PHONE_SHORT_NOTICE;
}

/** 빈 칸의 몫 — 종전 문장 그대로다(0글자 바뀜). */
export const SIGNUP_PHONE_BLANK_NOTICE = '휴대폰 번호를 입력하세요.';

/**
 * [가입하기] 앞문이 한 번 더 보는 자리 — 막을 말이 없으면 `null`.
 *
 * ★칸 아래 줄만으로 두지 않는다★ 그 줄을 읽지 않고 누르는 길이 있고(스크롤·큰글씨),
 * 말없이 서버로 나가면 **그 번호가 계정에 박힌다**. 글자는 칸 아래 줄과 같은 하나다.
 */
export function signupPhoneFault(value: string | null | undefined): string | null {
  const digits = signupPhoneDigits(value);
  if (digits.length === 0) return SIGNUP_PHONE_BLANK_NOTICE;
  return signupPhoneFieldNotice(value);
}
