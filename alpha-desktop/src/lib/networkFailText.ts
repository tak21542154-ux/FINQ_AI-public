// 네트워크가 끊긴 갈래를 고객이 읽을 한국어로 바꾼다 (2026-09-02, 조각 ㋕ᵉ²)
//
// ★지어낸 문제가 아니다★ `TrialSignupModal.tsx` 의 `onRequestCode:34`·`onConfirmCode:43`
// 은 실패를 `err.message` 그대로 화면에 싣는다. 백엔드에 닿지 못하면 브라우저가 던지는
// 것은 `TypeError: Failed to fetch` 라 고객은 **영어 한 줄**만 본다 — 무료체험 가입은
// 고객이 처음 들어오는 자리이고 인증번호 버튼이 그 화면의 첫 요청이다.
// 같은 파일의 `handleSubmit:99` 는 이미 한국어로 안내하고 있었다(같은 화면 안에서 갈렸다).
//
// ★새 문구를 짓지 않는다★ 이 판정문과 문장은 이미 다섯 곳에 같은 꼴로 복붙돼 있다:
//   `login/Step1Login.tsx:54` · `login/PasswordResetModal.tsx:92` ·
//   `login/TrialSignupModal.tsx:99` · `modals/ChangePasswordModal.tsx:73` ·
//   `modals/DeleteAccountModal.tsx:62`
// 판정 조건(`Failed to fetch` / `NetworkError` / `network`)도 문장도 다섯 곳이 동일하다.
// 그 말을 그대로 옮겨 온다 — 고객이 같은 원인에 같은 말을 듣게 하기 위해서다.
//
// ★`src/api/backend.ts` 의 throw 형식은 건드리지 않는다★ 상태코드 문자열로 분기하는
// 코드가 이미 있다(`Step1Login.tsx:52` 등, `lib/apiErrorText.ts` 주석 참고).
// 표시 직전에만 바꾼다.

/**
 * 닿지 못한 회에 할 말 — **제품 전체와 한 벌이다**.
 *
 * ★왜 바꿨나(2026-09-20 · 소스로 셌다 · 추측 0건)★ 여기 있던 문장은
 * 「백엔드 서버에 연결할 수 없습니다. **네트워크 상태를 확인해주세요.**」였다.
 * 그 뒤 2026-09-18(조각 `ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ`)에 `lib/apiErrorText.ts` 가 **같은 갈래의**
 * **말을 고쳐** 썼고(`NETWORK_FAIL_REASON`), 그 파일을 쓰는 49곳은 그때 같이 움직였다.
 * 고친 이유는 그 파일이 적어 두었다 — 닿지 못한 이유를 브라우저는 **알려 주지 않는다.**
 * 고객 인터넷인지·DNS 인지·서버가 내려간 것인지 우리가 모르는데 「네트워크를
 * 확인하세요」라고만 하면, **서버가 죽은 날 고객이 자기 공유기만 붙잡는다**(§178).
 *
 * ★그런데 이 파일은 그때 안 움직였다★ 그래서 같은 실패에 제품이 **두 가지 말**을
 * 하고 있었다 — 그것도 하필 고객이 제품에 처음 들어오는 자리들(무료체험 가입 ·
 * 로그인 · 비밀번호 재설정 · 비밀번호 변경 · 회원 탈퇴)만 옛 문장이었다.
 *
 * ★새 문장을 짓지 않는다★ 이미 정해진 한 벌을 그대로 가리킨다 — 두 벌로 두면
 * 다음에 또 한쪽만 고쳐진다.
 * ★가름(`isNetworkFailure`)은 한 줄도 안 바꿨다★ 말만 맞췄다.
 */
export { NETWORK_FAIL_TEXT, NETWORK_FAIL_REASON } from './apiErrorText'
import { NETWORK_FAIL_TEXT } from './apiErrorText'

/**
 * 네트워크 자체가 끊긴 갈래인가.
 *
 * 판정 조건은 위 다섯 곳이 쓰던 것 그대로다 — 넓히지도 좁히지도 않았다.
 * ★서버가 준 사유를 이 갈래로 삼키지 않는다★ 백엔드가 한국어 `detail` 을 보내면
 * 그 문장에 `network` 가 들어갈 일이 없다. 조건을 넓히면 사유가 사라진다(§178).
 */
export function isNetworkFailure(err: unknown): boolean {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '')
  return (
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('network')
  )
}

/**
 * 실패 → 고객에게 할 말.
 *
 * ① 네트워크가 끊긴 갈래면 위 문장.
 * ② 그 밖에는 `fallbackText`(부르는 화면이 준다) — 화면마다 할 말이 다르다.
 *
 * ★사유를 지우지 않는다★ 서버가 준 사유가 있으면 `fallbackText` 를 만드는 쪽에서
 * `apiErrorText` 로 뽑아 넘긴다. 이 함수는 네트워크 갈래만 가른다.
 */
export function networkFailText(err: unknown, fallbackText: string): string {
  return isNetworkFailure(err) ? NETWORK_FAIL_TEXT : fallbackText
}
