/**
 * headerSessionAction — 상단줄 문 아이콘이 «로그아웃» 인가 «로그인» 인가 · 폰 (2026-11-08)
 *
 * ★지어낸 문제가 아니다 — v1.0.7 APK 를 에뮬레이터에 깔아 눌러 봤다★
 * 세션이 만료돼 로그아웃된 뒤 앱을 다시 켜면, 홈은 둘러보기(비로그인) 상태로 열린다
 * (`store/auth.ts` 의 `ExpiryListener` 머리말 — 처음 켠 사람을 로그인으로 밀지 않는다).
 * 그런데 상단줄 오른쪽 문 아이콘은 늘 [로그아웃] 이었다. 로그인하지 않은 고객이
 * 그것을 누르면 「로그아웃하시겠습니까?」를 묻고, 홈 어디에도 [로그인] 손잡이가 없었다 —
 * 들어갈 길을 찾으려면 없는 세션을 «로그아웃» 해야 했다.
 *
 * 이제 세션이 없으면 같은 자리가 [로그인] 이 되어 곧장 로그인 화면으로 간다.
 * 세션이 있으면 종전 그대로다(확인 물음 → 뒷정리 → 로그인 화면, `lib/signOut`).
 *
 * ★이 파일은 React·라우터를 모른다★ 판정만 한다 — 그래서 그대로 시험한다.
 */

export type HeaderSessionAction = {
  /** 무엇을 할까 — `signOut` = 확인 후 로그아웃 · `signIn` = 로그인 화면으로. */
  kind: 'signOut' | 'signIn';
  /** 아이콘 이름표(스크린리더가 읽는 글자). ★새 어휘 0글자★ 앱이 쓰던 두 말이다. */
  label: '로그아웃' | '로그인';
  /** Ionicons 이름. */
  icon: 'exit-outline' | 'log-in-outline';
};

const SIGN_OUT: HeaderSessionAction = { kind: 'signOut', label: '로그아웃', icon: 'exit-outline' };
const SIGN_IN: HeaderSessionAction = { kind: 'signIn', label: '로그인', icon: 'log-in-outline' };

/**
 * 지금 세션이 있는가로 문 아이콘을 정한다.
 * ★참일 때만 로그아웃이다★ 모르는 값(`undefined` 등)이 오면 로그인 쪽 — 없는 세션을
 * 「로그아웃하시겠습니까?」로 묻는 것이 고친 결함이다.
 */
export function headerSessionAction(hasSession: boolean | null | undefined): HeaderSessionAction {
  return hasSession === true ? SIGN_OUT : SIGN_IN;
}
