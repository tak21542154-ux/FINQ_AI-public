/**
 * emailRule.ts — 폰 가입 화면의 이메일 규칙 (순수)
 *
 * ★새로 짓지 않았다 — 서버의 규칙을 그대로 옮긴 것이다★
 * `POST /api/auth/trial-signup`(과 `/api/auth/register`)은 둘 다
 * `auth_service.register_user()` 를 지나고, 그 첫 줄이
 * `lead_spam_guard.enforce_email(..., why=EMAIL_WHY_SIGNUP_NOTICE)` 다
 * (`alpha-backend/app/services/lead_spam_guard.py` · `auth_service.py:61`).
 * 이 파일의 정규식·자릿수·문장은 그것과 **글자 하나까지 같고**, 계약 시험이 두
 * 파일을 읽어 견주므로 갈라지는 날 깨진다(웹의 `emailRule.ts` 와 같은 방식).
 *
 * ★왜 화면에도 두나 — 폰 화면의 검사가 서버보다 «느슨했다»★
 * 종전 `app/signup.tsx` 의 검사는 한 줄이었다 ::
 *     if (email.trim() && !email.includes('@')) → Alert「올바른 이메일을 입력하세요.」
 * 그래서 `@` 만 있으면 다 통과했다 — `hong@gmail`(점 없음)·`hong@`(도메인 없음)·
 * `hong@@gmail.com`·101자 넘는 주소가 **화면에서는 멀쩡한 값**이었다. 서버는
 * 2026-10-01 부터 그것들을 422 로 돌려보낸다. 즉 고객은 **화면이 통과시킨 값으로**
 * 이름·아이디·비밀번호를 다 채우고 **휴대폰 인증번호까지 받아 쓴 뒤**에야
 * 「가입 실패」를 만났다. 인증번호는 하루 한도를 깎는다.
 *
 * ★그리고 늦게 말했다★ 그 한 줄은 [가입하기] 를 **누른 뒤** 뜨는 `Alert` 였다.
 * 이제 칸 아래에 치는 동안 적힌다 — 웹 무료체험 폼과 같은 모양이다.
 *
 * ★이 칸은 선택이다★ 비워 두면 아무 말도 하지 않고 [가입하기] 도 종전 그대로
 * 열려 있다 — 그 회는 서버가 더미 주소를 짓는다(`trial.py`). 적긴 적었는데 닿지
 * 않는 글자일 때만 막는다. ★종전에 되던 가입이 새로 막히는 회는 0건이다★ —
 * 여기서 막는 값은 **서버가 이미 422 로 돌려보내던 값** 뿐이다.
 */

/** 서버 `lead_spam_guard.EMAIL_MAX_LEN` 과 같은 값 (`User.email` 은 `String(100)`). */
export const EMAIL_MAX_LEN = 100;

/** 서버 `lead_spam_guard.EMAIL_RE` 와 같은 규칙. */
export const EMAIL_RE =
  /^[^\s@]+@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;

/** 서버 422 `detail` 의 첫 문장. */
export const EMAIL_FORMAT_NOTICE = '이메일 주소를 example@email.com 형식으로 적어 주세요.';

/** 서버 422 `detail` 의 첫 문장 — 너무 긴 회. */
export const EMAIL_TOO_LONG_NOTICE = `이메일 주소는 ${EMAIL_MAX_LEN}자까지 적을 수 있습니다.`;

/**
 * 서버 422 `detail` 의 둘째 문장 — ★가입용★(`EMAIL_WHY_SIGNUP_NOTICE`).
 *
 * 무료체험 신청서(`EMAIL_WHY_NOTICE`)와 **일부러 다르다**. 가입 고객은 아이디와
 * 비밀번호를 직접 정하므로 「아이디 안내 메일」은 값이 작고, 이 주소의 쓰임새는
 * **비밀번호를 잊었을 때 돌아올 유일한 길**이다.
 */
export const EMAIL_WHY_SIGNUP_NOTICE =
  '나중에 비밀번호를 잊으셨을 때 이 주소로만 재설정 링크를 보낼 수 있고, 이 주소로 로그인하실 수 있습니다.';

/** 비워 둔 것인가 — 공백만 친 회도 «안 적은 것» 이다(서버와 같은 판정). */
export function emailBlank(value: string): boolean {
  return value.trim().length === 0;
}

/** 이 값으로 가입이 접수되는가 — 서버와 같은 답을 낸다. 빈 값은 접수된다(선택 칸). */
export function emailOk(value: string): boolean {
  const v = value.trim();
  if (v.length === 0) return true;
  if (v.length > EMAIL_MAX_LEN) return false;
  return EMAIL_RE.test(v);
}

/**
 * 이메일 칸 아래에 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★«치는 중» 봐주기를 두지 않는다 — 휴대폰 칸과 일부러 다르다★
 * 이 값이 통과하지 못하면 [가입하기] 가 이 칸에서 걸린다. 아무 말도 안 하면 고객은
 * **왜 걸렸는지 모르는 채** 화면 앞에 선다(종전이 딱 그 모양이었다 — 누른 뒤에야
 * 「올바른 이메일을 입력하세요.」 한 줄이 떴고, 그 말은 «무엇이 올바른지»를
 * 말하지 않았다). 그래서 «비어 있지 않은데 통과 못 하는» 모든 회에 이유를 적는다.
 * 걸리는 값과 적힌 이유가 **항상 짝**이다. 비워 두는 회는 안 걸리므로 말이 없다.
 */
export function emailFieldNotice(value: string): string | null {
  const v = value.trim();
  if (v.length === 0) return null; // 선택 칸 — 비워 두는 것은 틀린 것이 아니다
  if (emailOk(v)) return null;

  if (v.length > EMAIL_MAX_LEN) {
    return `${EMAIL_TOO_LONG_NOTICE} ${EMAIL_WHY_SIGNUP_NOTICE}`;
  }
  return `${EMAIL_FORMAT_NOTICE} ${EMAIL_WHY_SIGNUP_NOTICE}`;
}
