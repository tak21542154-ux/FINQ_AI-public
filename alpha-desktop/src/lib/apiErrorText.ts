// 실패를 화면에 실을 때 **고객이 읽을 문장**으로 바꾼다 (2026-09-02, 조각 ㋕ᵃ)
//
// ★지어낸 문제가 아니다★ `src/api/backend.ts:248` 의 `apiFetch` 는 실패를 항상
// `` `${path} → ${status}: ${본문}` `` 으로 던진다. 그래서 고객이 실제로 읽는 것은
//   `조건검색 실패: /api/conditions/scan → 500: {"detail":"조건식 규칙이 비어 있습니다"}`
// 이다 — 사유는 저 안에 살아 있는데 앞의 **내부 API 경로**와 뒤의 **JSON 그대로**가
// 같이 실린다. 폰에는 ㋔³⁷ 이 만든 `src/lib/apiErrorText.ts` 가 있는데 PC 에는 없었다.
//
// ★`backend.ts` 의 throw 형식은 건드리지 않는다★ 상태코드 문자열로 **분기하는 코드가
// 이미 있다**: `components/login/Step1Login.tsx:52`(`msg.includes('401')`),
// `lib/finqConditionSymbolCheck.ts:195~202`, `lib/strategySubmitFail.ts:67`,
// `lib/backendOrderFailText.ts:101`. 형식을 바꾸면 그 넷이 조용히 틀린다 —
// 그래서 **표시 직전에만** 걷어낸다.
//
// ★한 벌로 묶지 않는다★ 화면마다 할 말이 다르다. 이 파일이 공통으로 하는 것은
// **접두사 제거와 사유 뽑기**뿐이고, 사유가 없을 때 할 말은 부르는 화면이
// `fallback` 으로 준다.

/** `<경로> → <상태코드>: <본문>` — `src/api/backend.ts:248` 의 `apiFetch` 가 던지는 꼴. */
const API_ERROR = /^(\/\S*)\s*→\s*(\d{3}):\s*([\s\S]*)$/

/**
 * `<상태코드>: <본문>` — 경로가 없는 꼴.
 * `components/condition/conditionApi.ts:90` 의 `condFetch` 가 이 형식으로 던진다
 * (`throw new Error(`${res.status}: ${text || res.statusText}`)`). 조각 ㋕ᵃ 가 `ConditionSearchPanel`
 * 6곳을 배선했지만 위 한 형태만 보고 있어 그 여섯 자리는 여전히
 * `500: {"detail":"…"}` 를 그대로 실었다. 두 형식을 같이 본다.
 * ★세 자리 숫자 + `:` 만 본다★ `2026: …` 처럼 네 자리는 안 걸린다.
 */
const API_ERROR_NO_PATH = /^(\d{3}):\s*([\s\S]*)$/

/**
 * **상태코드가 스스로 달고 오는 영어 한 마디** — HTTP 표준 reason phrase.
 *
 * ★지어낸 문제가 아니다 — 운영에서 실측했다(2026-09-24 · 추측 0건)★
 * 그날 운영 백엔드의 DB 가 죽어 있었고(`/health` 가 `db:"error"`), 고객이 로그인을
 * 누르면 `POST /api/auth/login` 이 **`500` + 본문 `Internal Server Error`**(Starlette
 * 기본 평문)를 돌려줬다. `apiFetch` 는 그것을 `` `/api/auth/login → 500: Internal Server
 * Error` `` 로 던지고, 아래 `reasonFromBody` 는 평문 본문을 **그대로 사유로 써서**
 * `Step1Login.tsx` 가 「로그인 실패: Internal Server Error」를 그렸다 — 한국어 화면
 * 한가운데의 영어 한 줄이다(`ᵈʳᵛ-c` 가 폰에서 고친 바로 그 병).
 *
 * ★폰은 이미 옳다★ `alpha-mobile/src/api/client.ts:247` 이 「JSON 이 아니면 사유가
 * 없는 것으로 본다 — 본문을 지어내지 않는다」로 평문 본문을 아예 안 싣는다.
 * PC 사본만 그때 같이 안 움직였다.
 *
 * ★그렇다고 평문 본문을 통째로 버리지는 않는다(§178)★ 백엔드가 평문으로 한국어
 * 사유를 적어 보내는 날 그 말까지 지우면 **있는 말을 지우는** 것이 된다. 버리는 것은
 * **그 상태코드의 표준 문구와 글자가 같은** 본문뿐이다 — 상태코드 말고는 아무것도
 * 말하지 않는 본문이라, 지워도 잃는 것이 없고 코드는 아래 ② 가 괄호로 남긴다.
 */
const HTTP_REASON_PHRASE: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  408: 'Request Timeout',
  409: 'Conflict',
  413: 'Payload Too Large',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
}

/**
 * 그 평문 본문이 **상태코드 말고는 아무것도 안 말하는가.**
 * 대소문자·앞뒤 공백·끝의 마침표만 무시하고 **글자로** 견준다 — 「부분 일치」로
 * 넓히면 서버가 준 진짜 사유 안에 그 말이 들어 있는 회까지 삼킨다
 * (`NETWORK_FAIL` 을 완전 일치로 둔 것과 같은 까닭이다).
 */
function isBareStatusPhrase(raw: string, status: number): boolean {
  const phrase = HTTP_REASON_PHRASE[status]
  if (!phrase) return false
  return raw.replace(/\.$/, '').trim().toLowerCase() === phrase.toLowerCase()
}

/**
 * 본문이 **앞단 프록시가 그린 오류 페이지**인가 (2026-09-24, 조각 `ᵈʳᵛ-h⁴ᵐ¹ᶠ¹`).
 *
 * ★지어낸 문제가 아니다 — 운영에서 직접 쟀다(2026-09-24 · 추측 0건)★ `api.krai.co.kr`
 * 앞에 **nginx/1.24.0 (Ubuntu)** 이 서 있고, 그것이 스스로 돌려주는 회는 백엔드까지
 * 가지도 않는다. 이 회차가 찔러 보니 `413` + `Content-Type: text/html` 이 왔고 본문은
 * `<html><head><title>413 Request Entity Too Large</title></head>…` 로 시작하는
 * **페이지 통째**였다. 백엔드가 죽거나 느린 회의 502·504 도 같은 기본 오류 페이지다
 * (`logsFetchState.test.ts` 의 종전 시험 이름이 스스로 「평문·**HTML** 본문(Render 502)」
 * 이라 적어 둔 그 갈래다).
 *
 * ★앞 조각(`ᵈʳᵛ-h⁴ᵐ¹ᶠ`)은 이걸 못 걸렀다★ 그쪽이 버린 것은 «그 상태코드의 표준 영어
 * 문구» 한 줄뿐이라, 위 같은 페이지는 `raw` 가 `{`·`[` 로 시작하지 않으니 **평문 사유**로
 * 읽혀 그 태그가 토스트·라벨에 통째로 실렸다.
 *
 * ★넓히지 않는다★ «`<` 로 시작하면 무조건» 이 아니라 **문서가 열리는 두 꼴**만 본다
 * (`<html…` — nginx · `<!doctype html…` — Cloudflare 등 대부분의 앞단). 백엔드가 사유
 * 안에 홑화살괄호를 써 보내는 회까지 삼키지 않으려는 것이다(`NETWORK_FAIL` 과 같은 까닭).
 *
 * ★제목을 떼어 싣지도 않는다★ `<title>` 은 「502 Bad Gateway」 같은 **영어 표준 문구**라,
 * 앞 조각이 이미 「상태코드 말고는 아무것도 안 말하는 본문」으로 버리기로 정한 그 말이다.
 * 사유 없음으로 두면 화면이 준 `fallback` + 괄호 안 상태코드가 남는다 — 문의 단서는
 * 지키고 고객은 태그를 안 읽는다. **새 어휘를 0줄 지었다.**
 */
const PROXY_ERROR_PAGE = /^(?:<!doctype\s+html|<html[\s>])/i

/**
 * 본문에서 고객이 읽을 사유만 뽑는다.
 * FastAPI 는 `{"detail":"…"}` 로 준다. `detail` 이 문자열이 아니면(422 검증 오류는
 * 배열이다) **지어내지 않고** 사유 없음으로 본다 — 배열을 그대로 찍으면 고객은
 * `[object Object]` 를 읽는다.
 */
function reasonFromBody(body: string, status: number): string {
  const raw = body.trim()
  if (!raw) return ''
  if (raw.startsWith('{') || raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw) as { detail?: unknown; message?: unknown }
      const detail = parsed?.detail ?? parsed?.message
      return typeof detail === 'string' ? detail.trim() : ''
    } catch {
      return '' // JSON 인 척하다 깨진 본문은 고객에게 보일 말이 아니다
    }
  }
  // 앞단이 그린 오류 페이지는 고객에게 보일 말이 아니다(위 머리말) — 코드만 남긴다.
  if (PROXY_ERROR_PAGE.test(raw)) return ''
  // 상태코드의 표준 영어 문구뿐이면 사유가 아니다(위 머리말) — 코드만 남긴다.
  if (isBareStatusPhrase(raw, status)) return ''
  return raw // 그 밖의 평문 본문은 서버가 적어 보낸 말이라 그대로 사유로 쓴다
}

/**
 * 실패 → 고객에게 할 말.
 *
 * ① 서버가 준 사유가 있으면 **그 문장만** 싣는다 — 경로·상태코드·JSON 껍데기는 버린다.
 * ② 사유가 없으면 화면이 준 `fallback` 뒤에 상태코드를 괄호로 남긴다.
 *    ★코드를 지우지 않는다★ 고객이 문의할 때 그 숫자가 유일한 단서다.
 * ③ **서버에 닿지도 못한 갈래**는 런타임이 던진 영어를 한국어로 바꾼다(아래 참조).
 * ④ 그 밖의 말(`인증 만료` 등)은 **받은 그대로** 싣는다(§178).
 * ⑤ 메시지가 없거나 `[object Object]` 면 `fallback` 만 싣는다 — 지어내지 않는다.
 */
/**
 * **서버에 닿지도 못했을 때** 런타임이 던지는 말.
 *
 * ★지어낸 문제가 아니다★ `timedFetch`(`src/api/backend.ts:198`)는 `AbortError`(타임아웃)만
 * 한국어로 바꾼다 — 그 밖의 실패는 `throw e` 로 **원본 `TypeError` 를 그대로** 올린다.
 * Chromium 은 인터넷이 끊겼거나·DNS 가 안 풀리거나·서버가 TCP 를 안 받으면 message 가
 * 글자 그대로 `Failed to fetch` 다. 그리고 이 함수는 그것을 그대로 화면에 실었다
 * (`return msg`) — 이 함수를 쓰는 파일이 **49개**다. 그중 자기 자리에서 네트워크 갈래를
 * 따로 걸러 내던 곳은 `Step1Login.tsx:55` · `TrialSignupModal.tsx:38` ·
 * `ChangePasswordModal.tsx:74` · `DeleteAccountModal.tsx:78` **4개뿐**이고,
 * 나머지 45개에서는 고객이 「Failed to fetch」라는 영어를 읽었다.
 *
 * ★완전 일치만 본다★ 서버가 준 사유 안에 이 말이 들어 있을 수 있다(예: 백엔드가
 * 외부 API 실패를 `detail` 에 영어로 적어 보내는 경우). 그건 **서버에 닿은 것**이라
 * 「연결하지 못했습니다」라고 말하면 거짓이다 — 그래서 부분 일치로 잡지 않는다.
 */
const NETWORK_FAIL = /^(?:TypeError:\s*)?(?:Failed to fetch|NetworkError when attempting to fetch resource\.?|Load failed)$/i

/**
 * 닿지 못한 이유를 **고르지 않는다**(§178).
 * 이 갈래에서 우리가 아는 것은 「요청이 서버까지 가지 못했다」 하나뿐이다.
 * 고객 인터넷인지·DNS 인지·서버가 내려간 것인지 브라우저는 구분해 주지 않는다 —
 * 「네트워크를 확인하세요」라고만 하면 서버가 죽은 날 고객이 자기 공유기만 붙잡는다.
 */
/**
 * 닿지 못한 **까닭 절**만 떼어 둔다 (2026-09-20, 조각 `ᵈʳᵛ-g⁶`).
 *
 * ★왜 떼는가★ 자기 머리말을 이미 가진 자리가 있다 — 주문 실패는 「핀큐 서버에 닿지
 * 못했습니다」라고 **어디에** 못 닿았는지까지 말한다(증권사가 아니다). 그 자리에
 * `NETWORK_FAIL_REASON` 을 통째로 붙이면 「서버에 연결하지 못했습니다」가 두 번 된다.
 * 그렇다고 까닭을 제 말로 새로 지으면 어휘가 두 벌이 된다(§178) — 그래서 **까닭만**
 * 떼어 쓰게 한다. `NETWORK_FAIL_RETRY_ADVICE` 를 떼어 둔 것과 같은 이유다.
 * 아래 `NETWORK_FAIL_REASON` 은 이 값으로 다시 이은 것이라 **글자 하나 달라지지 않는다.**
 */
export const NETWORK_FAIL_CAUSE = '인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다'

export const NETWORK_FAIL_REASON = `서버에 연결하지 못했습니다 — ${NETWORK_FAIL_CAUSE}.`

/**
 * 뒤에 붙는 권유. **떼어 쓸 수 있게** 따로 둔다 (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ).
 * 「다시 시도」보다 「먼저 확인」이 순서인 자리가 있다 — 모의투자 계좌 되돌리기가
 * 그렇다(이미 되돌아간 계좌를 한 번 더 되돌리는 것보다 잔고를 보는 것이 먼저다).
 */
export const NETWORK_FAIL_RETRY_ADVICE = '잠시 후 다시 시도해 주세요.'

/** 종전 그대로의 한 문장 — 위 둘을 이은 것이라 **글자 하나 달라지지 않는다.** */
export const NETWORK_FAIL_TEXT = `${NETWORK_FAIL_REASON} ${NETWORK_FAIL_RETRY_ADVICE}`

/* ── 「아직 로그인하지 않았다」 ─────────────────────────
   ★지어낸 문제가 아니다 — 소스로 셀다(2026-09-20)★ PC 는 토큰이 없으면
   `Authorization` 헤더를 **아예 안 붙인다**(`src/api/backend.ts:248` —
   `if (token) headers['Authorization'] = ...`). 그런 요청을 백엔드의
   `HTTPBearer()`(`app/api/deps.py:8`)는 FastAPI 기본값으로 돌려보낸다 —
   **`403 {"detail":"Not authenticated"}`**(fastapi 0.111.0 의 `HTTPBearer.__call__` 을
   설치본에서 읽어 확인했다). 즉 고객은 한국어 화면 한가운데에서
   영어 한 줄을 읽는다.

   ★`backend.ts` 의 401 재발급 길이 이 갈래를 안 잡는다★ 그 재시도는
   `res.status === 401` 일 때만 도는데(`:262`), 위 갈래는 **403** 이라
   그대로 통과해 화면에 실린다.

   ★새 어휘를 지지 않는다(§178)★ 폰이 2026-09-16 에 이미 정해 둔 한 벌을
   그대로 가져왔다(`alpha-mobile/src/lib/apiErrorText.ts`) — 폰은 에뮬레이터에서
   「등록 실패 / Not authenticated」를 **눈으로 보고** 그때 고쳤는데,
   PC 사본은 그때 같이 안 움직였다. 한 짓을 두 말로 적지 않는다.

   ★한국어 사유는 넣지 않는다★ 백엔드가 「세션이 만료되었습니다. 다시
   로그인해주세요.」처럼 제 말로 알려 주는 갈래는 **그 말을 그대로** 전한다
   (`deps.py` 의 401 셋이 전부 한국어다). */
const NOT_LOGGED_IN_MARKERS = [
  'not authenticated',              // FastAPI 기본 — 인증 헤더가 없을 때
  'could not validate credentials', // JWT 표준 문구
  'missing authorization',
]

/* ── 한국어이긴 한데 **할 일을 안 알려 주는** 401 ─────────────────────
   ★위 「한국어 사유는 그대로 간다」의 예외다 — 지어낸 것이 아니라 운영에서
   직접 쟀다(2026-09-24 · 추측 0건)★ `deps.py` 의 401 셋 중 둘은 고객이 할 일을
   말한다(「세션이 만료되었습니다. **다시 로그인해주세요.**」). 그런데 **가장 흔한
   하나**는 안 그렇다 — 액세스 토큰이 시간이 지나 만료되면 `decode_token` 이
   `None` 을 돌려주고(`core/security.py:101` — 만료는 `JWTError` 다) `deps.py:21` 이
   **「유효하지 않은 토큰입니다.」** 로 끊는다. 운영을 찔러 확인했다 ::
       GET https://api.krai.co.kr/api/account/summary  (Bearer 가 만료·불량)
         → 401 · {"detail": "유효하지 않은 토큰입니다.", …}
   고객이 읽는 것은 「유효하지 않은 토큰입니다.」 한 줄이다. '토큰' 은 고객이
   가진 적도, 고칠 수도 없는 내부 물건이라 **할 일이 안 남는다** — 그래서 같은
   버튼을 다시 누르고, 다시 같은 말을 본다. 정작 필요한 것은 「다시 로그인」이다.
   ★같은 자리를 폰은 이미 갈라 놓았다★ `alpha-mobile/src/api/client.ts:236` 이
   401 을 받으면 `expireSession()` 뒤 `AuthExpiredError` 를 던져, 이 문구가 폰
   화면에 닿는 일이 아예 없다. PC 사본만 안 움직였다(`ᵈʳᵛ-c` 부류).
   ★부분 일치로 넓히지 않는다★ 이 문장을 짓는 자리는 백엔드 통틀어 `deps.py:21`
   **한 곳**이고 늘 401 이다(`git grep` 으로 셌다). 반면 같은 파일의
   「사용자를 찾을 수 없습니다.」는 404 로도 여러 곳에서 나므로(auth·crm_admin·
   password_reset·trial·license_service) **넣지 않았다** — 뜻이 갈리는 말을
   로그인 문제로 읽으면 없는 문제를 만든다(§178). */
const SESSION_INVALID_DETAILS = [
  '유효하지 않은 토큰입니다', // `app/api/deps.py:21` — 액세스 토큰 만료·훼손
]

function isSessionInvalidDetail(msg: string): boolean {
  const s = msg.trim().replace(/\.\s*$/, '')
  return SESSION_INVALID_DETAILS.includes(s)
}

/**
 * 「아직 로그인하지 않았다」로 읽어도 되는 사유인가.
 *
 * ★판정을 두 벌로 두지 않으려고 내보낸다★ `isNetworkFailMessage` 와 같은 짜임이다 —
 * 같은 꼴을 부르는 쪽이 정규식을 다시 짓지 않게 한다.
 */
export function isNotLoggedInMessage(msg: string | null | undefined): boolean {
  if (!msg) return false
  if (isSessionInvalidDetail(msg)) return true
  const m = msg.toLowerCase()
  return NOT_LOGGED_IN_MARKERS.some((k) => m.includes(k))
}

/**
 * **무언가를 하려다** 로그인이 없어 막혔을 때 할 말.
 *
 * 폰(`alpha-mobile/src/lib/apiErrorText.ts`)과 **한 글자도 다르지 않다** —
 * 같은 실패를 PC 와 폰이 다르게 말하면 고객은 둘 중 하나를 의심한다.
 */
export const NOT_LOGGED_IN_ACTION_TEXT =
  '로그인이 필요합니다 — 다시 로그인한 뒤 시도해 주세요.'

/**
 * 그 실패가 달고 온 **상태코드**를 뽑는다. 못 뽑으면 `null`.
 *
 * ★판정을 두 벌로 두지 않으려고 내보낸다★ `isNetworkFailMessage` 와 같은 짜임이다.
 * 던지는 꼴은 위 두 정규식이 이미 알고 있는 둘뿐인데(`<경로> → <코드>: <본문>` ·
 * `<코드>: <본문>`), 부르는 쪽이 `msg.includes('404')` 같은 부분 일치를 새로 지으면
 * 본문 안의 숫자까지 걸린다 — `Step1Login.tsx:52` 가 실제로 그 꼴이다.
 *
 * ★서버에 닿지도 못한 회는 `null` 이다★ 그 회에는 상태코드가 아예 없다.
 * 「모른다」와 「0」을 가르는 것은 부르는 쪽의 몫이다(§178).
 */
export function apiErrorStatus(err: unknown): number | null {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  if (!msg) return null
  const m = API_ERROR.exec(msg)
  if (m) return Number(m[2])
  const n = API_ERROR_NO_PATH.exec(msg)
  if (n) return Number(n[1])
  return null
}

export function apiErrorText(err: unknown, fallback: string): string {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  if (!msg || msg === '[object Object]' || msg === 'undefined' || msg === 'null') {
    return fallback
  }

  // ★상태코드 분기보다 **먼저** 본다★ 서버에 닿지 못한 실패에는 상태코드가 없다.
  //
  // ★`fallback` 을 앞에 붙이지 않는다★ 이 함수를 쓰는 두 가지 꼴이 있다.
  //   ⑴ 화면이 직접: `apiErrorText(e, '조건식을 삭제하지 못했습니다.')` — fallback 이 할 말.
  //   ⑵ 사유 추출기: `apiErrorText(e, '알 수 없는 오류')`(`communityBlockState:65` ·
  //      `communityDeleteState:66` · `communityListLoadState:49` · `logsFetchState:68`
  //      `NO_REASON` · `bootProgressBus:136` · `paperMarketListState:78` ·
  //      `playbackLoadReason:71`) — fallback 이 **「사유를 못 찾았다」는 자리표시자**이고,
  //      화면 문장은 부르는 쪽이 앞에 따로 붙인다.
  // 붙이면 ⑵ 에서 「알 수 없는 오류 서버에 연결하지 못했습니다 — …」처럼 **사유를 찾았는데
  // 못 찾았다고 먼저 말하는** 자기모순이 된다. 이 갈래는 사유를 **아는** 갈래라 자리표시자를
  // 쓸 이유가 없다 — 사유 한 문장만 돌려주고, 화면 맥락은 ⑵ 처럼 부르는 쪽이 붙인다.
  if (NETWORK_FAIL.test(msg)) return NETWORK_FAIL_TEXT

  const m = API_ERROR.exec(msg)
  if (m) {
    const reason = reasonFromBody(m[3] ?? '', Number(m[2]))
    // 서버가 준 사유가 영어 인증 문구면 한국어로 바꿼다(위 머리말 참조).
    if (isNotLoggedInMessage(reason)) return NOT_LOGGED_IN_ACTION_TEXT
    return reason ? reason : `${fallback} (${m[2]})`
  }

  const n = API_ERROR_NO_PATH.exec(msg)
  if (n) {
    const reason = reasonFromBody(n[2] ?? '', Number(n[1]))
    if (isNotLoggedInMessage(reason)) return NOT_LOGGED_IN_ACTION_TEXT
    return reason ? reason : `${fallback} (${n[1]})`
  }

  // 접두사 없이 그 말만 올라온 회차도 같은 갈래다.
  if (isNotLoggedInMessage(msg)) return NOT_LOGGED_IN_ACTION_TEXT

  return msg
}

/**
 * **서버에 닿지도 못한 회**인가 — 메시지 한 줄만 보고 가른다
 * (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ).
 *
 * ★규칙을 두 벌로 두지 않으려고 내보낸다★ 폰은 `src/lib/apiErrorText.ts` 가 이미
 * 같은 이름으로 내보내고 있고, 「되돌렸는지 모르는 회」를 가르는 쪽
 * (`mockResetThrown`)이 그 판정을 **다시 짓지 않게** 하려는 것이다. 정규식을 베껴
 * 두면 한쪽만 고쳐진 채 갈라진다.
 */
export function isNetworkFailMessage(msg: string): boolean {
  return NETWORK_FAIL.test(msg.trim())
}

/**
 * 서버가 **답을 안 준** 회인가 — `timedFetch` 가 지은 두 문장을 가른다.
 *
 * ★소스로 셌다(`src/api/backend.ts`)★ 던져지는 꼴은 딱 둘이다.
 *   ⑴ `서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 …`(:215)
 *      — POST/PUT/DELETE. **재시도하지 않고** 그대로 던진다.
 *   ⑵ `서버가 응답하지 않습니다(140초 대기). 잠시 후 다시 시도해 주세요.`(:232)
 *      — 조회 요청의 콜드스타트 재시도까지 실패한 회.
 * 둘 다 뜻은 하나다 — **서버가 받았는지 우리가 모른다.**
 *
 * ★`apiErrorText` 가 가르는 갈래가 아니다★ 이 말들은 우리 클라이언트가 지은
 * 한국어라 `apiErrorText` 는 **받은 그대로** 싣는다(④). 그래서 「사유가 있다」로
 * 읽히는데, 사유가 아니라 «모름» 이다 — 부르는 쪽이 이 자를 **먼저** 대야 한다.
 *
 * ★기존 주문 갈래 둘은 건드리지 않았다★ `backendOrderFailText.isTimeout` 은
 * POST 만 오는 자리라 ⑴ 만 보고(의도한 좁힘), `manualOrderFailText.isTimeout` 은
 * 아예 다른 전송(`bridgeFetch` — 키움 브리지)이다. 셋을 한 벌로 묶는 것은
 * 전송이 정말 같은지 먼저 재야 하는 별도 일이다.
 */
export function isServerNoAnswerMessage(msg: string): boolean {
  const t = msg.trim()
  return t.startsWith('서버가 응답하지 않습니다') || t.includes('응답하지 않았습니다')
}

/**
 * 서버가 **사유를 준** 회인가 — 「모르는 회」에 실패를 단정하지 않으려는 자
 * (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ · 폰의 같은 이름 함수와 같은 규약).
 *
 * ★「닿지 못한 회」는 사유가 아니다★ `Failed to fetch` 는 서버가 한 말이 아니라
 * 런타임이 뭉쳐 준 한 문자열이다 — 그 회에 무슨 일이 있었는지는 모른다.
 * 타임아웃도 같은 «모름» 이지만 그 판정은 {@link isServerNoAnswerMessage} 에 있고,
 * 여기서 같이 보면 「사유 있음」의 뜻이 둘로 갈린다 — **부르는 쪽이 함께 본다.**
 *
 * ★상태코드만 온 회는 사유가 아니다★ `/api/… → 500: ` 처럼 본문이 비었거나
 * `{"detail": [...]}`(422 배열)이면 고객에게 보일 말이 없다 — `apiErrorText` 가
 * `fallback (500)` 으로 메우는 바로 그 갈래다.
 */
export function hasApiErrorReason(err: unknown): boolean {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  if (!msg || msg === '[object Object]' || msg === 'undefined' || msg === 'null') return false
  if (NETWORK_FAIL.test(msg)) return false

  // ★판정을 `apiErrorText` 와 한 벌로 둔다★ 여기만 평문 표준 문구를 「사유 있음」으로
  // 읽으면, 같은 실패를 한 자리는 「사유를 안다」 다른 자리는 「모른다」로 갈라 읽는다.
  const m = API_ERROR.exec(msg)
  if (m) return reasonFromBody(m[3] ?? '', Number(m[2])) !== ''

  const n = API_ERROR_NO_PATH.exec(msg)
  if (n) return reasonFromBody(n[2] ?? '', Number(n[1])) !== ''

  // 접두사 없이 올라온 말(`인증 만료` 등)은 누군가가 **사유로** 준 문장이다.
  return true
}
