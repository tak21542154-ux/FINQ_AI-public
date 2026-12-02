// 폰 인스턴스 탭 실패 빈상태 (2026-09-04, 조각 ㋿¹⁴³)
//
// ★왜 이 파일이 생겼나★ `app/(tabs)/instances.tsx` 는 목록 조회가 실패하면
// 사유와 무관하게 고정 두 줄만 띄웠다 —
//   「백엔드에 연결하지 못했습니다 / 네트워크 연결을 확인한 뒤 다시 시도해 주세요.」
// 사유는 버려진 적이 없다. `src/store/instances.tsx:157` 이 `e?.message` 를 그대로
// `error` 에 담아 두는데, 화면은 그 값을 `error && instances.length === 0` **불리언으로만**
// 읽고 글자는 한 자도 쓰지 않았다.
//
// 그런데 갈래마다 **고객이 할 일이 다르다**(`src/api/client.ts`):
//   · `인증 만료`(`:158`·`:161`) — refresh 까지 실패한 뒤다. 다시 눌러도 안 풀리고
//     다시 로그인해야 한다. 그런데 화면은 네트워크를 들여다보라고 말하고 있었다.
//   · `서버가 응답하지 않습니다 (110초 대기). … 절전에서 깨어나는 중일 수 있습니다`(`:95`)
//   · `API Error: {status} — {detail}`(`:173`) — 백엔드가 지은 말이 그대로 들어 있다.
// 어느 것도 "네트워크 연결을 확인" 이 아니다 — 확인되지 않은 원인을 확인된 것처럼
// 말하는 자리다(§178).
//
// ★규칙을 두 벌로 두지 않는다★ 사유를 문장으로 만드는 일은 이미 `quoteFailNote`
// 한 벌이 한다(시세·호가·계좌 탭이 그것을 쓴다). 여기서는 라우트만 얹는다.
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다.

import { quoteFailNote, type QuoteRoute } from './quoteFailNote';

/** 인스턴스 탭이 두드리는 라우트(`src/api/client.ts:324` `listInstances`). */
export const INSTANCES_ROUTE: QuoteRoute = { label: '인스턴스 목록', path: '/api/instances' };

/**
 * 빈상태 제목.
 *
 * ★원인을 단정하지 않는다★ 종전 제목 「백엔드에 연결하지 못했습니다」는 `인증 만료`·
 * `API Error: 500` 갈래에서 **틀린 말**이었다(연결은 됐고 서버가 거절한 것이다).
 * 여기 남는 것은 어느 갈래에서도 참인 관측 사실 하나뿐이고, 왜 못 불렀는지는
 * 아래 `instancesFailNote()` 가 받은 말 그대로 싣는다.
 */
export const INSTANCES_FAIL_TITLE = '인스턴스 목록을 불러오지 못했습니다';

/**
 * 인스턴스 목록 조회가 막혔을 때 빈상태에 적을 안내문.
 *
 * 첫 줄은 **받은 말 그대로**(아무 말도 못 얻으면 기존 문구),
 * 둘째 줄은 `요청: 인스턴스 목록 /api/instances`.
 */
export function instancesFailNote(err: unknown): string {
  return quoteFailNote(INSTANCES_ROUTE, err);
}
