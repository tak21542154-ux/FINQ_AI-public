// PC '비밀번호 변경' 모달의 판정을 화면에서 떼어 순수 함수로 (2026-08-28, 화면㉚)
//
// ★왜 이 파일이 생겼나★ `api/backend.ts` 의 `changePassword` 는 2xx 를 받은 뒤
// 본문 파싱에 실패하면 **`catch { return { ok: true } }`** 로 성공을 지어냈다.
// 모달은 그 `ok` 만 보고 「비밀번호가 변경되었습니다」 토스트를 띄우고 닫았다(§178).
//
// ★그 갈래는 조용한 실패가 아니라 '로그아웃' 이다★
// 백엔드(`password_reset.py:524`)는 비밀번호를 바꾸면서 `token_version` 을 올려
// **기존 토큰을 전부 폐기**하고, 현재 세션용 새 토큰쌍을 응답 본문에 담아 준다.
// 본문을 못 읽었다는 것은 그 새 토큰쌍도 저장하지 못했다는 뜻이다 — 즉 손에 든
// 토큰은 이미 죽어 있다. 고객은 '바뀌었다' 는 말을 보고 모달이 닫힌 뒤
// **다음 요청부터 401 로 튕긴다.** 무엇이 일어났는지 화면이 말한 적이 없다.
//
// ★같은 규칙이 이 코드베이스에 이미 있었고 이 어댑터만 그 밖에 있었다★
// 바로 아래 형제인 `deleteMyAccount`(`api/backend.ts`)는
// `return { deleted: b?.deleted === true }` 로 못 박고 "성공 위장 금지 — deleted 가
// 명시적으로 true 일 때만 성공 처리" 라고 적어 두었다. 같은 규칙을 여기에도 쓴다.
//
// ★모른다를 실패라고도 말하지 않는다★ 본문을 못 읽은 것은 '변경 실패' 가 아니다.
// 서버는 바꿨을 수도, 안 바꿨을 수도 있다. 화면은 **모른다고 말하고 확인하는 법**을
// 알려 준다 — 어느 쪽으로 단정해도 §178 위반이다.

/** `changePassword` 가 돌려주는 것. `unconfirmed` 는 2xx 인데 본문을 못 읽은 갈래. */
export interface PasswordChangeResult {
  ok: boolean
  message?: string
  /** true = 서버가 2xx 를 줬지만 본문을 읽지 못해 **바뀌었는지 모른다**. */
  unconfirmed?: boolean
}

/**
 * · `changed`     — 서버가 바꿨다고 말했다(본문으로 확인).
 * · `unconfirmed` — 바뀌었는지 **모른다**(본문을 못 읽었다). 성공도 실패도 아니다.
 * · `rejected`    — 서버가 거절했다(본문의 `ok` 가 명시적으로 false).
 */
export type PasswordChangeOutcome = 'changed' | 'unconfirmed' | 'rejected'

/**
 * 본문을 못 읽었을 때 화면이 하는 말.
 * ★'다시 시도해주세요' 라고 하지 않는다★ 이미 바뀌었다면 지금 입력한 '현재 비밀번호'
 * 로는 다시 안 되고, 고객은 왜 안 되는지 모른 채 두 번 실패한다. 확인은 로그인으로
 * 한다 — 어느 쪽이든 한 번에 답이 나오는 유일한 방법이다.
 */
export const PASSWORD_UNCONFIRMED_NOTE =
  '비밀번호가 바뀌었는지 확인하지 못했습니다 — 서버 응답을 읽지 못했습니다. ' +
  '로그아웃 후 새 비밀번호로 로그인해보세요. 로그인되지 않으면 기존 비밀번호가 그대로입니다.'

/** 서버가 사유를 안 준 거절. 사유를 지어내지 않고 입력 확인만 권한다. */
export const PASSWORD_REJECTED_NOTE = '변경에 실패했습니다. 입력 정보를 다시 확인해주세요.'

/** 판정. ★모름이 성공보다 먼저다★ — `unconfirmed` 갈래도 `ok` 를 들고 올 수 있다. */
export function passwordChangeOutcome(res: PasswordChangeResult | null | undefined): PasswordChangeOutcome {
  if (!res) return 'unconfirmed'          // 아무것도 못 받았다 = 모른다
  if (res.unconfirmed === true) return 'unconfirmed'
  return res.ok === true ? 'changed' : 'rejected'
}

/**
 * 성공이 아닐 때 화면에 띄울 한 줄.
 * 거절은 **서버가 준 말 그대로** 전한다(있으면). 없을 때만 기본 문구다.
 */
export function passwordChangeNote(res: PasswordChangeResult | null | undefined): string {
  if (passwordChangeOutcome(res) === 'unconfirmed') return PASSWORD_UNCONFIRMED_NOTE
  const msg = res?.message?.trim()
  return msg || PASSWORD_REJECTED_NOTE
}
