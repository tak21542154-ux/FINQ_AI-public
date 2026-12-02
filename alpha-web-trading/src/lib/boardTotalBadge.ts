/**
 * boardTotalBadge.ts — 웹 「홈페이지」 패널의 네 탭(투자전략·공지·후기·수익공증)
 *  단추에 붙는 ⟪몇 건인가⟫ 한 조각.
 *
 * ★종전 결함(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ `InfoTabs.tsx` 의 그 자리는 ★글자로 박힌 「1,924건」★ 이었다 —
 *    `{tab === "strategy" && (<span …>1,924건</span>)}`. ★잰 값이 아니다.★
 *  ⑵ 같은 화면이 ⟪진짜 센 수⟫ 를 이미 들고 있었다 — 목록 아래 「총 N건」 은
 *    `data.total` 이고, 그 `total` 은 백엔드가 `SELECT COUNT(*)` 로 ★매 회 세는 값★
 *    이다(`content_sync.py _fetch_board`). ⟹ 실제 건수가 1,924 가 아닌 회에는
 *    ★한 화면이 같은 것을 두 수로 말했다★.
 *  ⑶ 그 글자는 ⟪못 받은 회·불러오는 중·연결 오류⟫ 에도 그대로 서 있었다 —
 *    화면이 아무 수도 모르는 순간에 「1,924건」 이라고 적었다(§178 위반).
 *  ⑷ 네 탭 가운데 ★하나만★ 수를 달고 있었다 — 나머지 셋(공지·후기·수익공증)은
 *    건수를 알 길이 0곳이었다.
 *
 * ★이 한 벌이 하는 일★ ⟪잰 값만 적는다⟫ — 탭을 받아올 때마다 그 탭의 `total` 을
 *  기억해 두고, 기억한 탭에만 수를 붙인다. ★모르는 회에는 0픽셀★ 이다(새 낱말 0개 —
 *  「건」 은 이 화면이 이미 쓰는 그 글자다).
 *
 * ★수를 ⟪지어내지 않는다⟫★ 유한한 0 이상의 정수가 아닌 것은 ⟪센 값⟫ 이 아니라
 *  기억하지 않는다(음수·소수·`NaN`·문자열·`null`). 받지 못한 회에는 ★전에 기억한
 *  값도 지운다★ — 지금 확인할 수 없는 수를 계속 말하지 않는다.
 */

/** 탭별로 ⟪잰 건수⟫ 를 쥐는 그릇. 키가 없으면 ⟪모른다⟫ 이고 수를 적지 않는다. */
export type BoardTotals = Readonly<Record<string, number>>;

/** 수를 모르는 회 — 그릇의 빈 모양. */
export const EMPTY_BOARD_TOTALS: BoardTotals = Object.freeze({});

/** 건수 뒤에 붙는 글자 — 이 화면의 「총 N건」 이 이미 쓰는 그 글자다. */
export const BOARD_TOTAL_SUFFIX = "건";

/** ⟪센 값⟫ 인가 — 유한한 0 이상의 정수만 그렇다. */
export function isMeasuredTotal(total: unknown): total is number {
  return (
    typeof total === "number" &&
    Number.isInteger(total) &&
    total >= 0
  );
}

/**
 * 탭 단추에 적을 글자. ★모르는 회에는 `null`★ 이고 그 자리는 0픽셀이다.
 * 0 건인 탭에는 「0건」 을 적는다 — 그것도 ⟪잰 값⟫ 이다.
 */
export function boardTotalBadge(total: unknown): string | null {
  if (!isMeasuredTotal(total)) return null;
  return `${total.toLocaleString("ko-KR")}${BOARD_TOTAL_SUFFIX}`;
}

/** 그 탭을 ★받아낸 회★ — 센 값이면 기억하고, 센 값이 아니면 기억을 지운다. */
export function rememberBoardTotal(
  prev: BoardTotals,
  tab: string,
  total: unknown
): BoardTotals {
  if (!isMeasuredTotal(total)) return forgetBoardTotal(prev, tab);
  if (prev[tab] === total) return prev;
  return Object.freeze({ ...prev, [tab]: total });
}

/** 그 탭을 ★못 받은 회★(연결 오류·이상한 답) — 전에 기억한 수도 지운다. */
export function forgetBoardTotal(prev: BoardTotals, tab: string): BoardTotals {
  if (!(tab in prev)) return prev;
  const next: Record<string, number> = { ...prev };
  delete next[tab];
  return Object.freeze(next);
}
