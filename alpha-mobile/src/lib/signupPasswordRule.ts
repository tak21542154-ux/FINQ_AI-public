/**
 * signupPasswordRule.ts — 폰 「회원가입」 비밀번호 두 칸의 앞문 (순수)
 *   (2026-10-03 · 조각 `ᵈʳᵛ-ˢᵘᵖʷᵈᶜᶠᵐ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 * 이 화면에서 「누르기 전에 말해 주는 자리」를 가진 칸은 **둘**이었다 ::
 *   · 이메일 — `emailFieldNotice(email)`  (`app/signup.tsx:199` · 칸 아래 `:339`)
 *   · 휴대폰 — `signupPhoneFieldNotice(phone)` (`:201` · 칸 아래 `:369`)
 * 그리고 **비밀번호·비밀번호 확인 두 칸은 0곳**이었다 — 두 칸이 말하는 때는
 * [가입하기] 를 **누른 뒤** 뜨는 `Alert` 하나뿐이었다 ::
 *
 *     if (!pw || pw.length < 6) return Alert.alert('비밀번호', '비밀번호는 6자 이상이어야 합니다.');
 *     if (pw !== pwConfirm) return Alert.alert('비밀번호 불일치', '비밀번호 확인이 일치하지 않습니다.');
 *
 * ★그 두 칸은 이 화면에서 ‹보여 주기› 가 0곳이다★ 둘 다 `secureTextEntry` 이고
 * 눈 아이콘(평문 토글)이 **없다**(PC 가입 창에는 `showPw` 가 있다 —
 * `alpha-desktop/.../TrialSignupModal.tsx`). 즉 확인 칸의 오타는 **보이지 않는다**.
 * 그래서 고객이 겪던 길은 이랬다 ::
 *   ⑴ 비밀번호 두 칸을 채운다(둘 다 ●●●●●● — 다른지 알 길이 0개)
 *   ⑵ 스크롤을 내려 약관 세 줄을 읽고 체크한다 — 그 사이 두 칸은 **화면 밖**이다
 *   ⑶ [가입하기] 를 누른다 → 「비밀번호 확인이 일치하지 않습니다.」
 *   ⑷ 위로 올라가도 **어느 칸이 틀렸는지 말해 주는 자리가 없다** — 둘을 다 지우고
 *      다시 친다. 그 회에 휴대폰 인증번호는 이미 받아 쓴 뒤다(하루 한도를 깎는다).
 *
 * ★새 정책·새 문장·새 자릿수를 0개 지었다★ 자릿수는 이 화면이 이미 쓰던 `6`(앞문의
 * `pw.length < 6` 과 비밀번호 칸 placeholder 「6자 이상」 — **사본이 둘이었다**)을
 * 한 벌로 모은 것이고, 문장 둘은 위 `Alert` 본문 **그대로**다. 그래서 이 조각으로
 * **새로 막히는 가입은 0건**이다 — 종전에 [가입하기] 가 막던 그 두 회에, 누르기 전에
 * 같은 글자를 한 줄 먼저 적는 것뿐이다.
 *
 * ★「재설정」 창의 한 벌(`passwordResetForm.newPasswordFault`)을 들이지 않는다★
 * 그쪽은 4자이고 문장도 다르다(「새 비밀번호는 4자 이상 입력해주세요.」 ·
 * 「새 비밀번호가 서로 일치하지 않습니다.」). 들이면 이 화면의 잣대가 **느슨해지고**
 * (6자→4자) 고객이 보던 글자가 바뀐다 — 어느 쪽으로 맞출지는 사람이 정할 몫이다.
 * 서버 `auth.py` `_trial_signup_core` 는 `len(data.password) < 4` 이므로 이 화면이
 * **더 조이는 쪽**이고, 그 상태는 종전과 한 글자도 다르지 않다.
 */

/** 이 화면이 이미 쓰던 자릿수 — 앞문과 placeholder 의 사본 둘을 모은 한 벌. */
export const SIGNUP_PASSWORD_MIN_LEN = 6;

/** 비밀번호 칸 placeholder — 종전 글자 그대로(「6자 이상」). */
export const SIGNUP_PASSWORD_PLACEHOLDER = `${SIGNUP_PASSWORD_MIN_LEN}자 이상`;

/** 종전 `Alert` 본문 그대로 — 0글자 바뀜. */
export const SIGNUP_PASSWORD_SHORT_NOTICE =
  `비밀번호는 ${SIGNUP_PASSWORD_MIN_LEN}자 이상이어야 합니다.`;

/** 종전 `Alert` 본문 그대로 — 0글자 바뀜. */
export const SIGNUP_PASSWORD_MISMATCH_NOTICE = '비밀번호 확인이 일치하지 않습니다.';

/** 이 값으로 [가입하기] 가 지나가는가 — 종전 앞문과 같은 답을 낸다. */
export function signupPasswordOk(pw: string | null | undefined): boolean {
  return (pw ?? '').length >= SIGNUP_PASSWORD_MIN_LEN;
}

/**
 * 비밀번호 칸 **아래**에 적을 한 줄. 적을 말이 없으면 `null`(=0픽셀).
 *
 * ★빈 회는 한 글자도 없다★ 창을 막 열었을 때·지웠을 때 아무 말도 하지 않는다 —
 * 빈 칸의 몫은 종전처럼 [가입하기] 앞문이 말한다(`signupPasswordFault`).
 * ★한 글자라도 쳤는데 모자란 회에만 말한다★ 그리고 그 글자는 누르면 듣던 그 문장이다.
 */
export function signupPasswordFieldNotice(pw: string | null | undefined): string | null {
  const v = pw ?? '';
  if (v.length === 0) return null;
  if (signupPasswordOk(v)) return null;
  return SIGNUP_PASSWORD_SHORT_NOTICE;
}

/**
 * 확인 칸 **아래**에 적을 한 줄. 적을 말이 없으면 `null`(=0픽셀).
 *
 * ★확인 칸을 아직 안 건드린 회는 0픽셀이다★ 위 칸만 채운 회에 「일치하지 않습니다」를
 * 적으면 **아직 틀리지 않은 고객에게 틀렸다고 말하는 것**이다(§178). 그 회를 막는 것은
 * 종전처럼 앞문이 한다(`signupPasswordConfirmFault`).
 * ★치는 동안 다르면 말한다★ 두 칸이 다른 것은 이 화면 밖에서는 **영원히 보이지 않는다**
 * (둘 다 `secureTextEntry` · 평문 토글 0곳).
 */
export function signupPasswordConfirmFieldNotice(
  pw: string | null | undefined,
  confirm: string | null | undefined,
): string | null {
  const c = confirm ?? '';
  if (c.length === 0) return null;
  if ((pw ?? '') === c) return null;
  return SIGNUP_PASSWORD_MISMATCH_NOTICE;
}

/**
 * [가입하기] 앞문 — 비밀번호 칸. 막을 말이 없으면 `null`.
 * 종전 `if (!pw || pw.length < 6)` 과 **같은 회를 같은 문장으로** 막는다.
 */
export function signupPasswordFault(pw: string | null | undefined): string | null {
  return signupPasswordOk(pw) ? null : SIGNUP_PASSWORD_SHORT_NOTICE;
}

/**
 * [가입하기] 앞문 — 확인 칸. 막을 말이 없으면 `null`.
 * 종전 `if (pw !== pwConfirm)` 과 **같은 회를 같은 문장으로** 막는다 —
 * 확인 칸을 비워 둔 회도 종전처럼 여기서 걸린다(칸 아래 줄은 0픽셀이다).
 */
export function signupPasswordConfirmFault(
  pw: string | null | undefined,
  confirm: string | null | undefined,
): string | null {
  return (pw ?? '') === (confirm ?? '') ? null : SIGNUP_PASSWORD_MISMATCH_NOTICE;
}
