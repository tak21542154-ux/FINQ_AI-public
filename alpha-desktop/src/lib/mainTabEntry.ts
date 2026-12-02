/**
 * mainTabEntry — 「전체화면 탭을 그려 놓고 탭줄에 자리가 없는가」 (2026-09-14 · BACKLOG ᵈᵒᵒʳ-d)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 폰에서 `crypto-home` 이 「다 만들어 놓고 문이
 * 없던」 화면이었듯(→ `alpha-mobile/src/lib/hiddenTabEntry.ts`), PC 에도 같은 꼴이
 * 있었다. `TradingScreen.tsx` 는 `mainTab === 'strategy'` 로 화면 한 장을 그리는데
 * (전략 실행 목록 + 전략 패널) 그 id 가 `MAIN_TABS` 에도 `TOOL_TABS` 에도 **없었다.**
 * 유일한 문은 `OnboardingChecklist` 의 '전략 만들기' 버튼 하나였고, 그 카드는
 * 실계좌를 연동하면 통째로 사라진다 — **돈을 내는 고객일수록 못 닿았다.**
 *
 * ★`setMainTab('x')` 를 문으로 세지 않는다★ 그렇게 세면 이번 결함이 「문 1건」으로
 * 통과한다. 조건이 붙은 버튼은 사라질 수 있으니 **상시 노출되는 탭줄 자리**만 문으로
 * 센다. 전체화면 탭의 문은 탭줄이어야 한다는 것이 이 앱의 규칙이다.
 *
 * 이 파일은 판정만 한다(파일을 읽지 않는다 — 읽는 것은 테스트의 몫이다).
 */

/**
 * 일부러 탭줄에 두지 않는 id 와 그 사유.
 *
 * ★사유 없이 넣지 마라★ 여기 넣는 순간 그 화면은 아무도 안 재는 자리가 된다.
 */
export const TABBAR_EXEMPT: Record<string, string> = {
  // (#23) '📜 내 기록'은 부가서비스에서 뺐다 — 화면 하단 BottomLogDrawer 로 옮겼다.
  // 예전 버전에서 이 값을 저장해 둔 고객이 열었을 때 빈 화면을 보지 않도록
  // 통합 대시보드를 대신 그리는 **폴백**이다. 새로 고를 수 있어야 하는 화면이 아니다.
  mylogs: '구버전 저장값 폴백 — 통합 대시보드를 대신 그린다(#23)',
};

/** `{mainTab === 'x' && (` 로 전체화면을 그리는 id 전부. */
export function renderedMainTabs(screenSrc: string): string[] {
  const ids = new Set<string>();
  for (const m of screenSrc.matchAll(/mainTab\s*===\s*'([^']+)'/g)) ids.add(m[1]);
  return [...ids];
}

/** `{ id: 'x', label: '…' }` 꼴의 탭줄 정의에서 id 전부. MAIN_TABS·TOOL_TABS 둘 다 같은 꼴이다. */
export function tabBarIds(...srcs: string[]): string[] {
  const ids = new Set<string>();
  for (const src of srcs) {
    for (const m of src.matchAll(/\{\s*id:\s*'([^']+)'\s*,\s*label:/g)) ids.add(m[1]);
  }
  return [...ids];
}

/** 그려 놓고 탭줄에 자리가 없는 id. 비어 있어야 옳다. */
export function mainTabsWithoutTabBarEntry(screenSrc: string, ...tabBarSrcs: string[]): string[] {
  const bar = new Set(tabBarIds(...tabBarSrcs));
  return renderedMainTabs(screenSrc).filter((id) => !bar.has(id) && !(id in TABBAR_EXEMPT));
}
