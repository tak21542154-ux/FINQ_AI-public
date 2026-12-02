// 폰 「등락 상위」 탭의 실패 빈상태 (2026-09-04, 조각 ㊳⁸)
//
// ★왜 이 파일이 생겼나★ `app/(tabs)/info.tsx` 의 `loadMovers` 는 `catch {` 로
//   예외를 **인자로 받지도 않았다**. 사유가 있는데 안 읽은 게 아니라 손에 쥐지도
//   않은 것이다(화면 ㊳ 의 `notifications.tsx:89`·`my-audit.tsx:50` 과 같은 병).
//   그래서 빈상태가 갈래와 무관하게 고정 한 줄을 찍었다 —
//   「네트워크 또는 서버 연결을 확인한 뒤 아래로 당겨 다시 시도해 주세요.」
//
// 그런데 `src/api/client.ts` 가 던지는 값은 갈래를 들고 있고, 갈래마다 **고객이
// 할 일이 다르다**:
//   · `인증 만료`(`:158`·`:161`) — refresh 까지 실패해 세션이 끊긴 뒤다. 연결은
//     됐다. 당겨서 새로고침해도 안 풀리고 다시 로그인해야 한다 — 종전 문구가 **틀린 갈래**다.
//   · `API Error: {status} — {detail}`(`:173`) — 연결은 됐고 서버가 거절했다.
//     detail 은 백엔드가 고객에게 하라고 지은 말인데 버려지고 있었다.
//   · `서버가 응답하지 않습니다 (110초 대기). … 절전에서 깨어나는 중일 수 있습니다`(`:95`)
//     — 기다리면 풀린다. "연결을 확인하라" 는 할 일을 잘못 알려 준다.
//   · `Network request failed` — 이때만 종전 문구가 맞다.
// 확인 안 된 원인을 확인된 것처럼 말하지 않는다(§178).
//
// ★규칙을 두 벌로 두지 않는다★ 사유를 문장으로 만드는 일은 `quoteFailNote` 한 벌이
// 이미 한다(시세·호가·계좌·알림·감사로그가 그것을 쓴다). 여기서 새로 짓는 것은
// 라우트 한 줄뿐이다. 새 표기 규칙 0개.
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다. 그래서 「당겨서 다시 시도」
// 안내는 갈래를 가리지 않고 남는다(숨기면 네트워크 갈래 고객이 재시도할 자리를 잃는다).

import { quoteFailNote, DEFAULT_QUOTE_FAIL_HINT, type QuoteRoute } from './quoteFailNote';

/** 등락 상위 탭이 두드리는 라우트(`src/api/client.ts` `fetchMovers`). */
export const MOVERS_ROUTE: QuoteRoute = { label: '등락 상위', path: '/api/market/movers' };

/**
 * 빈상태 제목 — 종전 그대로다.
 *
 * ★여기는 안 바꾼다★ 「시세를 불러오지 못했습니다」는 어느 갈래에서도 참인 관측
 * 사실이라 이미 옳다(원인을 단정하지 않는다). 틀렸던 것은 **설명 줄**이다.
 */
export const MOVERS_FAIL_TITLE = '시세를 불러오지 못했습니다';

/** 사유를 한 마디도 못 얻었을 때 남길 종전 문구 — 그때는 이 말이 맞다. */
const DEFAULT_HINT = '네트워크 또는 서버 연결을 확인한 뒤 아래로 당겨 다시 시도해 주세요.';

/** 사유를 얻었을 때 덧붙이는 '다음에 할 일' — 갈래를 가리지 않고 참이다. */
const RETRY_HINT = '아래로 당겨 다시 시도할 수 있습니다.';

/**
 * 등락 상위 탭 빈상태 설명 줄.
 *
 * 사유가 있으면 **받은 말 그대로** 앞세우고(+ 요청한 라우트 한 줄), 뒤에 재시도
 * 안내를 남긴다. 사유가 없으면 종전 문구 그대로다 — `quoteFailNote` 의 기본 문구
 * (`백엔드 연결을 확인해 주세요.`)는 이 탭에 '당겨서 새로고침' 이라는 제 동작이
 * 있어 그대로 쓰면 할 일이 안 읽힌다.
 */
export function moversFailNote(err: unknown): string {
  const body = quoteFailNote(MOVERS_ROUTE, err);
  // 사유가 없으면 `quoteFailNote` 는 자기 기본 문구를 앞세운다. 이 탭은 '당겨서
  // 새로고침' 이라는 제 나름의 동작이 있어 그 문구를 쓰면 할 일이 안 읽힌다 —
  // 그때만 종전 문구로 갈아 끼우고 뒤(라우트·기술 문자열)는 그대로 둔다.
  return body.startsWith(DEFAULT_QUOTE_FAIL_HINT)
    ? DEFAULT_HINT + body.slice(DEFAULT_QUOTE_FAIL_HINT.length)
    : `${body}
${RETRY_HINT}`;
}
