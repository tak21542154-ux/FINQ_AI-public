/**
 * passwordResetForm — 폰 「비밀번호 찾기」의 **판정과 문구 한 벌** (순수 · 2026-09-25)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 * `app/login.tsx:477` 의 「비밀번호 찾기」는 **`onPress` 가 없는 `TouchableOpacity`**
 * 였다. 눌러도 아무 일도 일어나지 않는 «죽은 손잡이»다(같은 줄의 「아이디 찾기」도
 * 그렇다 — 그쪽은 백엔드 라우트가 0곳이라 이 조각이 손대지 않는다).
 *   · 백엔드에는 길이 **있다** — `app/api/routes/password_reset.py:186`
 *     `POST /api/auth/password/reset-request` · `:216` `/reset-confirm`.
 *   · PC 는 그 길을 이미 쓴다(`components/login/PasswordResetModal.tsx`).
 *   · 폰에서 부르는 자리는 **0곳**이었다(`git grep PasswordReset alpha-mobile` 0건).
 * 즉 폰만 쓰는 고객은 비밀번호를 잊으면 **앱 안에 길이 하나도 없었다.**
 *
 * ★새 어휘를 0줄 지었다★ 아래 문장은 전부 PC `PasswordResetModal` 이 같은 자리에서
 * 고객에게 이미 보내는 글자 그대로다. 같은 사정을 기기마다 다르게 말하면 둘 중
 * 하나가 곧 거짓이 된다 — 시험이 PC 원문을 그대로 물고 있다.
 *
 * ★판정을 화면에 두지 않는다★ `if` 를 화면에 흩어 두면 한쪽만 고쳐지는 날이 온다.
 */

/* ────────────────────────────────────────────────────────────────────────
 * 이메일 꼴 — 2026-10-03, 조각 `ᵈʳᵛ-ᵖʷʳᵉᵐʳᵘᵍᵉ` ㈚ (폰 몫)
 *
 * ★지어낸 문제가 아니다 — 소스로 셀고 node 로 재었다(추정 0건)★
 * 이 줄은 직전까지 제 정기식 한 줄이었고, 주석은 그것이 PC `emailLooksValid`
 * 와 같은 잔도라고 적었다. 그 PC 쪽은 같은 조각의 ㈛ 가 걷어냈으니
 * ★그 주석이 거짓이 됐다★. 남은 것이 이 사본 하나여서 집는다.
 *
 * ★여기서 막는 것은 ⟪서버가 ‹찾을 수조차 없는※ 꼴⟫ 뿐이다★
 * `POST /api/auth/password/reset-request` 는 user enumeration 방지로 ★찾든 못
 * 찾든 같은 새상한 웍얼★ 을 낸다(`password_reset.py:219`). 그래서 이 화면은
 * 종전 잔도를 지나간 주소에 `RESET_SENT_NOTE` 를 띄우고 ★코드 칸으로
 * 넘갔다★(`setStage('confirm')`). 제가 한 글자 잘못 찼다는 것을 이 화면에서
 * 알 길이 ★0곳★ 이었다.
 *   · 넷은 종전 잔도를 지나고 `emailOk` 는 거지리어낸다(node 로 재었다) ::
 *     `hong@gmail..com` · `hong@gmail.c` · `hong@gmail.c0m` · `hong@-gmail.com`
 *   · 101자 주소도 지나갔다 — `users.email` 이 `String(100)` 이라(`models.py:23`)
 *     그 주소는 DB 에 ★존재할 수 없고 반드시 못 찾는다★.
 *
 * ★새 잔도를 지지 않았다★ 판정·자릿수·첫 문장은 전부 가입 화면이 이미 쏘는
 * `emailRule` 한 벌에서 오고(그 한 벌은 백엔드 `lead_spam_guard` 와 같다),
 * 둘째 문장은 PC 조각이 지은 그 한 줄 그대로다 — 시험이 PC 원민을 무다.
 *
 * ★enumeration 방지는 한 줄도 안 건드린다★ 요직은 여전히 성공/실패를 가르지
 * 않고 「못 찾았다」를 새로 말하지 않는다. 등록 여부는 이 화면이 모를고,
 * 모르는 것을 말하지 않는다(§178).
 * ──────────────────────────────────────────────────────────────────────── */

import { EMAIL_MAX_LEN, EMAIL_FORMAT_NOTICE, EMAIL_TOO_LONG_NOTICE, emailOk } from './emailRule';

/** PC `PasswordResetModal:149` 과 같은 최소 길이. */
export const PASSWORD_MIN_LEN = 4;

export const RESET_EMAIL_FAULT = '올바른 이메일 주소를 입력해주세요.';
export const RESET_CODE_FAULT = '이메일로 받은 코드를 입력해주세요.';
export const RESET_PASSWORD_SHORT = '새 비밀번호는 4자 이상 입력해주세요.';
export const RESET_PASSWORD_MISMATCH = '새 비밀번호가 서로 일치하지 않습니다.';

/**
 * 둘째 문장 — PC `passwordResetEmailRule.RESET_EMAIL_WHY_NOTICE` 와 ★같은 값★ 이다.
 *
 * ★가입의 `EMAIL_WHY_SIGNUP_NOTICE` 를 여기 적으면 거짓이다★ 그 문장은
 * 「나중에 바꿀 링크를 보낼 수 있고 이 주소로 로그인하실 수 있다」는 ‹앞으로› 의
 * 말인데, 이 화면에서 그 주소로 가는 것은 ★지금 코드 하나★ 다. 시험이 못박는다.
 * 「보냈습니다」라고 단정하지도 않는다(§178) — 등록 여부는 이 화면이 모른다.
 */
export const RESET_EMAIL_WHY_NOTICE = '이 주소로 재설정 코드가 갑니다.';

/**
 * 코드를 보냈다는 안내 — ★존재 여부를 노출하지 않는다★
 * 서버가 `message` 를 주면 그것을 쓰고, 안 주면 이 문장이다(PC `:244` 그대로).
 * 「보냈습니다」라고 단정하지 않는 것이 요점이다 — 「등록된 이메일이면」이다(§178).
 */
export const RESET_SENT_NOTE =
  '등록된 이메일이면 재설정 코드를 보냈습니다. 메일함을 확인해주세요.';

/** 확정이 `ok` 가 아닌 회의 기본 문장(PC `:272` 그대로). */
export const RESET_CONFIRM_FAILED = '재설정에 실패했습니다. 코드를 다시 확인해주세요.';

/**
 * 이 칸 바로 아래에 ★누르기 전에★ 적힐 한 줄 — 적을 말이 없으면 `null`.
 *
 * ★비워 둔 회는 `null` 이다★ 화면을 여는 순간부터 붉은 줄이 서 있으면, 고객이
 * 아직 아무것도 안 했는데 틀렸다고 말하는 것이 된다. 그 회는 누른 뒤
 * `RESET_EMAIL_FAULT`(종전 글자 그대로) 의 몫이다 — 같은 말을 두 번 하지 않는다.
 *
 * ★자리채움 주소(`.local`)는 막지 않는다★ 형식은 맞다 — 그 주소가 제 계정에
 * 박혀 있는 고객이 그것을 치는 길을 막으면 안 된다(`emailRule` 과 같은 약속).
 * ★오타 도메인(`gmail.con`)은 통과한다★ 이 화면은 그것을 알 수 없다 — 모르면
 * 지어내지 않는다(§178). 그 고객을 돕는 길은 「휴대폰 본인확인」 탭이고, 이 화면이
 * 그것을 이미 짚는다(`RESET_EMAIL_NO_MAIL_NOTE`).
 */
export function resetEmailFieldNotice(email: string): string | null {
  const v = email.trim();
  if (v.length === 0) return null; // 비워 둔 회 — 종전 문장의 몫이다
  if (emailOk(v)) return null;

  if (v.length > EMAIL_MAX_LEN) {
    return `${EMAIL_TOO_LONG_NOTICE} ${RESET_EMAIL_WHY_NOTICE}`;
  }
  return `${EMAIL_FORMAT_NOTICE} ${RESET_EMAIL_WHY_NOTICE}`;
}

/**
 * 코드 요청 전에 막을 것 — 막을 것이 없으면 `null`.
 *
 * ★단추를 잠그는 것만으로 두지 않는다★ 잠금이 풀리는 길이 늘어도
 * ★말없이 서버로 나가지 않는다★. 글자는 칸 아래 줄과 ★같은 하나★ 다.
 */
export function resetRequestFault(email: string): string | null {
  if (email.trim().length === 0) return RESET_EMAIL_FAULT;
  return resetEmailFieldNotice(email);
}

/**
 * 새 비밀번호 두 칸을 막을 것 — 막을 것이 없으면 `null`.
 * 순서도 PC 와 같다(길이 → 일치). 두 잘못이 겹친 회에 다른 말을 하지 않는다.
 */
export function newPasswordFault(newPassword: string, confirmPw: string): string | null {
  if (newPassword.length < PASSWORD_MIN_LEN) return RESET_PASSWORD_SHORT;
  if (newPassword !== confirmPw) return RESET_PASSWORD_MISMATCH;
  return null;
}

/* ────────────────────────────────────────────────────────────────────────
 * 새 비밀번호 두 칸의 ★칸 아래 한 줄★ — 2026-10-03, 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ` ㊂-ⁿᵉʷ
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 * ⑴ ★이 두 칸은 누르기 전에 한 글자도 말하지 않았다★ `app/password-reset.tsx`
 *   `newPasswordFields` 는 ⟪라벨 + 칸⟫ 둘뿐이고 ★칸 아래 줄이 0곳★ 이었다.
 *   판정은 누른 뒤에만 돌았다(위 `newPasswordFault` → `resetConfirmFault`·
 *   `phoneConfirmFault`) — 그 `errorText` 상자는 ★두 칸보다 아래★ 에 있고
 *   ★한 회에 한 줄만★ 말한다.
 * ⑵ ★그래서 두 잘못이 겹친 고객은 두 번 눌러야 했다★ `newPasswordFault` 가
 *   길이에서 먼저 돌아오므로 ⟪누름 → 「4자 이상」 → 고침 → 누름 → 「일치하지
 *   않습니다」⟫ 다.
 * ⑶ ★바로 옆 형제 칸 셋은 진작부터 칸 아래에 적는다 — 이 두 칸만 0곳이었다★
 *   이메일 주소 칸(`resetEmailFieldNotice`) · 휴대폰 번호 칸
 *   (`resetPhoneFieldNotice`) · 이메일② 코드 칸(`resetCodeFieldNotice`).
 * ⑷ ★평문 토글은 0곳이 아니다 — 하나 있다(§178)★ 그 화면 `newPasswordFields` 의
 *   첫 칸에 눈 아이콘(`pwEye`·`showPw`)이 있고 `secureTextEntry={!showPw}` 로
 *   ★두 칸에 함께★ 걸린다. ⟪폰에는 평문 토글이 0곳⟫ 은 BACKLOG 의 거짓이고 이
 *   회차에 고쳐 적는다. ★그래도 토글은 ‹켜야 보이는 것›★ 이라 끈 채 치는 고객에게는
 *   이 줄이 가려진 두 칸을 견줄 유일한 길이다(PC 와 같은 까닭).
 *
 * ★새 잣대를 짓지 않았다★ `4` 는 위 `PASSWORD_MIN_LEN`(백엔드
 * `password_reset.py:87` `MIN_PASSWORD_LENGTH`)이고 두 문장은 위
 * `RESET_PASSWORD_SHORT`·`RESET_PASSWORD_MISMATCH` ★그대로★ 다 — 즉 누른 뒤 듣던
 * 글자와 ★0글자 다름★ 이고 PC `passwordResetNewPwRule` 와도 0글자 다르다.
 *
 * ★서버로 가는 값은 한 글자도 안 바뀐다★ 비밀번호는 ★털지 않는다★ — 서버가
 * `len(new_password)` 로 세고 `strip()` 을 0회 하므로, 털어서 세면 「    」 네 칸
 * 비밀번호가 ★화면에서만★ 막힌다.
 * ──────────────────────────────────────────────────────────────────────── */

/** 서버가 세는 자리 그대로 — ★털지 않는다★(`len(new_password)`). */
export function newPasswordLength(value: string | null | undefined): number {
  return (value ?? '').length;
}

/** 이 비밀번호로 재설정이 되는가 — 위 앞문(`length < PASSWORD_MIN_LEN`)과 같은 답. */
export function newPasswordLongEnough(value: string | null | undefined): boolean {
  return newPasswordLength(value) >= PASSWORD_MIN_LEN;
}

/**
 * 「새 비밀번호」 칸 ★아래★ 에 적을 한 줄. 적을 말이 없으면 `null`(=0픽셀).
 *
 * ★단계가 막 넘어온 회·비운 회는 한 글자도 없다★ 아직 아무것도 안 한 고객에게
 * 틀렸다고 말하는 것은 §178 위반이다 — 그 회는 종전처럼 누른 뒤 앞문이 막는다.
 */
export function newPasswordFieldNotice(value: string | null | undefined): string | null {
  const len = newPasswordLength(value);
  if (len === 0) return null; // 비운 회 — 종전 상자의 몫이다
  if (len >= PASSWORD_MIN_LEN) return null;
  return RESET_PASSWORD_SHORT;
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
 * 지금 눌러도 ★어긋남으로 막히는 회★ 다.
 */
export function confirmPasswordFieldNotice(
  newPassword: string | null | undefined,
  confirmPw: string | null | undefined,
): string | null {
  const pw = newPassword ?? '';
  const cf = confirmPw ?? '';
  if (cf.length === 0) return null; // 아직 안 건드린 회
  if (cf === pw) return null;
  if (cf.length < pw.length && pw.startsWith(cf)) return null; // 치는 도중이다
  return RESET_PASSWORD_MISMATCH;
}

/* ────────────────────────────────────────────────────────────────────────
 * 이메일② 「코드」 칸 — 2026-10-03, 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ` ㊁ (폰 몫)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 * ⑴ ★이 칸의 앞문은 ‹비었는가› 하나였다★ 바로 아래 `resetConfirmFault` 의 첫 줄이
 *   `if (!code.trim()) return RESET_CODE_FAULT` 하나고, 화면
 *   (`app/password-reset.tsx`)의 그 칸은 `onChangeText={setCode}` ·
 *   `maxLength` ★없음★ · 칸 아래 줄 ★0곳★ · [비밀번호 재설정] 은 `disabled={loading}`
 *   하나였다. 「12345」·「코드123456」 이 ★그대로 서버로 나갔다★.
 * ⑵ ★서버가 내는 코드는 언제나 숫자 여섯 자다★ `password_reset.py:130`
 *   `_new_code()` → `f"{secrets.randbelow(1_000_000):06d}"`. 즉 여섯 자 숫자가
 *   아닌 값은 ★맞을 수가 없다★.
 * ⑶ ★그런데 그 값이 깎는 것이 있었다★ 해시 대조에서 떨어지면
 *   `user.reset_attempts = (user.reset_attempts or 0) + 1`(`:302`) 이고
 *   `MAX_RESET_ATTEMPTS = 5`(`:86`) 가 차면 429 「재설정 시도 횟수를 초과했습니다.
 *   코드를 다시 요청해주세요.」 다. ★그 카운터는 새 코드를 받을 때까지 0으로
 *   돌아가지 않는다★(`:246` 이 발급 때만 0으로 둔다).
 * ⑷ ★같은 화면의 휴대폰 갈래는 진작부터 여섯 자를 센다★ `SMS_CODE_LEN` ·
 *   `phoneConfirmFault` 의 `!== SMS_CODE_LEN` · 칸의 `maxLength` · `replace(/\D/g,'')` ·
 *   칸 밑 `RESET_SMS_CODE_TTL_NOTE`. ★이 칸만 0번 셌다.★
 *
 * ★PC 가 먼저 세웠다 — 이것은 그 형제다★
 * `alpha-desktop/src/lib/passwordResetCodeRule.ts`(`42eff1d33`)와 ★같은 판정·같은
 * 글자★ 다. 시험이 그 PC 원문을 읽어 견준다.
 *
 * ★새 잣대·새 어휘를 짓지 않았다★ `6`·`5`·`15` 는 위 백엔드 상수고, 문장 둘은 PC
 * 형제가 이미 고객에게 보내는 글자 그대로다.
 *
 * ★enumeration 방지는 한 줄도 안 건드린다★ 막는 것은 ⟪서버가 맞다고 할 수조차 없는
 * 꼴⟫ 뿐이다. ⟪이 코드가 맞는가⟫ 는 이 한 벌이 모르고, 모르면 말하지 않는다(§178).
 * ──────────────────────────────────────────────────────────────────────── */

/** 서버가 발급하는 코드의 자릿수 — `password_reset.py:130` `_new_code` 의 `:06d`. */
export const RESET_CODE_LEN = 6;

/** 다섯 번 틀리면 잠긴다 — `password_reset.py:86` `MAX_RESET_ATTEMPTS`. */
export const RESET_CODE_MAX_ATTEMPTS = 5;

/** 이메일 코드 수명(분) — `password_reset.py:85` `RESET_CODE_TTL_MINUTES`. */
export const RESET_CODE_TTL_MINUTES = 15;

/**
 * 꼴이 어긋난 회의 한 줄 — PC `passwordResetCodeRule.RESET_CODE_SHAPE_NOTICE` 와
 * ★같은 값★ 이다(같은 고객이 두 기기를 번갈아 쓴다 · 시험이 PC 원문을 읽어 견준다).
 */
export const RESET_CODE_SHAPE_NOTICE = `이메일로 받은 코드 ${RESET_CODE_LEN}자리를 입력해주세요.`;

/**
 * 칸 밑에 늘 서 있는 줄 — ★수명과 남은 기회★. PC 형제와 같은 값이다.
 *
 * ★시간 잠금을 지어내지 않는다★ 이메일 갈래에 시계 잠금은 없고
 * (`phone_reset_locked_until` 은 휴대폰 전용) 서버가 그 회에 실제로 내는 말이
 * 「… 코드를 다시 요청해주세요.」(`:289`·`:306`)다 — 그래서 휴대폰 갈래의
 * `RESET_SMS_CODE_TTL_NOTE` 처럼 「15분간 잠깁니다」 라고 적으면 ★거짓★ 이다.
 */
export const RESET_CODE_TTL_NOTE =
  `코드는 ${RESET_CODE_TTL_MINUTES}분간 유효합니다. `
  + `${RESET_CODE_MAX_ATTEMPTS}회 실패 시 코드를 다시 요청해야 합니다.`;

/** 서버가 맞다고 할 수 있는 꼴인가 — 숫자 여섯 자. */
export function resetCodeLooksIssued(code: string): boolean {
  const v = (code ?? '').trim();
  if (v.length !== RESET_CODE_LEN) return false;
  // ★ASCII 숫자만이다★ `Number.isInteger` 류로 세면 전각 숫자(`１２３４５６`)·부호가
  //   섞여 들어 서버에서 떨어진다 — 그 회에 기회 하나가 깎인다.
  for (const ch of v) {
    if (ch < '0' || ch > '9') return false;
  }
  return true;
}

/**
 * 코드 칸 아래에 ★누르기 전에★ 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★비워 둔 회는 `null` 이다★ 단계가 막 넘어온 순간엔 칸이 비어 있다 — 거기에
 * 붉은 줄을 세우면 아직 아무것도 안 한 고객에게 틀렸다고 말하는 것이 된다. 그 회는
 * 누른 뒤 `RESET_CODE_FAULT`(종전 글자) 의 몫이다 — 이메일·번호 칸과 같은 규약이다.
 */
export function resetCodeFieldNotice(code: string): string | null {
  const v = (code ?? '').trim();
  if (v.length === 0) return null; // 비워 둔 회 — 종전 문장의 몫이다
  if (resetCodeLooksIssued(v)) return null;
  return RESET_CODE_SHAPE_NOTICE;
}

/**
 * 확정 전에 막을 것 — 코드가 먼저다(PC `:255` 그대로).
 *
 * ★단추를 잠그는 것만으로 두지 않는다★ 잠금이 풀리는 길이 늘어도 ★말없이 서버로
 * 나가 기회를 깎지 않는다★. 글자는 칸 아래 줄과 ★같은 하나★ 고, 비운 회의 글자는
 * ★종전 그대로★ 다.
 */
export function resetConfirmFault(
  code: string,
  newPassword: string,
  confirmPw: string,
): string | null {
  if (!code.trim()) return RESET_CODE_FAULT;
  const shape = resetCodeFieldNotice(code);
  if (shape) return shape;
  return newPasswordFault(newPassword, confirmPw);
}

export interface PasswordResetReply {
  ok?: unknown;
  message?: unknown;
}

export interface PasswordResetVerdict {
  /** 서버가 실제로 바꿨는가. */
  done: boolean;
  /** 못 바꾼 회에 화면이 적을 한 줄. 바꾼 회는 빈 문자열. */
  text: string;
}

/**
 * ★성공 위장 금지(§178)★ 예외가 안 났다고 성공으로 읽지 않는다 — 본문이
 * `{ok:false}` 여도 HTTP 는 200 일 수 있다(PC `:269` 이 「방어적」이라 적어 둔 그것).
 * 서버가 준 `message` 가 있으면 **그대로** 싣고, 없으면 지어내지 않고 기본 문장이다.
 */
export function passwordResetVerdict(
  res: PasswordResetReply | null | undefined,
): PasswordResetVerdict {
  const msg = typeof res?.message === 'string' ? res.message.trim() : '';
  if (res?.ok === true) return { done: true, text: '' };
  return { done: false, text: msg || RESET_CONFIRM_FAILED };
}

/**
 * 코드 요청 뒤 화면에 세울 안내 — 서버가 준 말이 있으면 그것, 없으면 한 벌 문장.
 * ★이 걸음에서는 성공/실패를 가르지 않는다★ 가르면 그 자체가 «그 이메일이
 * 등록돼 있다» 는 답이 된다(백엔드가 일부러 같은 답을 주는 이유다).
 */
export function passwordResetSentNote(res: PasswordResetReply | null | undefined): string {
  const msg = typeof res?.message === 'string' ? res.message.trim() : '';
  return msg || RESET_SENT_NOTE;
}

/* ────────────────────────────────────────────────────────────────────────
 * 휴대폰(SMS) 갈래 — 2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺¹` ⑴
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
 *   · 무료체험 가입은 **이메일이 선택 항목**이다(`TrialSignupPayload.email?` ·
 *     PC `PasswordResetModal:509` 이 「가입 시 이메일을 입력하지 않으셨다면 코드를
 *     받을 수 없습니다 → 휴대폰 본인확인 탭을 이용해주세요」라고 이미 적는다).
 *   · 그래서 **이메일 없이 가입한 고객은 폰에서 비밀번호를 되찾을 길이 0곳**이었다.
 *     위 이메일 갈래는 그 고객에게 코드를 보낼 곳이 없다.
 *   · 길은 있었다 — 백엔드 `password_reset.py:356`(`/reset-by-phone/request`)·
 *     `:402`(`/reset-by-phone/confirm`). PC 는 이 갈래를 **기본값**으로 쓴다
 *     (`PasswordResetModal:61` `useState<Method>('phone')`).
 *   · 폰에서 부르는 자리만 0곳이었다.
 *
 * ★새 어휘를 0줄 지었다★ 아래 문장은 전부 PC `PasswordResetModal` 원문 그대로고,
 *   시험이 PC 소스에서 그 글자를 직접 확인한다.
 *
 * ★존재 여부를 노출하지 않는다★ 요청 걸음은 성공/실패를 안 가른다 — 백엔드가
 *   일치·불일치·잠금·쿨다운에 **같은 답**을 주는 그 까닭 그대로다(enumeration 방지).
 * ──────────────────────────────────────────────────────────────────────── */

/** PC `:187` 과 같은 잣대 — 숫자만 세어 9자리 미만이면 막는다(하이픈은 센다고 안 친다). */
export const PHONE_MIN_DIGITS = 9;

/** 백엔드가 6자리로 발급한다(`password_reset.py` `_new_code`). PC `:204` 와 같은 잣대. */
export const SMS_CODE_LEN = 6;

/** SMS 과금 폭탄 방지 — 백엔드 `PHONE_RESEND_COOLDOWN_SEC` 와 같은 값(PC `:173`). */
export const SMS_RESEND_COOLDOWN_SEC = 60;

/**
 * ─── 재설정 첫 칸이 «무엇을» 받는지 말하는 말 (2026-10-01, 조각 `ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ¹` ㈎) ───
 *
 * ★앞 조각이 일부러 「아이디」로 두었고, 그 이유가 사라졌다★
 * `ᵈʳᵛ-ˡᵍⁿᵉᵐᵃⁱˡ¹` 은 로그인 칸만 「아이디 또는 이메일」로 바꾸고 이 화면은 「아이디」
 * 그대로 두었다 — 그때는 `reset-by-phone` 이 `User.username` 한 칸만 봤기 때문이다.
 * 그 다음 조각(`ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ` · `da233ea78`)이 그 두 라우트를 로그인과 **똑같은**
 * `resolve_login_user` 로 바꿨다(`password_reset.py:435`·`:496`). 이제는 거꾸로 —
 * **화면이 사실보다 좁게 말하고 있다.**
 *
 * ★왜 그 한 낱말이 고객을 막는가★ 홈페이지 무료체험 고객은 아이디를 고른 적이 없다
 * (`trial.py:_generate_username` 이 서버가 짓는다). 이 SMS 갈래는 그 고객이 계정으로
 * 돌아올 **유일한 문**인데(폰은 이 탭이 기본이다), 첫 칸이 「아이디」라고만 하면 제가
 * 아는 이메일을 넣어도 된다는 것을 알 길이 0개다.
 *
 * ★PC 와 글자까지 같다★ `alpha-desktop/src/lib/loginIdInput.ts` 의 `RESET_ID_LABEL`·
 * `RESET_ID_PLACEHOLDER`·`RESET_ID_BLANK_NOTE` 와 같은 값이다 — 같은 고객이 두 기기를
 * 번갈아 쓴다.
 *
 * ★이메일 갈래에는 안 쓴다★ `reset-request`/`reset-confirm` 의 `{email}` 칸은 여전히
 * 이메일만 받는다(§178 — 받는다고 안 적은 것을 받는다고 말하지 않는다).
 */

/** 휴대폰 갈래 첫 칸의 이름표. */
export const RESET_ID_LABEL = '아이디 또는 이메일';

/** 그 칸의 흐린 글씨(placeholder). */
export const RESET_ID_PLACEHOLDER = '아이디 또는 이메일 입력';

/** 그 칸을 비워 두고 누른 회에 내는 말(종전 「아이디를 입력해주세요.」). */
export const RESET_USERNAME_FAULT = '아이디(또는 이메일)를 입력해주세요.';
export const RESET_PHONE_FAULT = '가입 시 입력한 휴대폰 번호를 정확히 입력해주세요.';
/* ★자릿수 사본을 걷어낸다 — 고객이 읽는 글자는 0건 바뀜★ 종전엔 이 문장에 `6` 이
   박혀 있어 `SMS_CODE_LEN` 과 어긋날 수 있었다(PC 형제 `SMS_CODE_FAULT` 와 같은 꼴). */
export const RESET_SMS_CODE_FAULT = `SMS로 받은 인증번호 ${SMS_CODE_LEN}자리를 입력해주세요.`;

/** 인증번호를 보냈다는 안내 — ★단정하지 않는다★ 「등록된 정보와 일치하면」이다(PC `:171`). */
export const RESET_SMS_SENT_NOTE = '등록된 정보와 일치하면 인증번호를 발송했습니다.';

/** 확정이 `ok` 가 아닌 회의 기본 문장(PC `:222` 그대로). */
export const RESET_SMS_CONFIRM_FAILED = '재설정에 실패했습니다. 인증번호를 다시 확인해주세요.';

/** 요청 칸 아래 한 줄(PC `:457`) — SNS 가입자는 애초에 비밀번호가 없다. */
export const RESET_SMS_REQUEST_HINT =
  '가입 시 입력한 휴대폰 번호와 일치하면 SMS로 인증번호가 발송됩니다. '
  + 'SNS(카카오·네이버·구글)로 가입하셨다면 SNS 버튼으로 로그인하세요.';

/** 확인 칸 아래 한 줄(PC `:494`) — 백엔드의 만료·잠금과 같은 수다. */
export const RESET_SMS_CODE_TTL_NOTE = '인증번호는 5분간 유효합니다. 5회 실패 시 15분간 잠깁니다.';

/**
 * 이 화면에 실재하는 **휴대폰 갈래 탭의 이름** 한 벌.
 *
 * ★왜 상수인가★ 이 이름을 가리키는 자리가 이제 둘이다 — 아래
 * `RESET_EMAIL_NO_MAIL_NOTE` 와, 「아이디를 잊으셨나요?」 안내의 ⑵ 줄
 * (`findIdGuide('passwordReset')`, 2026-09-25 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺³` 의 폰 몫).
 * 탭 이름이 바뀌는 날 두 곳이 갈리면 **없는 손잡이를 찾게 만든다**(`ᵈʳᵛ-n` 규약).
 * 화면의 탭에는 이모지(📱)가 붙지만 **읽어 주는 문장에는 안 붙인다** — 종전
 * `RESET_EMAIL_NO_MAIL_NOTE` 가 이미 그렇게 적고 있었고, 글자를 한 자도 안 바꾼다.
 */
export const RESET_PHONE_TAB_NAME = '휴대폰 본인확인';

/**
 * 이메일 갈래 맨 위 안내(PC `:509`) — ★이 한 줄이 이 조각의 까닭이다★
 * 이메일 없이 가입한 고객을 **되는 길**로 보낸다. 가리키는 이름은 이 화면에
 * 실제로 있는 탭 이름이다(`ᵈʳᵛ-n` 규약 — 기기마다 실재하는 손잡이로 적는다).
 */
export const RESET_EMAIL_NO_MAIL_NOTE =
  `가입 시 이메일을 입력하지 않으셨다면 코드를 받을 수 없습니다 — 위 「${RESET_PHONE_TAB_NAME}」 탭을 이용해주세요.`;

/**
 * 번호 칸 바로 아래에 ★누르기 전에★ 적힐 한 줄 — 적을 말이 없으면 `null`.
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-03 · 추측 0건)★
 * ⑴ ★이 화면은 이 탭으로 열린다★ `password-reset.tsx` `useState<Method>('phone')` —
 *   무료체험 가입은 이메일이 ★선택★ 이라 이메일 코드를 못 받는 고객이 있고, 그래서
 *   폰은 이 탭이 기본이다. 비밀번호를 잊은 고객이 ★가장 먼저 보는 칸★ 이 이 번호 칸이다.
 * ⑵ ★그런데 누르기 전에 말해 주는 자리가 ★0곳★ 이었다★ 번호 칸 아래는 비어 있고
 *   [인증번호 받기] 는 `disabled={loading}` 하나여서 ★언제나 눌리는 모양★ 이었다.
 *   바로 아래 「이메일」 탭은 같은 날(`e214c8559`)부터 칸 아래 한 줄
 *   (`resetEmailFieldNotice`) + 단추 잠금을 ★둘 다★ 갖고 있다 —
 *   ★보조문만 갖고 기본문은 없었다.★
 * ⑶ ★눌렀을 때 듣는 말이 «자릿수» 가 아니라 «일치» 였다★ 앞문(`phoneRequestFault`)이
 *   그 회에 내는 글자가 `RESET_PHONE_FAULT`(「가입 시 입력한 휴대폰 번호를 정확히
 *   입력해주세요.」) 다. 번호를 ★덜 적었을 뿐★ 인 고객은 그 말을 «내 계정은 다른
 *   번호인가» 로 읽고 돌아서는데, 이 탭은 enumeration 방지 때문에 ⟪맞았는지⟫ 를
 *   ★영원히 말할 수 없는 탭★ 이다(`password_reset.py`
 *   `_GENERIC_PHONE_REQUEST_MESSAGE` — 찾든 못 찾든 같은 응답).
 *
 * ★PC 가 2026-10-03 에 먼저 세웠다 — 이것은 그 형제다★
 * `alpha-desktop/src/lib/passwordResetPhoneRule.passwordResetPhoneFieldNotice`
 * (`408b51b77`)와 ★같은 판정·같은 글자★ 다. 시험이 PC 원문을 읽어 견준다.
 *
 * ★비워 둔 회는 `null` 이다★ 화면을 연 순간부터 붉은 줄이 서 있으면 고객이 아직
 * 아무것도 안 했는데 틀렸다고 말하는 것이 된다 — 이메일 칸과 같은 규약이고,
 * 그 회는 누른 뒤 앞문(`phoneRequestFault`)의 몫이다.
 *
 * ★형식(011·016·02)은 보지 않는다★ 보는 것은 ★자릿수 하나★ 다. 이 화면은
 * ⟪그 번호가 이 계정의 번호인가⟫ 를 알 수 없고, 모르는 것은 말하지 않는다(§178).
 *
 * ★자릿수는 9 다 — 가입 칸의 10 을 들이지 않았다★ 10 은 ⟪SMS 인증번호를 받을 수
 * 있는가⟫(`phone-verify/request`)의 문이고 이 화면의 문은 ⟪서버가 재설정 요청을
 * 들여다보는가⟫ 다(`password_reset.py` 두 라우트의 `len(phone_in) >= 9`).
 * 10 을 들이면 ★가입 칸이 10 을 세기 전에 9자리로 박힌 옛 회원★, 즉 이 화면이
 * 있어야 하는 바로 그 고객을 우리가 막는 것이 된다(§178).
 */
export function resetPhoneFieldNotice(phone: string): string | null {
  const digits = phoneDigits(phone);
  if (digits.length === 0) return null; // 비워 둔 회 — 앞문의 몫이다
  if (digits.length >= PHONE_MIN_DIGITS) return null;
  return RESET_PHONE_FAULT;
}

/** 인증번호 요청 전에 막을 것 — 막을 것이 없으면 `null`. 순서도 PC 와 같다(아이디 → 번호). */
export function phoneRequestFault(username: string, phone: string): string | null {
  if (!username.trim()) return RESET_USERNAME_FAULT;
  if (phoneDigits(phone).length < PHONE_MIN_DIGITS) return RESET_PHONE_FAULT;
  return null;
}

/** 숫자만 남긴다 — 백엔드 `_digits` 와 같은 잣대라 하이픈을 쳐도 같은 답이다. */
export function phoneDigits(phone: string): string {
  return (phone ?? '').replace(/\D/g, '');
}

/**
 * 휴대폰② 인증번호 칸 아래에 ★누르기 전에★ 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★형제 이메일② 와 같은 꼴 판정 하나를 본다★ `resetCodeLooksIssued` — 두 갈래의
 * 코드는 같은 백엔드 `_new_code` 가 내는 ★숫자 여섯 자★ 다(`password_reset.py:130`).
 *
 * ★비워 둔 회는 `null` 이다★ 단계가 막 넘어온 순간엔 칸이 비어 있다 — 그 회는 누른 뒤
 * `RESET_SMS_CODE_FAULT`(종전 글자) 의 몫이고, 글자는 이 줄과 ★같은 하나★ 다.
 *
 * ★⟪이 번호가 맞는가⟫ 는 모르고 말하지 않는다(§178)★ 막는 것은 서버가 맞다고 할
 * 수조차 없는 꼴 뿐이다 — 틀린 번호가 `phone_reset_attempts` 를 깎는 것·다섯이 차면
 * 15분 잠기는 것은 ★종전 그대로★ 다.
 */
export function smsCodeFieldNotice(code: string): string | null {
  const v = (code ?? '').trim();
  if (v.length === 0) return null; // 비워 둔 회 — 종전 문장의 몫이다
  if (resetCodeLooksIssued(v)) return null;
  return RESET_SMS_CODE_FAULT;
}

/**
 * 확정 전에 막을 것 — 인증번호가 먼저다(PC `:203`). 그 뒤는 이메일 갈래와 **같은 한 벌**이다.
 *
 * ★단추를 잠그는 것만으로 두지 않는다★ 자동완성·엔터로 잠금이 풀려도 ★종전과 같은
 * 글자★ 로 막는다. 칸이 `replace(/[^0-9]/g, '')` 로 숫자만 담으므로 ⟪길이 6 인데
 * 숫자가 아닌 값⟫ 은 이 칸에 애초에 담기지 않는다 — 답은 종전 `length !== SMS_CODE_LEN`
 * 과 ★모든 값에서 같다★(시험이 전수로 견준다).
 */
export function phoneConfirmFault(
  code: string,
  newPassword: string,
  confirmPw: string,
): string | null {
  if (!resetCodeLooksIssued(code)) return RESET_SMS_CODE_FAULT;
  return newPasswordFault(newPassword, confirmPw);
}

/** 인증번호 요청 뒤 화면에 세울 안내 — 서버가 준 말이 있으면 그것, 없으면 한 벌 문장. */
export function passwordResetSmsSentNote(res: PasswordResetReply | null | undefined): string {
  const msg = typeof res?.message === 'string' ? res.message.trim() : '';
  return msg || RESET_SMS_SENT_NOTE;
}

/** ★성공 위장 금지(§178)★ 이메일 갈래와 같은 판정이고, 기본 문장만 이 갈래 것이다. */
export function passwordResetSmsVerdict(
  res: PasswordResetReply | null | undefined,
): PasswordResetVerdict {
  const msg = typeof res?.message === 'string' ? res.message.trim() : '';
  if (res?.ok === true) return { done: true, text: '' };
  return { done: false, text: msg || RESET_SMS_CONFIRM_FAILED };
}

/* ───────────────────────────────────────────────────────────────────────────
 * 재전송 손잡이 — ★두 갈래가 같은 한 벌을 쓴다★ (2026-10-03, 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳˢⁿᵈ` ㊁)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★
 * ⑴ 폰 `app/password-reset.tsx` 의 ★이메일② 에는 재전송 손잡이가 0개★ 였다.
 *   휴대폰② 는 진작부터 갖고 있다(「인증번호 재전송」 + 60초 카운트다운 `resendLeft`).
 * ⑵ ★그런데 이 화면이 고객에게 시키는 일이 바로 «코드를 다시 요청» 이다★
 *   · 서버 429 :: 「재설정 시도 횟수를 초과했습니다. ★코드를 다시 요청해주세요.★」
 *     (`password_reset.py:288`·`:305`)
 *   · 서버 400 :: 「재설정 코드가 만료되었습니다. ★다시 요청해주세요.★」(`:297`)
 *   · 이 화면이 코드 칸 밑에 적는 줄 :: 「5회 실패 시 ★코드를 다시 요청★ 해야 합니다.」
 *     (`RESET_CODE_TTL_NOTE`)
 *   ★그 말이 가리키는 손잡이가 0개였다.★
 * ⑶ ★그 한 번이 돌려주는 것 — 서버가 이미 그렇게 짜여 있다★
 *   `POST /api/auth/password/reset-request` 는 부를 때마다 새 코드를 내고
 *   ★`user.reset_attempts = 0`★ 으로 되돌린다(`password_reset.py:246`). 즉 다섯이
 *   차서 429 로 막힌 고객을 ★푸는 유일한 길★ 이 이 호출이다.
 *
 * ★새 어휘 0단어★ 「재설정 코드」 는 이 갈래가 이미 쓰는 말이고(「재설정 코드 받기」),
 * 「재전송 (N초 후 가능)」 꼴은 형제 휴대폰② 글자 ★그대로★ 다. PC 형제
 * `alpha-desktop/src/lib/passwordResetResend.ts` 와도 ★같은 글자★ 다(시험이 견준다).
 * ─────────────────────────────────────────────────────────────────────────── */

/** 휴대폰② 손잡이 글자 — ★종전 그대로★ 다. */
export const SMS_RESEND_NOUN = '인증번호';

/** 이메일② 손잡이 글자 — ★이 갈래가 이미 쓰는 말★ 이다(「재설정 코드 받기」). */
export const RESET_CODE_RESEND_NOUN = '재설정 코드';

/**
 * 이메일② 재전송 쿨다운(초) — ★형제와 같은 값★ 이다.
 *
 * ★백엔드에 이메일 쪽 쿨다운은 0줄이다(§178 — 없는 것을 있다고 적지 않는다)★
 * `reset-request` 는 부를 때마다 바로 새 코드를 낸다. 이 60초는 ⟪메일 폭탄⟫ 을 막는
 * ★화면 쪽 문★ 이고, 그래서 형제(SMS 과금 · `SMS_RESEND_COOLDOWN_SEC`)와 같은 값으로
 * 둔다 — 다르게 두면 같은 화면의 두 손잡이가 다른 속도로 풀리고 고객이 그 차이를
 * 물을 자리가 0곳이다. PC 형제 `RESET_RESEND_COOLDOWN_SEC` 도 같은 값이다.
 */
export const RESET_CODE_RESEND_COOLDOWN_SEC = SMS_RESEND_COOLDOWN_SEC;

/**
 * 재전송 손잡이에 적을 글자(PC `passwordResetResend.resendLabel` 과 같은 규약).
 * ★남은 시간을 지어내지 않는다★ 0 이하·숫자가 아니면 바로 누를 수 있다고만 말한다.
 *
 * 남은 초는 ★올림★ 이다 — 0.2초가 남았는데 「0초 후 가능」 이라 적으면서 잠겨 있는
 * 것이 거짓이다.
 */
export function resendLabel(noun: string, secondsLeft: number): string {
  const left = Number.isFinite(secondsLeft) ? Math.ceil(secondsLeft) : 0;
  return left > 0 ? `${noun} 재전송 (${left}초 후 가능)` : `${noun} 재전송`;
}

/**
 * 휴대폰② 손잡이 글자(PC `:491` 그대로 · ★종전에서 0글자 바뀜★).
 */
export function smsResendLabel(secondsLeft: number): string {
  return resendLabel(SMS_RESEND_NOUN, secondsLeft);
}

/** 이메일② 손잡이 글자 — 형제와 ★같은 꼴★ 이고 낱말 하나만 이 갈래의 말이다. */
export function resetCodeResendLabel(secondsLeft: number): string {
  return resendLabel(RESET_CODE_RESEND_NOUN, secondsLeft);
}

/**
 * 지금 재전송을 누를 수 있는가 — 보내는 중이거나 쿨다운이면 안 된다(PC `:194`).
 *
 * ★두 자리가 같은 답을 봐야 한다★ `disabled` 와 손잡이 안쪽 앞문이 같은 판정을
 * 보지 않으면, 잠긴 단추가 말없이 한 통 더 보내는 날이 온다.
 */
export function resendReady(secondsLeft: number, loading: boolean): boolean {
  return !loading && !(Number.isFinite(secondsLeft) && secondsLeft > 0);
}

/** 휴대폰② 판정 — ★종전에서 0줄 바뀜★ 이다(한 벌로 옮겨졌을 뿐). */
export function smsResendReady(secondsLeft: number, loading: boolean): boolean {
  return resendReady(secondsLeft, loading);
}
