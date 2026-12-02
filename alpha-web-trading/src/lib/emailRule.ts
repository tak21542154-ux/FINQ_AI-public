/**
 * emailRule.ts — 무료체험 신청 이메일 규칙 (순수)
 *
 * ★새로 짓지 않았다 — 서버의 규칙을 그대로 옮긴 것이다★
 * `POST /api/v1/trial/register` 는 `lead_spam_guard.enforce_email()` 으로 막는다
 * (`alpha-backend/app/services/lead_spam_guard.py` — `EMAIL_RE`·`EMAIL_MAX_LEN`).
 * 이 파일의 정규식·자릿수·문장은 그것과 **글자 하나까지 같고**, 계약 테스트가 두
 * 파일을 읽어 견주므로 갈라지는 날 깨진다(`phoneRule.ts` 와 같은 방식).
 *
 * ★왜 화면에도 두나★ 이 폼에는 `<form>` 이 **한 개도 없다**(`FreeTrialForm.tsx` —
 * 제출이 `<button onClick>` 이다). 그래서 `<input type="email">` 의 브라우저 검사는
 * **한 번도 돌지 않았다** — 브라우저는 폼 제출 때만 그 칸을 본다. 고객이 `@` 를
 * 빠뜨린 채 투자예정금액·증권사·약관까지 다 채워 [신청] 을 눌러도 화면은 아무 말도
 * 하지 않았고, 서버도 종전엔 검사가 0줄이라 **그 글자가 그대로 계정 이메일이 됐다.**
 *
 * ★이 칸은 선택이다★ 비워 두면 아무 말도 하지 않고 [신청] 도 열려 있다 — 종전
 * 그대로다. 적긴 적었는데 닿지 않는 글자일 때만 막는다.
 */

/** 서버 `lead_spam_guard.EMAIL_MAX_LEN` 과 같은 값 (`User.email` 은 `String(100)`). */
export const EMAIL_MAX_LEN = 100;

/** 서버 `lead_spam_guard.EMAIL_RE` 와 같은 규칙. */
export const EMAIL_RE =
  /^[^\s@]+@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;

/** 서버 422 `detail` 의 첫 문장. */
export const EMAIL_FORMAT_NOTICE = "이메일 주소를 example@email.com 형식으로 적어 주세요.";

/** 서버 422 `detail` 의 첫 문장 — 너무 긴 회. */
export const EMAIL_TOO_LONG_NOTICE = `이메일 주소는 ${EMAIL_MAX_LEN}자까지 적을 수 있습니다.`;

/** 서버 422 `detail` 의 둘째 문장 — 이 칸이 나중에 무엇에 쓰이는지(§178). */
export const EMAIL_WHY_NOTICE =
  "이 주소로 아이디 안내 메일이 가고, 나중에 이 주소로 로그인·비밀번호 찾기를 하실 수 있습니다.";

/** 비워 둔 것인가 — 공백만 친 회도 «안 적은 것» 이다(서버와 같은 판정). */
export function emailBlank(value: string): boolean {
  return value.trim().length === 0;
}

/** 이 값으로 신청이 접수되는가 — 서버와 같은 답을 낸다. 빈 값은 접수된다(선택 칸). */
export function emailOk(value: string): boolean {
  const v = value.trim();
  if (v.length === 0) return true;
  if (v.length > EMAIL_MAX_LEN) return false;
  return EMAIL_RE.test(v);
}

/**
 * 이메일 칸 아래에 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★여기서는 «치는 중» 봐주기를 두지 않는다 — 전화번호와 일부러 다르다★
 * 이 값이 통과하지 못하면 [신청] 단추가 잠긴다. 그런데 아무 말도 안 하면 고객은
 * **왜 잠겼는지 모르는 채** 화면 앞에 선다(종전이 딱 그 모양이었다 — 브라우저 검사도
 * 안 돌고 서버 검사도 0줄이라 «말 없이 잘못된 주소로 접수» 됐다). 그래서 «비어 있지
 * 않은데 통과 못 하는» 모든 회에 이유를 적는다. 잠긴 단추와 적힌 이유가 **항상 짝**이다.
 * 비워 두는 회는 단추가 안 잠기므로 아무 말도 하지 않는다.
 */
export function emailFieldNotice(value: string): string | null {
  const v = value.trim();
  if (v.length === 0) return null; // 선택 칸 — 비워 두는 것은 틀린 것이 아니다
  if (emailOk(v)) return null;

  if (v.length > EMAIL_MAX_LEN) {
    return `${EMAIL_TOO_LONG_NOTICE} ${EMAIL_WHY_NOTICE}`;
  }
  return `${EMAIL_FORMAT_NOTICE} ${EMAIL_WHY_NOTICE}`;
}
