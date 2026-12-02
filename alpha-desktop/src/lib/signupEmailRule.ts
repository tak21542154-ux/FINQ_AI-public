/**
 * signupEmailRule.ts — PC 「7일 무료체험」 가입 창의 이메일 규칙 (순수)
 *
 * ★새로 짓지 않았다 — 폰이 이미 고친 것을 그대로 옮긴 것이다★
 * `POST /api/auth/trial-signup`은 `auth_service.register_user()`를 지나고, 그 첫
 * 줄이 `lead_spam_guard.enforce_email(..., why=EMAIL_WHY_SIGNUP_NOTICE)`다
 * (`alpha-backend/app/services/lead_spam_guard.py` · `auth_service.py`).
 * 이 파일의 정규식·자릿수·문장은 그것과 **글자 하나까지 같다** — 폰
 * `alpha-mobile/src/lib/emailRule.ts`와 쌍둥이다(새 어휘 0단어).
 *
 * ★왜 이 창에도 두나(2026-11-02 토니 실측)★ `TrialSignupModal.tsx`에는
 * 이메일을 입력할 칸이 **0곳**이었다 — 이름·연락처·아이디·비밀번호뿐이다.
 * 그래서 PC로 가입한 고객은 전부 서버가 짓는 자리채움 주소
 * (`{아이디}@trial.alpha-system.local`)를 받았다. 그 주소는 진짜가 아니라서
 * **카카오/네이버/구글의 검증된 진짜 이메일과 영원히 매칭되지 않는다** —
 * 같은 사람이 나중에 소셜 로그인을 하면 새 계정이 하나 더 생긴다(소셜 로그인
 * 쪽 매칭 로직 자체는 `social_auth.py`의 `_get_or_create_user`가 이미 올바르게
 * 짜여 있다 — 비교할 진짜 이메일이 애초에 없었던 것이 문제다).
 *
 * ★이 칸은 선택이다★ 비워 두면 아무 말도 하지 않고 [무료체험 시작하기]도 종전
 * 그대로 열려 있다 — 그 회는 서버가 여전히 더미 주소를 짓는다. 적긴 적었는데
 * 닿지 않는 글자일 때만 막는다. ★종전에 되던 가입이 새로 막히는 회는 0건이다★ —
 * 여기서 막는 값은 **서버가 이미 422로 돌려보내던 값** 뿐이다.
 */

/** 서버 `lead_spam_guard.EMAIL_MAX_LEN`과 같은 값 (`User.email`은 `String(100)`). */
export const EMAIL_MAX_LEN = 100

/** 서버 `lead_spam_guard.EMAIL_RE`와 같은 규칙. */
export const EMAIL_RE =
  /^[^\s@]+@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/

/** 서버 422 `detail`의 첫 문장. */
export const EMAIL_FORMAT_NOTICE = '이메일 주소를 example@email.com 형식으로 적어 주세요.'

/** 서버 422 `detail`의 첫 문장 — 너무 긴 회. */
export const EMAIL_TOO_LONG_NOTICE = `이메일 주소는 ${EMAIL_MAX_LEN}자까지 적을 수 있습니다.`

/**
 * 서버 422 `detail`의 둘째 문장 — ★가입용★(`EMAIL_WHY_SIGNUP_NOTICE`).
 * 가입 고객은 아이디와 비밀번호를 직접 정하므로, 이 주소의 쓰임새는
 * **비밀번호를 잊었을 때 돌아올 유일한 길**이다(폰과 글자까지 같다).
 */
export const EMAIL_WHY_SIGNUP_NOTICE =
  '나중에 비밀번호를 잊으셨을 때 이 주소로만 재설정 링크를 보낼 수 있고, 이 주소로 로그인하실 수 있습니다.'

/** 비워 둔 것인가 — 공백만 친 회도 «안 적은 것»이다(서버와 같은 판정). */
export function emailBlank(value: string): boolean {
  return value.trim().length === 0
}

/** 이 값으로 가입이 접수되는가 — 서버와 같은 답을 낸다. 빈 값은 접수된다(선택 칸). */
export function emailOk(value: string): boolean {
  const v = value.trim()
  if (v.length === 0) return true
  if (v.length > EMAIL_MAX_LEN) return false
  return EMAIL_RE.test(v)
}

/**
 * 이메일 칸 아래에 적을 한 줄. 적을 말이 없으면 `null`.
 * 비워 두는 회는 안 걸리므로 말이 없다 — 걸리는 값과 적힌 이유가 항상 짝이다.
 */
export function emailFieldNotice(value: string): string | null {
  const v = value.trim()
  if (v.length === 0) return null // 선택 칸 — 비워 두는 것은 틀린 것이 아니다
  if (emailOk(v)) return null

  if (v.length > EMAIL_MAX_LEN) {
    return `${EMAIL_TOO_LONG_NOTICE} ${EMAIL_WHY_SIGNUP_NOTICE}`
  }
  return `${EMAIL_FORMAT_NOTICE} ${EMAIL_WHY_SIGNUP_NOTICE}`
}
