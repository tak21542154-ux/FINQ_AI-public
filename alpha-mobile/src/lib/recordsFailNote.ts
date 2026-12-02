// 폰 「알림」·「실주문 감사 로그」의 실패 빈상태 (2026-09-04, 조각 ㋿¹⁴⁹)
//
// ★왜 이 파일이 생겼나★ 두 화면 모두 조회가 막히면 사유와 무관하게 고정 한 줄만 찍었다 —
//   「네트워크·서버 상태를 확인한 뒤 당겨서 새로고침해 주세요. 예시 …로 대체하지 않습니다.」
// 그 자리의 `catch` 는 예외를 **인자로 받지도 않았다**(`app/notifications.tsx:89`
// `catch {`, `app/my-audit.tsx:50` `catch {`). 사유가 있는데 안 읽은 게 아니라
// 아예 손에 쥐지 않은 것이다.
//
// 그런데 갈래마다 **고객이 할 일이 다르다**(`src/api/client.ts`):
//   · `인증 만료`(`:158`·`:161`) — refresh 까지 실패한 뒤다. 연결은 됐고 세션이 끊겼다.
//     당겨서 새로고침해도 안 풀리고 다시 로그인해야 한다 — 종전 문구가 **틀린 갈래**다.
//   · `API Error: {status} — {detail}`(`:173`) — 연결은 됐고 서버가 거절했다.
//     detail 은 백엔드가 고객에게 하라고 지은 말인데 버려지고 있었다.
//   · `서버가 응답하지 않습니다 (110초 대기). … 절전에서 깨어나는 중일 수 있습니다`(`:95`)
//     — 기다리면 풀린다. "확인한 뒤 새로고침" 은 할 일을 잘못 알려 준다.
//   · `Network request failed` — 이때만 종전 문구가 맞다.
// 확인 안 된 원인을 확인된 것처럼 말하지 않는다(§178).
//
// ★이 둘을 한 파일에 두는 이유★ 같은 병이고 같은 성격의 화면이다 — 둘 다 **실주문의
// 기록**을 보는 자리라(감사로그는 자본시장법 §6 증적, 알림은 그 감사로그 기반이다)
// '왜 못 봤는지' 가 특히 중요하다. 라우트만 다르다.
//
// ★규칙을 두 벌로 두지 않는다★ 사유를 문장으로 만드는 일은 `quoteFailNote` 한 벌이
// 이미 한다(시세·호가·계좌·인스턴스 탭이 그것을 쓴다). 여기서 새로 짓는 것은 라우트
// 두 줄과 빈상태 제목뿐이다. 새 표기 규칙 0개.
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다. 그래서 「당겨서 새로고침」 안내는
// 갈래를 가리지 않고 남는다(해석 없이 숨기면 네트워크 갈래 고객이 재시도할 자리를 잃는다).
// ★'지어내지 않는다' 는 약속은 지운 게 아니라 옮겼다★ 종전 문구의 뒷문장
// (「예시 …로 대체하지 않습니다」)은 §178 을 고객에게 못박는 말이라 그대로 남긴다.

import { DEFAULT_QUOTE_FAIL_HINT, quoteFailNote, type QuoteRoute } from './quoteFailNote';

/** 알림 화면이 두드리는 라우트(`src/api/client.ts:752` `getNotifications`). */
export const NOTIFICATIONS_ROUTE: QuoteRoute = { label: '알림', path: '/api/notifications' };

/** 감사 로그 화면이 두드리는 라우트(`src/api/client.ts:745` `getMyAuditLog`). */
export const AUDIT_ROUTE: QuoteRoute = { label: '실주문 감사 로그', path: '/api/audit/my-orders' };

/** 시장 브리핑 화면이 두드리는 라우트(`src/api/client.ts:654` `getTodayBriefings`). */
export const BRIEFING_ROUTE: QuoteRoute = { label: '시장 브리핑', path: '/api/briefing/today' };

/** 매매일지 화면이 두드리는 라우트(`src/api/client.ts` `getMyTradeLogs`). */
export const TRADE_LOGS_ROUTE: QuoteRoute = { label: '매매일지', path: '/api/trade-logs' };

/** 접속 기록 화면이 두드리는 라우트(`src/api/client.ts` `getMyAccessLogs`). */
export const ACCESS_LOGS_ROUTE: QuoteRoute = { label: '접속 기록', path: '/api/access-logs' };

/**
 * 빈상태 제목 — 종전 그대로다.
 *
 * ★여기는 안 바꾼다★ 「…를 불러오지 못했습니다」는 어느 갈래에서도 참인 관측 사실이라
 * 이미 옳다(원인을 단정하지 않는다). 틀렸던 것은 **설명 줄**이다.
 */
export const NOTIFICATIONS_FAIL_TITLE = '알림을 불러오지 못했습니다';
export const AUDIT_FAIL_TITLE = '감사 기록을 불러오지 못했습니다';
export const BRIEFING_FAIL_TITLE = '브리핑을 불러오지 못했습니다';
export const TRADE_LOGS_FAIL_TITLE = '매매일지를 불러오지 못했습니다';
export const ACCESS_LOGS_FAIL_TITLE = '접속 기록을 불러오지 못했습니다';

/**
 * §178 을 고객에게 못박는 뒷문장. 두 화면이 각자 지어내던 것을 한 벌로 모았다.
 * 지어낸 데이터로 대체하지 않는다는 약속은 갈래와 무관하게 늘 참이다.
 */
const NO_FABRICATION = {
  notifications: '예시 알림으로 대체하지 않습니다.',
  audit: '예시 기록으로 대체하지 않습니다.',
  briefing: '추정치로 대체하지 않습니다.',
  tradeLogs: '예시 기록으로 대체하지 않습니다.',
  accessLogs: '예시 기록으로 대체하지 않습니다.',
} as const;

/** 사유를 한 마디도 못 얻었을 때 남길 종전 문구 — 그때는 이 말이 맞다. */
const DEFAULT_HINT = '네트워크·서버 상태를 확인한 뒤 당겨서 새로고침해 주세요.';

function note(route: QuoteRoute, err: unknown, promise: string): string {
  // 사유가 없으면 `quoteFailNote` 는 자기 기본 문구(`DEFAULT_QUOTE_FAIL_HINT`)를
  // 앞세운다. 이 두 화면은 '당겨서 새로고침' 이라는 제 나름의 동작이 있어 그 문구를
  // 쓰면 할 일이 안 읽힌다 — 사유가 없을 때는 종전 문구를 그대로 쓴다.
  // ★그 문구를 손으로 베끼지 않는다★ 2026-10-17 에 그 기본 문구의 낱말이 바뀌었을 때
  //   여기 사본이 안 따라오면 이 두 화면만 조용히 종전 문구로 되돌아간다(실제로 이
  //   파일이 그 사본을 두 곳에 들고 있었다) — 한 벌을 엮어 쓴다.
  const body = quoteFailNote(route, err);
  const head = body.startsWith(DEFAULT_QUOTE_FAIL_HINT)
    ? DEFAULT_HINT + body.slice(DEFAULT_QUOTE_FAIL_HINT.length)
    : body;
  return `${head}\n${promise}`;
}

/** 알림 화면 빈상태 설명 줄. */
export function notificationsFailNote(err: unknown): string {
  return note(NOTIFICATIONS_ROUTE, err, NO_FABRICATION.notifications);
}

/** 감사 로그 화면 빈상태 설명 줄. */
export function auditFailNote(err: unknown): string {
  return note(AUDIT_ROUTE, err, NO_FABRICATION.audit);
}

/**
 * 시장 브리핑 화면 빈상태 설명 줄(조각 ㊳¹¹).
 *
 * ★이 화면이 여기 붙는 이유★ 위 둘과 같은 병이고 같은 동작('당겨서 새로고침')이다.
 * 그리고 이 화면은 §178 이력이 특히 무거운 자리다 — 예전에는 조회가 실패하면
 * `buildDemoBriefing()` 이 하드코딩 시세와 '강매수/매수' 신호, `Math.random()` 주문건수를
 * 실데이터와 구분 없이 띄웠다(`app/briefing.tsx` 머리말). 그 약속(「추정치로 대체하지
 * 않습니다」)은 갈래와 무관하게 늘 참이라 **마지막 줄로 그대로 남긴다.**
 */
export function briefingFailNote(err: unknown): string {
  return note(BRIEFING_ROUTE, err, NO_FABRICATION.briefing);
}

/**
 * 매매일지 화면 빈상태 설명 줄(2026-09-14).
 *
 * ★이 화면이 여기 붙는 이유★ 위 셋과 같은 병이고 같은 동작('당겨서 새로고침')이다.
 * 그리고 매매일지는 **실주문의 기록**이라 '왜 못 봤는지' 가 특히 중요한 자리다 —
 * 고객이 이 화면을 여는 까닭 자체가 「내 주문이 왜 안 됐지」 이기 때문이다.
 */
export function tradeLogsFailNote(err: unknown): string {
  return note(TRADE_LOGS_ROUTE, err, NO_FABRICATION.tradeLogs);
}

/**
 * 접속 기록 화면 빈상태 설명 줄(2026-09-14).
 *
 * ★이 화면이 여기 붙는 이유★ 위 넷과 같은 병이고 같은 동작('당겨서 새로고침')이다.
 * 그리고 여긴 **보안 화면**이라 '왜 못 봤는지' 가 특히 중요하다 — 고객이 이 화면을
 * 여는 까닭 자체가 「내 계정에 누가 들어왔지」 이기 때문이다. 조회가 막힌 것을
 * 「기록이 없다」로 읽게 두면 안심시키는 거짓말이 된다(§178).
 */
export function accessLogsFailNote(err: unknown): string {
  return note(ACCESS_LOGS_ROUTE, err, NO_FABRICATION.accessLogs);
}
