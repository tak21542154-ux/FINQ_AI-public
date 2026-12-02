// 「복사 실패」가 고객에게 영어를 그대로 실었다 (2026-09-07, 조각 ㉠²)
//
// ★지어낸 문제가 아니다★ `components/webhooks/WebhookPanel.tsx:214,225` 두 자리가
//   `` toastError(`복사 실패: ${e instanceof Error ? e.message : String(e)} — …`) ``
// 였다. 여기 들어오는 실패는 서버가 아니라 **브라우저(Chromium)의 Clipboard API** 가
// 던지는 `DOMException` 이고, 그 message 는 규격상 영어다 —
// 「Document is not focused.」·「Write permission denied.」. 웹훅 URL 은 **생성 응답에서
// 1회만** 보이므로(이 파일 위쪽 §178 주석) 여기서 막히면 고객이 URL 을 잃는다.
//
// ★`apiErrorText` 를 쓰지 않는다★ 그 함수가 아는 두 꼴(`/path → 500: {...}` ·
// `Failed to fetch`)은 이 갈래에서 **한 번도 나올 수 없다.** 클립보드는 서버에
// 요청하지 않는다 — 형식이 다른 실패에 같은 규칙을 씌우면 잘못 걸릴 자리만 는다.

/**
 * 복사 실패의 **사유 한 조각**. 문장(무엇을 복사하려다 실패했는지·대신 뭘 할지)은
 * 부르는 화면이 붙인다 — 자리마다 할 말이 다르다(URL / 메시지 본문).
 *
 * ★원인을 고르지 않는다(§178)★ `NotAllowedError` 는 규격상 「UA 가 허락하지 않았다」
 * 하나만 뜻한다 — 창이 활성이 아니어서인지 권한 설정 때문인지는 **브라우저가
 * 구분해 주지 않는다.** 그래서 둘 중 하나를 골라 적지 않고, 허락되지 않았다는
 * 사실만 적는다.
 *
 * ★모르는 실패는 지어내지 않는다★ 아는 이름이 아니면 받은 말을 **그대로** 싣는다.
 * 영어가 남을 수 있지만, 없는 사유를 한국어로 꾸며 대는 것보다 낫다 —
 * 고객이 문의할 때 그 문장이 유일한 단서다.
 */
export function copyFailReason(err: unknown): string {
  const name = (err as { name?: unknown } | null | undefined)?.name
  if (name === 'NotAllowedError') return '브라우저가 클립보드 사용을 허락하지 않았습니다'
  if (name === 'SecurityError') return '보안 정책 때문에 클립보드를 쓰지 못했습니다'

  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  if (!msg || msg === '[object Object]' || msg === 'undefined' || msg === 'null') {
    return '앱이 사유를 알려주지 않았습니다'
  }
  return msg
}
