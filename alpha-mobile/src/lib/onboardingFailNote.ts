// 폰 '시작 가이드' 실패 빈상태 (2026-09-20, 조각 ᵈʳᵛ-g¹)
//
// ★왜 이 파일이 생겼나 — 집기 전에 쟀다(`git grep` · 소스로 셌다 · 추측 0건)★
// `app/onboarding.tsx` 의 `load()` 도 `catch (e) { console.warn(...) }` 로 **예외를**
// **통째로 버렸고**, 빈상태는 사유와 무관하게 늘 같은 한 줄만 말했다:
//   「진행률을 불러올 수 없습니다 / 네트워크 상태를 확인한 뒤 다시 시도해 주세요.」
// 갈래가 여럿인 것은 `myLicenseFailNote.ts` 머리말에 적은 그대로다 — 둘 다 같은
// `client.get()` 을 탄다.
//
// ★이 화면은 «가입 직후» 에도 열린다★ 홈 상단 카드·가입 직후 자동 진입이라, 제품을
// 처음 여는 사람이 여기서 「네트워크 상태를 확인」을 읽으면 자기 폰부터 의심한다.
// 실제로는 서버가 절전에서 깨어나는 중이거나(실측 콜드스타트 64.6초) 세션이 아직
// 안 붙은 회일 수 있다.
//
// ★규칙을 두 벌로 두지 않는다★ 사유 문장은 `quoteFailNote` 한 벌이 짓는다.

import { quoteFailNote, type QuoteRoute } from './quoteFailNote';

/** 이 화면이 두드리는 라우트(`src/api/client.ts:1023` `getOnboardingProgress`). */
export const ONBOARDING_ROUTE: QuoteRoute = {
  label: '시작 가이드 진행률',
  path: '/api/onboarding/progress',
};

/**
 * 온보딩 진행률 조회가 막혔을 때 빈상태에 적을 안내문.
 *
 * 첫 줄은 **받은 말 그대로**(아무 말도 못 얻으면 기존 문구),
 * 둘째 줄은 `요청: 시작 가이드 진행률 /api/onboarding/progress`.
 */
export function onboardingFailNote(err: unknown): string {
  return quoteFailNote(ONBOARDING_ROUTE, err);
}
