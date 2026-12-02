/**
 * sessionRestore — 앱이 새로 뜰 때(새로고침 포함) 로그인 화면을 건너뛰고 메인으로
 * 바로 들어갈지 정한다.
 *
 * ★고치는 문제 둘(실사용 버그 리포트, 2026-11-02)★
 *  ⑴ 「새로고침을 누르면 로그인 첫 화면으로 돌아간다」 — 타이틀바의 [🔄 새로고침]
 *    (`TitleBar.tsx`)은 `window.location.reload()` 라 렌더러가 통째로 다시 뜬다.
 *    그런데 `useAppStore` 의 `screen` 은 **일부러** persist 하지 않는다(실데이터
 *    없이 'main' 을 거짓으로 되살리지 않으려는 §178 뜻 — `useAppStore.ts` 의
 *    `partialize` 주석). 그 판단 자체는 옳지만, 종전에는 그 자리에 "방금 전까지
 *    이 실행에서 로그인해 있었다" 를 구별할 근거가 **아예 없어서** 토큰이 멀쩡히
 *    `localStorage` 에 남아 있어도 매번 로그인 화면부터 다시 그렸다.
 *  ⑵ 「"자동 로그인"을 체크했는데도 로그인이 풀린다」 — `Step1Login` 의 그 체크박스는
 *    `useState` 값만 있고 저장·복원 어디에도 쓰이지 않는 죽은 UI 였다
 *    (`grep -rn autoLogin src` — 선언·렌더 두 곳 말고 0곳).
 *
 * ★구별하는 법★
 *  · `sessionStorage` 는 같은 렌더러가 살아 있는 동안(=새로고침을 건너)에만 남고,
 *    앱을 통째로 껐다 켜면(새 프로세스·새 렌더러) 비어 있다 — "방금 전까지 이
 *    실행에서 로그인해 있었다"의 근거로 쓴다. 새로고침 한 번으로 세션을 잃지
 *    않는 것은 "자동 로그인" 체크 여부와 무관하다 — 체크박스는 **완전히 새로
 *    켠 실행**에만 영향을 준다.
 *  · `localStorage` 의 "자동 로그인" 플래그는 완전 재시작에도 남아, 체크하고
 *    로그인한 고객만 다음 실행에서도 로그인 화면을 건너뛰게 한다.
 *
 * ★토큰이 없으면 무조건 로그인 화면이다★ 두 플래그가 모두 서 있어도 로그인
 * 자체를 지어내지 않는다(§178) — 토큰이 없다는 것은 로그인한 적이 없거나
 * 로그아웃했다는 뜻이다.
 */
export interface SessionRestoreInput {
  /** `localStorage.getItem('alpha_token')` — 지금 들고 있는 액세스 토큰이 있는가. */
  hasToken: boolean
  /** 같은 실행(새로고침 포함) 안에서 이미 로그인해 있었는가 — `sessionStorage` 근거. */
  sessionActive: boolean
  /** "자동 로그인" 을 켜고 로그인했는가 — `localStorage` 근거(완전 재시작에도 남는다). */
  autoLogin: boolean
}

export function shouldRestoreMainScreen(input: SessionRestoreInput): boolean {
  if (!input.hasToken) return false
  return input.sessionActive || input.autoLogin
}
