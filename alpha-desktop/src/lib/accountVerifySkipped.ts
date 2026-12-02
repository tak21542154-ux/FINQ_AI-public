// 계좌 확인(잔고 조회)을 **하지 못한 회**에 온보딩이 할 말 (2026-09-23, 조각 ᵈʳᵛ-h⁴ᵐ¹ᶜ)
//
// ★지어낸 문제가 아니다 — 소스로 셌다★ `components/login/Step3AccountPwd.tsx` 의
// `handleConfirm` 은 브리지가 연결돼 있으면 `fetchBalance()` 로 계좌를 검증한다.
// 그런데 갈래가 셋인데 화면은 둘만 말했다:
//   ⑴ `bal.ok === false` → 「계좌 검증 실패 — 키움 OCX 상태 확인 필요」로 **막는다**.
//   ⑵ `bal.ok === true`  → 「저장 완료!」 후 다음 걸음.
//   ⑶ **`fetchBalance` 가 던진 회** → `catch { /* 검증 실패해도 진행 */ }` 로 삼키고
//      ⑵ 와 **똑같이** 「저장 완료!」를 띄운 뒤 넘어갔다.
// ⑶ 은 드문 갈래가 아니다. `api/bridge.ts` 의 `get()` 은 ⒜ 5초 타임아웃
// (`BRIDGE_TIMEOUT_MS` — 키움 OCX 의 `opw00018` 조회는 실제로 느리다) ⒝ 2xx 가
// 아닌 응답(`/balance → 500`) ⒞ 브리지가 내려가 연결 자체가 안 되는 회
// (`Failed to fetch`) ⒟ 본문이 JSON 이 아닌 회에 **전부 던진다.**
//
// ★왜 고객에게 해로운가★ 바로 위 ⑴ 이 「검증 실패」라고 **이름으로 말하며 막기**
// 때문에, 넘어갔다는 것은 고객에게 「검증을 통과했다」는 뜻이 된다. 실제로는 확인을
// **한 적이 없다.** 고객은 주문이 나갈 수 있는 계좌라고 믿고 다음 걸음으로 간다
// (§178 — 확인 못 한 것을 확인한 척하지 않는다).
//
// ★막지는 않는다★ 브리지가 조용한 것이 계좌 잘못이라는 근거는 없다. 여기서 막으면
// 브리지가 느린 날 온보딩이 통째로 멎는다 — 그래서 **말하고, 고객이 고른다.**
// 이 파일은 그 말만 짓는다(판정·분기는 화면이 한다).
//
// ★새 판정을 짓지 않는다★ 「서버에 닿지도 못했는가」는 `apiErrorText` 의
// `isNetworkFailMessage` 한 벌이 이미 정해 두었다 — 정규식을 베껴 두면 한쪽만
// 고쳐진 채 갈라진다. 사유를 뽑는 것도 `apiErrorText` 를 그대로 쓴다.
import { apiErrorText, isNetworkFailMessage } from './apiErrorText'

/**
 * `<경로> → …` — `api/bridge.ts` 의 `bridgeFetch`/`get` 이 앞에 붙이는 머리.
 * 고객에게 `/balance` 라는 내부 경로는 단서가 아니다(`apiErrorText` 가 API 실패에서
 * 경로를 걷어내는 것과 같은 이유다). ★상태코드 꼴은 `apiErrorText` 가 이미 걷으므로
 * 여기서는 «경로 + 한국어» 꼴(타임아웃)만 남는다.★
 */
const BRIDGE_PREFIX = /^\/\S*\s*→\s*/

/** 사유를 한 글자도 못 건진 회에 쓸 말. 지어내지 않고 **아는 것만** 적는다. */
export const ACCOUNT_VERIFY_SKIPPED_FALLBACK = '키움 브리지가 잔고를 돌려주지 않았습니다.'

/**
 * 브리지에 **닿지도 못한** 회.
 * `apiErrorText` 의 `NETWORK_FAIL_TEXT`(「인터넷 연결이 끊겼거나 서버가 잠시…」)를
 * 그대로 쓰지 않는다 — 브리지는 **이 PC 안**(localhost)이라 인터넷과 상관이 없고,
 * 그렇게 적으면 고객이 공유기를 붙잡는다.
 */
export const ACCOUNT_VERIFY_BRIDGE_DOWN =
  '키움 브리지에 연결하지 못했습니다 — 브리지 프로그램이 떠 있는지 확인해 주세요.'

/** 무슨 일이 일어났고 무엇이 안 일어났는지. ★「저장 완료」 라고 말하지 않는다★ */
export const ACCOUNT_VERIFY_SKIPPED_TITLE = '저장했습니다 — 계좌 확인은 못 했습니다'

export const ACCOUNT_VERIFY_SKIPPED_MEANING =
  '비밀번호는 이 기기에 저장됐습니다. 다만 이 계좌가 주문을 받을 수 있는 상태인지는 확인하지 못했습니다.'

/** 손잡이 이름. 둘 다 «지금 할 수 있는 일» 이다. */
export const ACCOUNT_VERIFY_RETRY_LABEL = '다시 확인'
export const ACCOUNT_VERIFY_CONTINUE_LABEL = '확인하지 않고 계속하기'

/**
 * 던져진 것 → 고객이 읽을 **사유 한 문장**.
 *
 * ① 브리지 경로 머리(`/balance → `)는 걷는다.
 * ② 상태코드만 남은 회(`/balance → 500`)는 종전 문장 + `(500)` — 숫자를 지우지 않는다.
 * ③ 닿지도 못한 회는 브리지용 문장으로 말한다(인터넷 얘기를 하지 않는다).
 * ④ 그 밖에는 `apiErrorText` 가 뽑아 준 사유를 그대로 싣는다.
 * ⑤ 아무것도 못 건지면 `ACCOUNT_VERIFY_SKIPPED_FALLBACK` — 지어내지 않는다(§178).
 */
export function accountVerifySkippedReason(err: unknown): string {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  if (!msg || msg === '[object Object]' || msg === 'undefined' || msg === 'null') {
    return ACCOUNT_VERIFY_SKIPPED_FALLBACK
  }

  const stripped = msg.replace(BRIDGE_PREFIX, '').trim()
  if (!stripped) return ACCOUNT_VERIFY_SKIPPED_FALLBACK
  if (/^\d{3}$/.test(stripped)) return `${ACCOUNT_VERIFY_SKIPPED_FALLBACK} (${stripped})`
  if (isNetworkFailMessage(stripped)) return ACCOUNT_VERIFY_BRIDGE_DOWN

  return apiErrorText(stripped, ACCOUNT_VERIFY_SKIPPED_FALLBACK)
}

/** 사유 + 그래서 무엇이 안 된 것인지. 화면이 이 두 줄을 같이 세운다. */
export function accountVerifySkippedNote(err: unknown): string {
  return `${accountVerifySkippedReason(err)} ${ACCOUNT_VERIFY_SKIPPED_MEANING}`
}
