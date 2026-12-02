/**
 * phoneRule.ts — 무료체험 신청 전화번호 규칙 (순수)
 *
 * ★새로 짓지 않았다 — 서버의 규칙을 그대로 옮긴 것이다★
 * `POST /api/v1/trial/register` 는 `lead_spam_guard.enforce_phone()` 으로 막는다
 * (`alpha-backend/app/services/lead_spam_guard.py` — `PHONE_RE`). 이 파일의 정규식은
 * 그것과 **글자 하나까지 같고**, 안내 문장도 그 라우트가 422 로 내는 `detail` 을
 * **그대로** 쪼갠 것이다. 계약 테스트가 두 파일을 읽어 견주므로 갈라지는 날 깨진다.
 *
 * ★왜 화면에도 두나★ 이 폼의 제 검사는 「하이픈 뺀 자릿수 ≥ 10」이라 서버보다
 * 느슨했다. `010-1234-567`(10자리)은 [신청] 이 열리고, 고객이 투자예정금액·증권사·
 * 약관까지 다 채워 누른 **뒤에야** 서버가 422 를 냈다. 막는 판정이 틀린 게 아니라
 * 알려 주는 시점이 늦었다 — 여기서 새로 막히는 번호는 **한 건도 없다.**
 */

/** 서버 `lead_spam_guard.PHONE_RE` 와 같은 규칙. */
export const PHONE_RE = /^010-\d{4}-\d{4}$/;

/** 서버 422 `detail` 의 첫 문장. */
export const PHONE_FORMAT_NOTICE = "휴대폰 번호를 010-1234-5678 형식으로 적어 주세요.";

/**
 * 서버 422 `detail` 의 둘째 문장 — 010 이 아닌 분이 빠져나갈 길(§178).
 *
 * ★대표전화(1833-2018)를 적지 않는다(2026-10-18 · 토니 지시)★ 제품 전역의
 * 대표번호를 치우기로 했고, 서버(`lead_spam_guard.enforce_phone`)가 먼저
 * 같은 문장으로 바뀌었다 — 여기는 번호가 «꼭 있어야 하는» 자리가 아니라
 * 그냥 안내문구다(다음 걸음이 이미 있다).
 */
export const PHONE_NON_MOBILE_NOTICE =
  "휴대폰 번호가 아닌 연락처로 상담을 원하시면 고객센터로 문의해 주세요(consult.php).";

/** 이 값으로 신청이 접수되는가 — 서버와 같은 답을 낸다. */
export function phoneOk(value: string): boolean {
  return PHONE_RE.test(value.trim());
}

/**
 * 전화번호 칸 아래에 적을 한 줄. 적을 말이 없으면 `null`.
 *
 * ★아직 치는 중인 분을 나무라지 않는다★ 「010」까지도 못 친 상태(3자리 미만)나,
 * 010 으로 시작하면서 아직 10자리가 안 된 상태는 **틀린 것이 아니라 덜 친 것**이라
 * 아무 말도 하지 않는다. 010 이 아님이 확실해진 뒤에야(3자리부터) 빠져나갈 길을
 * 함께 적는다 — 그 분은 더 쳐도 통과하지 못하기 때문이다.
 */
export function phoneFieldNotice(value: string): string | null {
  const trimmed = value.trim();
  if (phoneOk(trimmed)) return null;

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 3) return null; // 010 인지 아직 가를 수 없다

  if (!digits.startsWith("010")) {
    return `${PHONE_FORMAT_NOTICE} ${PHONE_NON_MOBILE_NOTICE}`;
  }
  if (digits.length < 10) return null; // 010 으로 치는 중이다

  return PHONE_FORMAT_NOTICE;
}
