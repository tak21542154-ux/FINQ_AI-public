/**
 * emailRule.ts — PC 「👤 마이페이지」 › 「이메일 변경」 의 이메일 규칙 (순수)
 *
 * ★새로 짓지 않았다 — 서버의 규칙을 그대로 옮긴 것이다★
 * `PATCH /api/auth/me/email` 은 2026-10-03 부터 `lead_spam_guard.email_ok()` 로
 * 막고, 거절 문장을 그 한 벌의 상수 셋으로 적는다
 * (`alpha-backend/app/api/routes/auth.py:659` · 조각 ᵈʳᵛ-ᵉᵐᶜʰᵍʳᵘˡᵉ `55a7e2f3e`).
 * 이 파일의 정규식·자릿수·문장은 그것과 **글자 하나까지 같고**, 어긋남 시험이 세
 * 파일(백엔드 · 폰 `emailRule.ts` · 웹 `emailRule.ts`)을 읽어 견주므로 갈라지는 날
 * 깨진다 — ★사본이 아니라 못질이다★.
 *
 * ★왜 화면에도 두나 — 이 창에는 «누르기 전에» 말해 주는 자리가 0곳이었다★
 * 종전 `MyPageModal.saveEmail` 의 앞문은 둘뿐이었다 ::
 *     if (!e || e === info?.email) → toastInfo「변경할 이메일을 입력하세요」
 * 즉 `hong@gmail..com`·`hong@gmail.c`·101자 주소는 **화면에서는 멀쩡한 값**이라
 * 고객은 [변경] 을 누르고 ★서버에 다녀와서야★ 거절을 들었다. 101자 이상은 더
 * 나빴다 — 그 한 벌이 붙기 전에는 DB 가 터져 ★「서버 오류」★ 만 봤다.
 *
 * ★이 창이 그 회원에게 «유일한» 자리다★ 만료 안내 메일이 영영 닿을 수 없는 회원
 * (`@payment.alpha.local` 같은 자리채움 주소)이 주소를 고칠 수 있는 화면은 이 앱의
 * 「👤 마이페이지」 하나뿐이고(`api/backend.ts` · 조각 ᵈʳᵛ-ᵉˣᵖᵐᵃⁱˡᵈᵏ ⑷), PC
 * 「내 라이선스」의 노란 줄이 고객을 ★바로 이 칸★ 으로 보낸다. 그 길이 여기서
 * 말없이 걸리면 그 줄이 헛말이 된다.
 *
 * ★비워 두는 회는 이 파일이 말하지 않는다★ 「변경할 이메일을 입력하세요」 는 종전부터
 * 있던 토스트다 — 같은 말을 두 번 하지 않는다.
 */

/** 서버 `lead_spam_guard.EMAIL_MAX_LEN` 과 같은 값 (`User.email` 은 `String(100)`). */
export const EMAIL_MAX_LEN = 100

/** 서버 `lead_spam_guard.EMAIL_RE` 와 같은 규칙. */
export const EMAIL_RE =
  /^[^\s@]+@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/

/** 서버 400 `detail` 의 첫 문장. */
export const EMAIL_FORMAT_NOTICE = '이메일 주소를 example@email.com 형식으로 적어 주세요.'

/** 서버 400 `detail` 의 첫 문장 — 너무 긴 회. */
export const EMAIL_TOO_LONG_NOTICE = `이메일 주소는 ${EMAIL_MAX_LEN}자까지 적을 수 있습니다.`

/**
 * 서버 400 `detail` 의 둘째 문장 — ★이 라우트가 쓰는 그 상수★.
 *
 * 폰 가입 화면(`EMAIL_WHY_SIGNUP_NOTICE`)과 **다르다**. 고르지 않았다 — 서버
 * `auth.py:664` 가 `EMAIL_WHY_NOTICE` 를 싣고, 눌렀을 때 뜨는 토스트가 그 글자다.
 * 화면이 다른 말을 적으면 ★같은 거절을 두 가지 말로 듣게 된다★.
 */
export const EMAIL_WHY_NOTICE =
  '이 주소로 아이디 안내 메일이 가고, 나중에 이 주소로 로그인·비밀번호 찾기를 하실 수 있습니다.'

/** 비워 둔 것인가 — 공백만 친 회도 «안 적은 것» 이다(서버와 같은 판정). */
export function emailBlank(value: string): boolean {
  return value.trim().length === 0
}

/**
 * 이 값이 서버를 지나는가 — 서버 `email_ok` 와 같은 답을 낸다.
 *
 * ★빈 값은 «지나지 않는다»★ 서버 `email_ok('')` 도 `False` 다 — 가입·신청의
 * `emailOk` 가 빈 값을 통과시키는 것은 그쪽 칸이 **선택**이라 라우터가
 * `if req.email:` 로 먼저 가르기 때문이고, 이 라우트에는 그 갈림이 0곳이다.
 */
export function emailOk(value: string): boolean {
  const v = value.trim()
  if (v.length === 0) return false
  if (v.length > EMAIL_MAX_LEN) return false
  return EMAIL_RE.test(v)
}

/**
 * 「이메일 변경」 칸 아래에 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★비워 둔 회는 `null` 이다★ 그 회는 종전 토스트(「변경할 이메일을 입력하세요」)의
 * 몫이다 — 창을 연 순간부터 빨간 줄이 서 있으면, 고객이 아직 아무것도 안 했는데
 * 틀렸다고 말하는 것이 된다.
 *
 * ★«치는 중» 봐주기를 두지 않는다★ 이 값이 통과하지 못하면 [변경] 이 잠긴다.
 * 아무 말도 안 하면 고객은 **왜 잠겼는지 모르는 채** 화면 앞에 선다. 걸리는 값과
 * 적힌 이유가 **항상 짝**이다.
 *
 * ★자리채움 주소(`.local`)를 막지 않는다★ 형식은 맞다 — 그 주소를 ★고치러★ 들어온
 * 고객의 칸에 처음부터 그 값이 들어 있고(서버가 내려준 값이다), 그것을 「틀렸다」고
 * 적으면 고칠 길을 우리가 막는 것이다. 「메일이 닿지 않는다」는 말은 PC
 * 「내 라이선스」가 이미 한다(`licenseMailUnreachableNote`).
 */
export function emailChangeFieldNotice(value: string): string | null {
  const v = value.trim()
  if (v.length === 0) return null // 비워 둔 회 — 종전 토스트의 몫이다
  if (emailOk(v)) return null

  if (v.length > EMAIL_MAX_LEN) {
    return `${EMAIL_TOO_LONG_NOTICE} ${EMAIL_WHY_NOTICE}`
  }
  return `${EMAIL_FORMAT_NOTICE} ${EMAIL_WHY_NOTICE}`
}
