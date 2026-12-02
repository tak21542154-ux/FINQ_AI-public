/**
 * requestResend — 타임아웃 뒤에 «그 요청을 다시 보내도 되는가» 판정 (순수 · 폰)
 *
 * ★왜 있나 — 2026-09-09 실측(BACKLOG 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴¹ᵃ). 추측 0건, 소스로 셌다★
 *
 * 폰 `src/api/client.ts` 의 `timedFetch` 는 20초(`API_TIMEOUT_MS`) 안에 답이 없으면
 * `AbortError` 를 잡아 **같은 요청을 한 번 더 보낸다**(90초, 콜드스타트 재시도).
 * 그 자리에 **메서드를 보는 곳이 없었다** — GET 이든 POST 든 똑같이 재전송했다.
 * `api.placeInstanceOrder` 도 `request('POST', …)` → `timedFetch` 를 그대로 탄다.
 * 즉 **고객이 [주문 실행] 을 한 번만 눌러도 주문 요청이 증권사로 두 번 나갈 수
 * 있었다.** 타임아웃은 「서버가 못 받았다」가 아니라 **「받았는지 모른다」**이기
 * 때문이다(백엔드가 스스로 타임아웃을 잡았을 때 `order_error_text` 가 「나갔을
 * 가능성이 가장 높은 갈래」라고 적는 바로 그 상황이다).
 *
 * ★PC 는 이 규칙을 이미 갖고 있다★ `alpha-desktop/src/api/backend.ts:212` —
 * 「★POST/PUT/DELETE 는 절대 재시도하지 않는다★ … 주문 POST 를 재전송하면 같은
 * 주문이 증권사에 두 번 나갈 수 있다」. 폰에는 그 게이트가 없었다.
 *
 * ★조회의 콜드스타트 재시도는 없애지 않는다★ 그건 2026-08-17 실측으로 들어간
 * 것이다(Render 가 절전에서 깨는 동안 **첫 고객은 항상 실패**하던 문제).
 * 여기서 막는 것은 **다시 보내면 같은 일이 두 번 일어나는 요청**뿐이다.
 */

/** 다시 보내도 «같은 일이 두 번 일어나지 않는» 메서드. */
const SAFE_METHODS = new Set(['GET', 'HEAD']);

/**
 * 메서드는 비멱등이지만 **다시 보내도 서버 상태가 달라지지 않는** 경로.
 *
 * ★허용은 «셀 수 있는 목록» 으로만 둔다(deny by default)★ 새 POST 가 생겼을 때
 * 아무도 이 파일을 안 고치면 그 요청은 **재전송되지 않는다** — 그쪽이 안전하다.
 *
 * 지금 목록은 «앱에 들어가는 길» 넷뿐이다. 셋 다 주문을 내지 않고 돈을 옮기지
 * 않는다. 그리고 이 길이 정확히 **콜드스타트가 물리는 첫 요청**이다 — 앱을 열면
 * 로그인 화면이 먼저고, 여기서 재시도를 없애면 2026-08-17 에 고친 「첫 고객은
 * 항상 실패한다」가 그대로 돌아온다.
 *
 * ★`DELETE /api/auth/me`(회원 탈퇴)는 일부러 뺐다★ 같은 `/api/auth/` 라도 그건
 * 계정을 지우는 요청이다. 경로 앞머리로 뭉뚱그리지 않고 하나씩 적는다.
 */
const RESEND_SAFE_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/refresh',
  '/api/auth/register',
  '/api/auth/trial-signup',
]);

/**
 * URL 에서 경로만. 스킴+호스트와 쿼리·프래그먼트를 떼고, 끝 슬래시는 하나로 본다.
 * ★`URL` 을 쓰지 않는다★ RN 런타임의 `URL` 은 폴리필 유무를 타므로, 판정이
 * 기기마다 갈리면 안 되는 자리에서는 문자열로만 자른다.
 */
export function pathOfUrl(url: string): string {
  const noOrigin = url.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/]*/, '');
  const noQuery = noOrigin.split(/[?#]/)[0];
  if (!noQuery) return '/';
  return noQuery.length > 1 ? noQuery.replace(/\/+$/, '') || '/' : noQuery;
}

/**
 * 이 요청을 타임아웃 뒤에 **다시 보내도 되는가.**
 *
 * @param url    `timedFetch` 가 받은 URL 그대로(절대·상대 둘 다).
 * @param method 없으면 `fetch` 기본값과 같은 `GET`.
 */
export function isResendSafe(url: string, method?: string | null): boolean {
  const m = (method || 'GET').toUpperCase();
  if (SAFE_METHODS.has(m)) return true;
  return RESEND_SAFE_PATHS.has(pathOfUrl(url));
}

/**
 * 다시 보내지 않고 끝낼 때 고객이 읽을 말.
 *
 * ★PC(`alpha-desktop/src/api/backend.ts:213`)와 **글자까지 같은 문장 한 벌**★
 * 새로 지은 문구가 아니다. 같은 사정을 기기마다 다르게 말하면 둘 중 하나가 곧
 * 거짓이 된다 — 테스트가 PC 원문을 그대로 물고 있다.
 *
 * ★「다시 시도해 주세요」라고 하지 않는다★ 이 갈래는 **실패가 아니라 «모름»** 이다.
 * 요청이 이미 처리됐을 수 있으므로, 다시 누르라는 말이 여기서는 가장 위험하다.
 * 뒤 절(「다시 시도하기 전에 결과를 먼저 확인해 주세요」)은 주문 결과 알림
 * (`orderResultWarning.orderResultParts`)이 그대로 떼어 내 «행동» 줄로 세운다 —
 * 그래서 제목도 「주문 오류」가 아니라 「주문 결과 확인 필요」가 된다.
 */
export function noResendTimeoutText(timeoutMs: number): string {
  return (
    `서버가 ${timeoutMs / 1000}초 안에 응답하지 않았습니다. ` +
    `요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.`
  );
}
