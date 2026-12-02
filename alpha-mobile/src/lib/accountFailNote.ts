// 폰 계좌 탭(잔고·체결·미체결·수익현황) 실패 빈상태의 둘째 줄 (2026-08-28)
//
// ★왜 이 파일이 생겼나★ `app/(tabs)/account.tsx` 의 `load()` 는 다섯 요청을
// `Promise.allSettled` 로 묶는데, 거절된 항목의 `.reason` 을 **한 번도 읽지 않고**
//   `{ s: 'error', d: [] }`
// 로만 접었다. 사유가 손안에 있었는데 버린 것이다. 그래서 네 탭 모두 무슨 일이
// 일어났든 "백엔드 연결을 확인해 주세요." 한 마디만 떴다.
//
// 버려진 말은 이미 사유를 들고 있었다(`src/api/client.ts`):
//   · `인증 만료`(`:143·146`) — 계좌 라우트는 전부 로그인이 필요하다.
//   · `서버가 응답하지 않습니다 (110초 대기). … 절전에서 깨어나는 중일 수 있습니다`(`:95`)
//   · `API Error: {status} — {detail}`(`:158`) — 백엔드가 지은 말이 그대로 들어 있다.
// 이 중 어느 것도 "백엔드 연결을 확인해 주세요" 가 아니다. **세션이 만료된 것이
// 가장 흔한 갈래인데** 화면은 통신을 의심하게 만들어, 다시 로그인하면 풀릴 일에
// 새로고침만 반복하게 된다(§178 — 확인되지 않은 원인을 확인된 것처럼 말한다).
//
// ★여기는 잔고·체결이 걸린 자리다★ 시세는 틀리면 다시 보면 되지만, 계좌 화면이
// 이유 없이 비면 고객은 '내 주문이 어떻게 됐는지' 를 모른 채 서 있게 된다.
//
// 사유를 문장으로 만드는 규칙은 시세 쪽 `quoteFailNote.ts` 한 벌을 그대로 쓴다
// (규칙을 두 벌로 두지 않는다). ★사유를 해석하지 않는다★ — 받은 말을 그대로
// 전하고, 어느 요청이 막혔는지만 덧붙인다.

import { quoteFailNote, type QuoteRoute } from './quoteFailNote';

/**
 * 계좌 화면이 두드리는 라우트들.
 *
 * ★라벨은 고객이 보는 탭 이름 그대로다★ 사유 줄에 '체결' 이라고 적혀 있으면
 * 고객이 지금 보고 있는 탭과 바로 이어진다. 경로는 문의가 왔을 때 어느 라우트인지
 * 한 줄로 갈리게 하려고 함께 적는다(`src/api/client.ts:246~257` 과 같은 문자열).
 */
export const HOLDINGS_ROUTE: QuoteRoute = { label: '잔고', path: '/api/account/holdings' };
export const EXECUTED_ROUTE: QuoteRoute = { label: '체결', path: '/api/account/executed' };
export const PENDING_ROUTE: QuoteRoute = { label: '미체결', path: '/api/account/pending' };
// `getProfit(days)` 는 질의문자열을 붙이지만, 창 길이는 이 달에 따라 달라지는
// 우리 쪽 사정이라 고객에게 보이는 줄에는 적지 않는다(라우트를 밝히는 것이 목적).
export const PROFIT_ROUTE: QuoteRoute = { label: '수익현황', path: '/api/account/profit' };

/**
 * 계좌 탭 하나가 막혔을 때 그 빈상태에 적을 안내문.
 *
 * 첫 줄은 **받은 말 그대로**(아무 말도 못 얻으면 기존 문구),
 * 둘째 줄은 `요청: {라벨} {경로}`.
 */
export function accountFailNote(route: QuoteRoute, err: unknown): string {
  return quoteFailNote(route, err);
}
