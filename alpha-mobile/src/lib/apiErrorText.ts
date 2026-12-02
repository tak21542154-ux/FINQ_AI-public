// 실패를 화면에 실을 때 **고객이 읽을 문장**으로 바꾼다 (2026-09-02, 조각 ㋔³⁷)
//
// ★지어낸 문제가 아니다★ `src/api/client.ts` 는 실패를 항상
// `API Error: <status> — <사유>` 로 던진다. 사유는 살아 있지만 앞의
// `API Error: 400 — ` 는 고객이 읽을 말이 아니다. 그 문자열을 그대로 `Alert.alert`
// 에 싣는 자리가 `app/**` 에 **24곳(14화면)** 있다 — 주문·봇 시작/정지·전략 취소처럼
// 돈이 오가는 화면이 여기 들어 있다.
//
// ★`client.ts` 의 throw 형식은 건드리지 않는다★ `app/login.tsx`·`app/signup.tsx`·
// `app/condition-search.tsx` 가 `API Error: 400` 문자열로 **분기하고 있다**
// (client.ts 주석이 그래서 접두사를 남긴다고 적어 뒀다). 형식을 바꾸면 그 화면들이
// 조용히 틀린다 — 그래서 **표시 직전에만** 걷어낸다.
//
// ★한 벌로 묶지 않는다★ 화면마다 할 말이 다르다(결제·인증은 주문과 안내가 다르다).
// 이 파일이 공통으로 하는 것은 **접두사 제거 하나**고, 사유가 없을 때 할 말은
// 부르는 화면이 `fallback` 으로 준다.

/** `API Error: <status>` · `API Error: <status> — <사유>` 두 형태만 본다. */
const API_ERROR = /^API Error:\s*(\d{3})\s*(?:—\s*([\s\S]+))?$/

/**
 * 실패 → 고객에게 할 말.
 *
 * ① 서버가 준 사유가 있으면 **그 문장만** 싣는다 — 접두사·상태코드는 버린다.
 * ② 사유 없이 상태코드만 온 경우, 화면이 준 `fallback` 뒤에 코드를 괄호로 남긴다.
 *    ★코드를 지우지 않는다★ 고객이 문의할 때 그 숫자가 유일한 단서다.
 * ③ **서버에 닿지도 못한 갈래**는 런타임이 던진 영어를 한국어로 바꾼다(아래 참조).
 * ④ 그 밖의 말(`인증 만료` 등)은 **받은 그대로** 싣는다(§178).
 * ⑤ 메시지가 없거나 `[object Object]` 면 `fallback` 만 싣는다 — 지어내지 않는다.
 */
/**
 * **서버에 닿지도 못했을 때** 런타임이 던지는 말.
 *
 * ★지어낸 문제가 아니다★ `timedFetch`(`src/api/client.ts:94`)는 `AbortError`(타임아웃)만
 * 한국어로 바꾼다 — 그 밖의 실패는 `throw e` 로 **원본 `TypeError` 를 그대로** 올린다.
 * React Native 는 인터넷이 끊겼거나·DNS 가 안 풀리거나·서버가 TCP 를 안 받으면
 * message 가 글자 그대로 `Network request failed` 다. 그리고 이 함수는 그것을 그대로
 * 화면에 실었다(`return msg`) — 이 함수를 쓰는 파일이 **27개**다. 그중 자기 자리에서
 * 따로 걸러 내던 곳은 `app/login.tsx:60` **하나뿐**이고(`app/signup.tsx:80` 은 이
 * 함수를 쓰지 않고 날것 `msg` 로 분기한다), 나머지 26개에서는 고객이
 * 「Network request failed」라는 영어를 읽었다.
 *
 * ★완전 일치만 본다★ 서버가 준 사유 안에 이 말이 들어 있을 수 있다. 그건 **서버에
 * 닿은 것**이라 「연결하지 못했습니다」라고 말하면 거짓이다 — 부분 일치로 잡지 않는다.
 *
 * ★「닿지도 못했다」는 **말할 수 없다**(2026-09-18 실측 · 이 PC 의 `node_modules` 소스)★
 * 여태 이 갈래를 「요청이 기기를 못 떠났다」로 읽었는데, 런타임 소스가 그 반대를 말한다:
 *   · `react-native/Libraries/Network/XMLHttpRequest.js` 의 `__didCompleteResponse(
 *     requestId, error, timeOutError)` 는 **응답이 끝날 때** 불리는 콜백이고, `error` 가
 *     비어 있지 않으면 `_hasError = true` → `setReadyState(DONE)` 에서 **`error` 이벤트**를
 *     쏜다(`:383`, `:647`).
 *   · 그 앞에 `__didReceiveResponse`(`:304`)·`__didReceiveData`(`:332` — `LOADING` 으로
 *     올린다)가 이미 지나갔을 수 있다. 즉 **헤더·본문 일부를 받은 뒤 끊긴 회**가 같은
 *     `error` 이벤트로 온다.
 *   · `whatwg-fetch/dist/fetch.umd.js:565` 의 `xhr.onerror` 는 그 이벤트를 받아
 *     **갈래를 가리지 않고** `TypeError('Network request failed')` 하나로 뭉친다.
 * 그래서 이 문자열에서 아는 것은 「답을 못 받았다」 하나뿐이다 — 요청이 서버에 닿았는지는
 * **모른다.** 주문에서 이 차이가 곧 실자금 이중주문이라, 주문 화면은 아래 권유를 떼고
 * 「접수됐는지 확인되지 않았다」로 말한다(`orderResultWarning.orderNetworkFailText`).
 */
const NETWORK_FAIL = /^(?:TypeError:\s*)?(?:Network request failed|Failed to fetch|Load failed)$/i

/**
 * 닿지 못한 이유를 **고르지 않는다**(§178).
 * 이 갈래에서 아는 것은 「요청이 서버까지 가지 못했다」 하나뿐이다 — 고객 인터넷인지
 * 서버가 내려간 것인지 런타임은 구분해 주지 않는다. 「네트워크를 확인하세요」라고만
 * 하면 서버가 죽은 날 고객이 자기 데이터·와이파이만 붙잡는다.
 * ★PC(`alpha-desktop/src/lib/apiErrorText.ts`)와 같은 문장 한 벌★
 */
/**
 * 관측한 사실 — 연결이 서지 않았다.
 *
 * ★두 조각으로 나눠 둔다(2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²)★ 아래 합친 값은 **한 글자도
 * 안 바뀐다.** 주문 화면만은 뒤 권유(「잠시 후 다시 시도해 주세요」)를 쓸 수 없어서
 * (=재주문 권유 · 실자금 이중주문의 방아쇠) 앞 조각만 따로 가져다 쓴다. 그때 이 줄을
 * 베껴 적으면 문장을 고친 날 두 곳이 조용히 갈라진다 — 원본은 여기 하나뿐이다.
 */
export const NETWORK_FAIL_REASON =
  '서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다.'

/**
 * 「다시 눌러도 되는 일」에만 붙는 권유.
 *
 * ★주문에는 붙일 수 없다★ 이 갈래가 **요청이 기기를 못 떠났다는 뜻이 아니기**
 * 때문이다(아래 `NETWORK_FAIL` 주석의 2026-09-18 실측). 시세·잔고 조회처럼 다시
 * 눌러도 같은 일이 두 번 일어나지 않는 자리에서는 이 말이 옳다.
 */
export const NETWORK_FAIL_RETRY_ADVICE = '잠시 후 다시 시도해 주세요.'

export const NETWORK_FAIL_TEXT = `${NETWORK_FAIL_REASON} ${NETWORK_FAIL_RETRY_ADVICE}`

/**
 * 서버에 닿지도 못한 갈래인가.
 *
 * ★규칙을 두 벌로 두지 않으려고 내보낸다★ 사유 문장을 짓는 자리가 이 파일만이
 * 아니다 — 빈상태 안내문 한 벌(`quoteFailNote.ts`)도 같은 판정을 해야 하는데,
 * 정규식을 베껴 두면 한쪽만 고쳐진 채 갈라진다. 판정은 여기 하나뿐이다.
 */
export function isNetworkFailMessage(msg: string): boolean {
  return NETWORK_FAIL.test(msg.trim())
}

/* ── 「아직 로그인하지 않았다」 ─────────────────────────────────────────────
   ★지어낸 문제가 아니다 — 눈으로 봤다(2026-09-16)★ 에뮬레이터에서 세션이 없는
   채로 「인스턴스 추가」를 누르니 이렇게 떴다:

       등록 실패
       Not authenticated

   한국 고객에게 FastAPI 의 영어 기본 문구가 그대로 나갔다. 이 함수를 쓰는
   파일이 **52개**라 같은 자리가 곳곳에 있다.

   ★판정을 여기 두는 이유★ 같은 규칙이 빈상태 안내문(`quoteFailNote.ts`)에도
   필요한데, 그쪽이 이 파일을 import 한다 — 반대로 하면 순환이다. 그래서 낮은
   쪽인 여기에 두고 `quoteFailNote` 가 다시 내보낸다(`isNetworkFailMessage` 와
   같은 짜임).

   ★한국어 사유는 넣지 않는다★ 백엔드가 「세션이 만료되었습니다. 다시
   로그인해주세요.」처럼 제 말로 알려 주는 갈래는 **그 말을 그대로** 전한다. */
const NOT_LOGGED_IN_MARKERS = [
  'not authenticated',              // FastAPI 기본 — 인증 헤더가 없을 때
  'could not validate credentials', // JWT 표준 문구
  'missing authorization',
]

/* ── 한국어이긴 한데 **할 일을 안 알려 주는** 401 ─────────────────────
   `deps.py:21` 이 액세스 토큰이 만료·훼손됐을 때 내는 「유효하지 않은 토큰입니다.」다.
   '토큰' 은 고객이 고칠 수 없는 내부 물건이라 그 한 줄로는 할 일이 안 남는다 —
   필요한 말은 「다시 로그인」이다(PC `alpha-desktop/src/lib/apiErrorText.ts` 의
   머리말에 운영 실측을 적어 두었다).
   ★폰에서는 오늘 이 문구가 닿지 않는다★ `src/api/client.ts:236` 이 401 을 받으면
   `expireSession()` 뒤 `AuthExpiredError` 를 던져 본문이 문구가 되기 전에 갈린다.
   그래도 같이 적는 까닭은 **어휘를 한 벌로 두기 위해서**다 — 한쪽만 늘어나면
   갈라지고, 그 갈라짐을 `apiErrorText.test.ts` 가 못 박는다. */
const SESSION_INVALID_DETAILS = [
  '유효하지 않은 토큰입니다', // `app/api/deps.py:21` — 액세스 토큰 만료·훼손
]

function isSessionInvalidDetail(msg: string): boolean {
  const s = msg.trim().replace(/\.\s*$/, '')
  return SESSION_INVALID_DETAILS.includes(s)
}

/** 「아직 로그인하지 않았다」로 읽어도 되는 사유인가. */
export function isNotLoggedInMessage(msg: string | null | undefined): boolean {
  if (!msg) return false
  if (isSessionInvalidDetail(msg)) return true
  const m = msg.toLowerCase()
  return NOT_LOGGED_IN_MARKERS.some((k) => m.includes(k))
}

/**
 * **무언가를 하려다** 로그인이 없어 막혔을 때 할 말.
 *
 * ★빈상태 문구(`NOT_LOGGED_IN_TEXT` = 「로그인하시면 볼 수 있습니다.」)를 쓰지
 * 않는다★ 그쪽은 «보려다» 막힌 자리의 말이다. 여기는 고객이 버튼을 눌러
 * 무언가를 **하려던** 자리라, 「볼 수 있습니다」는 어긋난다.
 */
export const NOT_LOGGED_IN_ACTION_TEXT =
  '로그인이 필요합니다 — 다시 로그인한 뒤 시도해 주세요.'

export function apiErrorText(err: unknown, fallback: string): string {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  if (!msg || msg === '[object Object]' || msg === 'undefined' || msg === 'null') {
    return fallback
  }

  // ★상태코드 분기보다 **먼저** 본다★ 서버에 닿지 못한 실패에는 상태코드가 없다.
  //
  // ★`fallback` 을 앞에 붙이지 않는다★ 이 함수를 쓰는 자리에는 두 가지 꼴이 섞여 있다 —
  // 화면이 할 말을 넘기는 꼴과, 「사유를 못 찾았다」는 **자리표시자**를 넘기고 화면 문장은
  // 부르는 쪽이 앞에 따로 붙이는 꼴(사유 추출기)이다. 붙이면 뒤쪽에서 「알 수 없는 오류
  // 서버에 연결하지 못했습니다 — …」처럼 **사유를 찾았는데 못 찾았다고 먼저 말하는**
  // 자기모순이 된다. 이 갈래는 사유를 **아는** 갈래다 — 사유 한 문장만 돌려준다.
  // ★PC(`alpha-desktop/src/lib/apiErrorText.ts`)와 같은 규칙 한 벌★
  if (NETWORK_FAIL.test(msg)) return NETWORK_FAIL_TEXT

  const m = API_ERROR.exec(msg)
  if (m) {
    const reason = (m[2] ?? '').trim()
    // 서버가 준 사유가 영어 인증 문구면 한국어로 바꾼다(위 머리말 참조).
    if (isNotLoggedInMessage(reason)) return NOT_LOGGED_IN_ACTION_TEXT
    return reason ? reason : `${fallback} (${m[1]})`
  }

  // 접두사 없이 그 말만 올라온 회차도 같은 갈래다.
  if (isNotLoggedInMessage(msg)) return NOT_LOGGED_IN_ACTION_TEXT

  return msg
}

/**
 * 서버가 **사유 문장을 실제로 준** 회인가 (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹).
 *
 * ★왜 필요한가★ 위 `apiErrorText` 는 **사유를 준 회**와 **못 준 회**를 같은 문자열
 * 하나로 돌려준다. 그래서 부르는 화면이 「서버가 분명히 거절했다」와 「됐는지 모른다」를
 * 구별할 수 없고, 여태 둘 다 「…하지 못했습니다」로 **단정**해 왔다(§178).
 * 돌려받은 문장을 기본 문장과 대조하는 방법도 있지만, 그러면 문구를 한 글자 고친 날
 * 조용히 갈라진다(`pendingQueriedEmpty` 가 겪은 그 실패다) — 판정을 값으로 낸다.
 *
 * ★같은 규칙을 두 벌로 두지 않는다★ 위 `API_ERROR` 정규식을 쓰는 곳은 이 파일뿐이다.
 *
 * ★「닿지 못한 회」는 사유가 아니다★ `Network request failed` 는 서버가 한 말이 아니라
 * 런타임이 뭉쳐 준 한 문자열이다 — 그 회에 무슨 일이 있었는지는 모른다.
 * 타임아웃(`서버가 응답하지 않습니다 …`)도 같은 «모름» 이지만, 그 판정은
 * `orderSendReach.isServerNoAnswerMessage` 에 있고 그 파일이 이 파일을 import 한다 —
 * 여기서 부르면 순환이라 **부르는 쪽이 함께 본다.**
 */
export function hasApiErrorReason(err: unknown): boolean {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  if (!msg || msg === '[object Object]' || msg === 'undefined' || msg === 'null') return false
  if (NETWORK_FAIL.test(msg)) return false

  const m = API_ERROR.exec(msg)
  if (m) return (m[2] ?? '').trim() !== ''

  // 접두사 없이 올라온 말(`인증 만료` 등)은 누군가가 **사유로** 준 문장이다.
  return true
}

/**
 * 서버가 준 **상태코드**. 상태코드가 실려 오지 않은 회는 `null` (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁴).
 *
 * ★왜 값으로 내는가★ 로그인 화면이 「아이디·비밀번호가 틀렸다」와 「계정이 막혔다」를
 * 가르려면 401 과 403 을 구별해야 하는데, 여태 그 자리는 `msg` 에 `40[013]` 이
 * **들어 있는지**를 봤다(`app/login.tsx`). 그러면 403·400 까지 「비밀번호가 틀렸다」로
 * 뭉개진다 — 서버는 그 회에 다른 말을 적어 보냈다(§178).
 *
 * ★같은 규칙을 두 벌로 두지 않는다★ 위 `API_ERROR` 정규식은 이 파일 밖으로 안 나간다.
 * ★닿지 못한 회에는 상태코드가 없다★ `Network request failed` 는 `null` 이다 —
 * 서버가 무엇을 답했는지 우리가 모르는 갈래라, 숫자를 지어내지 않는다.
 */
export function apiErrorStatus(err: unknown): number | null {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  const m = API_ERROR.exec(msg)
  return m ? Number(m[1]) : null
}
