// 폰 '내 라이선스' 실패 빈상태 (2026-09-20, 조각 ᵈʳᵛ-g¹)
//
// ★왜 이 파일이 생겼나 — 집기 전에 쟀다(`git grep` · 소스로 셌다 · 추측 0건)★
// `app/my-license.tsx` 의 `load()` 는 `catch (e) { console.warn(...) }` 로 **예외를**
// **통째로 버렸고**, 그래서 빈상태는 사유와 무관하게 늘 같은 한 줄만 말했다:
//   「라이선스 정보를 불러올 수 없습니다 / 네트워크 상태를 확인한 뒤 다시 시도해 주세요.」
// 그런데 그 catch 에 떨어지는 갈래는 「닿지 못한 회」만이 아니다
// (`src/api/client.ts` — 전부 같은 `get()` 을 탄다):
//   · `인증 만료` — refresh 까지 실패한 뒤다. 와이파이를 껐다 켜도 안 풀린다.
//   · `Not authenticated` — 세션이 아예 없다. 할 수 있는 일은 로그인 하나뿐이다.
//   · `서버가 응답하지 않습니다 (…초 대기). … 절전에서 깨어나는 중일 수 있습니다`
//     — 운영 백엔드는 잠든다(실측 콜드스타트 64.6초). **기다리면 되는** 회다.
//   · `API Error: {status} — {detail}` — 서버가 지은 사유가 그 안에 들어 있다.
// 어느 것도 「네트워크 상태를 확인」이 아니다 — 확인되지 않은 원인을 확인된 것처럼
// 말하는 자리다(§178).
//
// ★규칙을 두 벌로 두지 않는다★ 사유를 문장으로 만드는 일은 `quoteFailNote` 한 벌이
// 이미 한다(시세·호가·계좌·인스턴스 탭이 그것을 쓴다). 여기서는 라우트만 얹는다.
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다.

import { quoteFailNote, type QuoteRoute } from './quoteFailNote';

/** 이 화면이 두드리는 라우트(`src/api/client.ts:1037` `getMyLicense`). */
export const MY_LICENSE_ROUTE: QuoteRoute = {
  label: '내 라이선스',
  path: '/api/account/license',
};

/**
 * 라이선스 조회가 막혔을 때 빈상태에 적을 안내문.
 *
 * 첫 줄은 **받은 말 그대로**(아무 말도 못 얻으면 기존 문구),
 * 둘째 줄은 `요청: 내 라이선스 /api/account/license`.
 *
 * ★사유가 없는 회에도 「네트워크 상태를 확인」으로 돌아가지 않는다★ 그때 남는 말은
 * 제품 전체가 쓰는 기본 한 벌(`DEFAULT_QUOTE_FAIL_HINT`)이다 — 여기서 새로 짓지 않는다.
 */
export function myLicenseFailNote(err: unknown): string {
  return quoteFailNote(MY_LICENSE_ROUTE, err);
}
