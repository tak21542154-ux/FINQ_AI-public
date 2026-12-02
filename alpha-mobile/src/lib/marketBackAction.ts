/**
 * marketBackAction — 폰 「시세」 종목 헤더 ‹뒤로› 화살표가 **할 일** (순수).
 *
 * ★왜 생겼나 — 폰 소스로 셌다(§178 · 추측 0건 · 2026-10-08)★
 *   ⑴ ★그 화살표는 눌려도 아무 일도 안 했다★ `app/(tabs)/market.tsx` 종목 헤더
 *      맨 왼쪽 `styles.backBtn` 은 ★`onPress` 0개★ 인 `TouchableOpacity` 다.
 *      폰 전체에서 `onPress` 없는 `TouchableOpacity` 를 센 것이 ⟪셋⟫ 이고
 *      그 둘이 이 화면이었다 — 오른쪽 ‹전략› 은 형제 조각이 닫았다
 *      (`lib/marketStrategyRoute` · `02a453670`) · 남은 하나가 이것이다.
 *   ⑵ ★이 화면은 ⟪밀려 들어오는⟫ 화면이기도 하다★ `router.push('/(tabs)/market')`
 *      를 부르는 자리가 ★셋★ 이다 :: `app/condition-search.tsx`(조건검색 결과에서
 *      종목을 누름) · `app/briefing.tsx`(시장 브리핑) · `app/(tabs)/info.tsx`
 *      (거래소 정보). 그렇게 들어온 회에 ⟪돌아갈 자리⟫ 는 ★분명히 있었다★ —
 *      그런데 그 자리로 가는 화살표가 그려져 있고 ★죽어 있었다★.
 *   ⑶ ★고객이 겪던 일★ 조건검색으로 고른 종목을 눌러 시세를 보고 ‹뒤로› 를 눌러도
 *      0픽셀이라, 아래 탭으로 나갈 수밖에 없었고 ★그 순간 결과 목록이 사라졌다★
 *      (조건검색은 밀려 올라간 화면이다) — 다시 조건을 넣어 돌려야 했다.
 *
 * ★그런데 「시세」 는 ⟪아래 탭⟫ 이기도 하다 — 여기가 이 한 벌이 필요한 까닭이다★
 *   `app/(tabs)/_layout.tsx` 에서 `market` 은 ★보이는 탭★ 이다(`instances`·
 *   `scheduled`·`sniper` 처럼 `href: null` 이 아니다). 탭바로 들어온 회에는
 *   `(tabs)` 가 스택의 ★첫 장★ 이라 돌아갈 자리가 ⟪0개⟫ 다 — 그 회에 `router.back()`
 *   을 걸면 ★눌러도 아무 일이 없는 화살표★ 가 그대로 남는다(지금과 같다).
 *   ⟹ ★갈 곳이 없으면 화살표를 ⟪안 그린다⟫★ 못 하는 일을 할 수 있는 것처럼
 *   그려 두지 않는다(§178). 형제 탭 셋이 맨 `router.back()` 하나인 것은 그들이
 *   ⟪밀려서만⟫ 닿는 숨은 탭이기 때문이다 — 이 화면은 두 길 다 있다.
 *
 * ★형제 한 벌과 ⟪일부러⟫ 답을 달리 한다★ `lib/orderReturnAfterLogin.orderBackAction`
 *   은 갈 곳이 없으면 ★첫 화면으로 내보낸다★(`replace`). 그쪽은 ⟪밀려서만⟫ 닿는
 *   화면이라 화살표가 사라지면 나갈 문이 0개가 되기 때문이다. 「시세」 는 아래
 *   탭바가 언제나 서 있어 ★나갈 문이 이미 다섯★ 이고, 탭을 보던 고객을 홈으로
 *   던지는 쪽이 더 놀랍다. ⟹ 같은 물음에 ⟪자리마다 다른 답⟫ 이고 그 사유가 이것이다.
 */

/** ‹뒤로› 화살표가 할 일. 갈 곳이 있으면 뒤로, 없으면 아예 안 그린다. */
export type MarketBackAction = { kind: 'back' } | { kind: 'hidden' }

/**
 * @param canGoBack `router.canGoBack()` 이 준 값. ★모르면 안 그린다★
 * 불리언이 아닌 값(옛 버전이 이 함수를 안 주면 `undefined`)은 «갈 곳이 없다» 로 본다 —
 * 죽은 화살표를 그리는 것보다 ★0픽셀★ 이 정직하다. 탭바는 그 회에도 그대로 있다.
 */
export function marketBackAction(canGoBack: unknown): MarketBackAction {
  return canGoBack === true ? { kind: 'back' } : { kind: 'hidden' }
}

/** 화살표를 그리는가 — 렌더가 읽는 한 칸. */
export function marketBackVisible(canGoBack: unknown): boolean {
  return marketBackAction(canGoBack).kind === 'back'
}

export default marketBackAction;
