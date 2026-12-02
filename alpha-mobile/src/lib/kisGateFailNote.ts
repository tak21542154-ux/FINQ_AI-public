// 폰 인스턴스 탭 「🔌 KIS 실거래 게이트」 상태를 못 읽었을 때의 안내문 (2026-10-02)
//
// ★지어낸 문제가 아니다 — 소스로 셌다★ `app/(tabs)/instances.tsx:164` 이 실패 안내를
// 손으로 적고 있었다:
//
//     ${apiErrorText(e, '서버에 연결되지 않았습니다.')}
//     요청: KIS 실거래 게이트 /api/kis/gate
//
// 두 가지가 틀려 있었다.
//
// ★① 적어 둔 경로가 ★없는 경로★ 였다(§178)★ 폰이 실제로 두드리는 것은
//   `src/api/client.ts` `getKisGateStatus()` → **`/api/brokers/kis/gate-status`** 다
//   (백엔드 `app/api/routes/brokers_test.py:180` · `public_router` prefix
//   `/api/brokers/kis`). `/api/kis/gate` 는 **백엔드 어디에도 없다** — 저장소 전체를
//   `/api/kis/gate` 로 훑어 나온 자리는 이 한 줄과 PC 쪽 테스트의 더미 문자열뿐이다.
//   「요청: <이름> <경로>」 줄은 **고객이 지원팀에 옮겨 적을 값**이라 일부러 적는
//   줄인데(`customerNoApiPath.test.ts` 머리말), 옮겨 적어도 아무 데도 닿지 않는
//   경로였다. 막힌 고객이 할 수 있는 일 하나가 헛걸음이었다.
//
// ★② 로그인 전에도 그 줄을 붙였다★ `apiErrorText` 는 인증 헤더가 없는 회를
//   「로그인이 필요합니다 — …」로 바꿔 주는데, 손으로 적은 템플릿이 그 뒤에
//   라우트 줄을 **무조건** 이어 붙였다. `quoteFailNote` 머리말이 못 박아 둔 바로 그
//   자리다 — 로그인 전은 **고장이 아니라서** 문의할 것이 없고, 경로를 붙이면
//   고객을 겁줄 뿐이다. 같은 탭의 목록 쪽(`instancesFailNote`)은 이미 이 규칙을
//   지키고 있었고 이 카드만 빠져 있었다.
//
// ★규칙을 두 벌로 두지 않는다★ 사유를 문장으로 만드는 일은 `quoteFailNote` 한 벌이
// 한다(시세·호가·계좌·인스턴스 목록이 그것을 쓴다). 여기서는 라우트만 얹는다.
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다.
//
// ★경로를 두 곳에 적지 않는다★ `src/api/client.ts` 의 `getKisGateStatus()` 가 아래
// `KIS_GATE_ROUTE.path` 를 **그대로 써서** 요청한다. 손으로 베낀 사본이 0곳이라
// ①이 다시 벌어질 수 없다 — 경로를 옮기면 요청과 안내가 함께 따라간다.

import { quoteFailNote, type QuoteRoute } from './quoteFailNote';

/**
 * 게이트 상태 라우트.
 *
 * ★이 값이 요청 그 자체다★ `src/api/client.ts` `getKisGateStatus()` 가 이
 * `path` 로 `GET` 한다. 여기 말고 경로를 적는 자리는 없다.
 */
export const KIS_GATE_ROUTE: QuoteRoute = {
  label: 'KIS 실거래 게이트',
  path: '/api/brokers/kis/gate-status',
};

/**
 * 게이트 상태를 못 읽었을 때 카드 밑줄에 적을 안내문.
 *
 * 첫 줄은 **받은 말 그대로**(아무 말도 못 얻으면 기존 문구),
 * 둘째 줄은 `요청: KIS 실거래 게이트 /api/brokers/kis/gate-status`.
 * 로그인 전 갈래는 둘째 줄이 **없다**(위 ② 참조).
 */
export function kisGateFailNote(err: unknown): string {
  return quoteFailNote(KIS_GATE_ROUTE, err);
}
