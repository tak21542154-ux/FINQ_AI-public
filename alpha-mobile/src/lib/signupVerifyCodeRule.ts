/**
 * signupVerifyCodeRule.ts — 폰 「회원가입」 휴대폰 본인인증 ★인증번호 칸★ 의 앞문 (순수)
 *   (2026-10-03 · 조각 `ᵈʳᵛ-ˢᵘᵖᵛᶜᵈ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 * 이 칸 옆 [확인] 의 잠금은 **「한 글자라도 있으면 풀린다」** 였다 ::
 *
 *     disabled={otpBusy || !code.trim()}
 *
 * 그래서 `1` 한 자·`12345` 다섯 자가 **그대로 서버로 나갔다**. 그 호출이 닿는
 * `POST /api/auth/phone-verify/confirm` 은 ★비교하기 전에 먼저 깎는다★
 * (`alpha-backend/app/api/routes/auth.py` — `pv.attempts = (pv.attempts or 0) + 1`
 * 다음 줄에서 `verify_password`). 그 수가 ★다섯★ 에 닿으면 429
 * 「시도 횟수를 초과했습니다. 다시 요청하세요.」 로 그 인증번호가 죽는다.
 *
 * ★그 뒤에 고객이 잃는 것 — 이 화면에는 빠져나갈 길이 좁다★ 429 를 푸는 길은
 * 재발송 하나인데 그 문에도 수가 걸려 있다 :: 같은 번호로 ★60초 쿨다운★ +
 * ★24시간 5회 상한★(`phone-verify/request` — `day_count >= 5` → 429 「오늘 인증 요청
 * 한도를 초과했습니다. 내일 다시 시도하세요.」). 즉 토막 값으로 [확인] 을 다섯 번
 * 누르고 재발송을 다섯 번 태우면 ★그 번호로는 그날 가입을 못 한다★. 그리고 실 SMS
 * 키가 설정된 배포에서는 인증 없이 가입하는 문도 닫혀 있다(`auth.py` —
 * `if sms_service.is_configured() and not _is_phone_verified(...)` → 403).
 *
 * ★바로 옆 PC 가입 창은 진작부터 여섯 자를 셌다 — 폰만 0번 셌다★
 * `alpha-desktop/src/components/login/TrialSignupModal.tsx` 의 같은 칸은
 * `replace(/[^0-9]/g, '').slice(0, 6)` 로 담고 `disabled={otpBusy || otpCode.length < 6}`
 * 로 잠근다. 같은 화면의 같은 이름의 단추가 ★기기로 갈려 있었다.★
 *
 * ★같은 앱의 형제 SMS 칸도 진작부터 여섯 자를 센다★ 「비밀번호 재설정」 휴대폰②
 * (`passwordResetForm.smsCodeFieldNotice`) — 그래서 ★자릿수·문장을 새로 만들지 않고
 * 그 한 벌을 부른다★. 두 칸은 같은 앱에서 같은 SMS 로 온 숫자 여섯 자를 받는다.
 *
 * ★새 자릿수 0개 · 새 어휘 0단어 · 새 색 0개★ 자릿수는 `SMS_CODE_LEN`(=6 · 서버
 * `secrets.randbelow(1_000_000):06d` 가 내는 그 자릿수)이고 문장은
 * `RESET_SMS_CODE_FAULT` ★그대로★ 다 — 고객이 이 앱의 다른 SMS 칸에서 이미 읽는 줄이다.
 *
 * ★여기서 새로 막히는 것은 «서버가 맞다고 할 수조차 없는 값» 뿐이다★ 여섯 자 숫자는
 * 종전과 한 글자도 다르지 않게 지나간다. ⟪이 번호가 맞는가⟫ 는 모르고 말하지
 * 않는다(§178) — 틀린 여섯 자가 `attempts` 를 깎는 것·다섯이 차면 죽는 것은
 * ★종전 그대로★ 다. 이미 429 로 막힌 고객을 이 조각이 풀어 주지도 않는다.
 */

import { SMS_CODE_LEN, RESET_SMS_CODE_FAULT } from './passwordResetForm';

/** 이 칸이 셀 자릿수 — 형제 SMS 칸과 ★같은 하나★ 다(새 숫자 0개). */
export const SIGNUP_VERIFY_CODE_LEN = SMS_CODE_LEN;

/** 이 칸이 적을 한 줄 — 형제 SMS 칸과 ★같은 글자★ 다(새 어휘 0단어). */
export const SIGNUP_VERIFY_CODE_FAULT = RESET_SMS_CODE_FAULT;

/**
 * 칸에 담을 값 — ★숫자만, 여섯 자까지★ (PC 가입 창의 `replace`·`slice` 그대로).
 *
 * ★왜 전각·하이픈을 털어 내는가★ 붙여넣기·자동완성·서드파티 키보드는
 * `number-pad` 를 지나 `１２３４５６`·`123-456` 을 넣을 수 있다. 그 값은 서버에서
 * 떨어지고 그 회에 기회 하나가 깎인다(`keyboardType` 은 ★힌트★ 이지 문이 아니다).
 */
export function signupVerifyCodeDigits(raw: string): string {
  return (raw ?? '').replace(/[^0-9]/g, '').slice(0, SIGNUP_VERIFY_CODE_LEN);
}

/** 서버가 맞다고 할 수 있는 꼴인가 — ASCII 숫자 여섯 자. */
export function signupVerifyCodeLooksIssued(code: string): boolean {
  const v = (code ?? '').trim();
  if (v.length !== SIGNUP_VERIFY_CODE_LEN) return false;
  for (const ch of v) {
    if (ch < '0' || ch > '9') return false;
  }
  return true;
}

/**
 * 칸 아래에 ★누르기 전에★ 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★비워 둔 회는 `null` 이다★ 인증번호를 막 받아 칸이 열린 순간엔 비어 있다 — 거기에
 * 붉은 줄을 세우면 아직 아무것도 안 한 고객에게 틀렸다고 말하는 것이 된다.
 * (종전에도 그 회의 [확인] 은 잠겨 있었다 — 그 잠김은 0글자 바뀌지 않는다.)
 */
export function signupVerifyCodeFieldNotice(code: string): string | null {
  const v = (code ?? '').trim();
  if (v.length === 0) return null; // 비워 둔 회 — 말할 것이 없다
  if (signupVerifyCodeLooksIssued(v)) return null;
  return SIGNUP_VERIFY_CODE_FAULT;
}

/**
 * [확인] 을 누를 수 있는가.
 *
 * ★종전에서 좁아진 것은 «여섯 자 미만» 하나다★ `busy` 인 회의 잠김은 종전 그대로고
 * (`otpBusy`), 여섯 자인 회는 종전 그대로 눌린다. 칸이 숫자만 담으므로 ⟪길이 6 인데
 * 숫자가 아닌 값⟫ 은 이 칸에 애초에 담기지 않지만, 꼴 판정 하나로 세어 붙여넣기가
 * 지나는 길도 함께 막는다.
 */
export function signupVerifyConfirmEnabled(code: string, busy: boolean): boolean {
  if (busy) return false;
  return signupVerifyCodeLooksIssued(code);
}
