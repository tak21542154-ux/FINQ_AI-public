/**
 * portfolioClassAmountText — 폰 포트폴리오 「자산군별 비중」 한 줄의 **금액 칸**이
 * ⟪못 읽은 0원⟫ 을 금액처럼 적지 않게 하는 한 벌.
 *
 * ★고치기 전에 있던 것(2026-10-08 · 소스로 셌다 · 추측 0건)★
 *   `app/portfolio.tsx` 의 자산군 줄은 서버가 준 `by_asset_class` 를 **그대로**
 *   그렸다 — `{fmtKRW(v.asset_krw)} ({v.pct.toFixed(1)}%)` 와 `현금 {fmtKRW(v.cash_krw)}`.
 *   그런데 집계(`portfolio_aggregator.build_user_portfolio`)가 자산군 금액을 더하는
 *   자리는 **모의계좌 상태(`PaperAccountState`)뿐**이다. 그래서
 *     ⑴ 그 자산군에 **실계좌만** 있는 고객 — 금액을 더하는 코드가 0줄이다 →
 *        `asset_krw`·`cash_krw` 가 **둘 다 0 으로 남는다**
 *     ⑵ 보유 종목 **현재가를 못 가져온** 자산군 — `asset_krw` 가 0 으로 남는다
 *        (집계가 `unvalued_asset_classes` 로 그렇게 말해 두었다)
 *   두 회 모두 화면은 「🇰🇷 국내주식 0 (0.0%) · 1개 · 가동 1 · 현금 0」 이라고
 *   적었다. 5천만원이 들어 있는 실계좌 고객이 **비중 0.0% 와 빈 막대**를 확정된
 *   수로 읽었다. 그 0 은 「없다」가 아니라 「못 읽었다」다(§178).
 *   같은 집계를 읽는 텔레그램 `/잔고` 도 같은 줄을 적고 있었다(같은 조각이 고쳤다).
 *
 * ★위의 「총평가」 각주로는 못 메운다★ 그 각주(`summary.notice`)는 **계좌 수**만
 *   적는다 — 「1개 계좌는 합계에서 제외했습니다」. 어느 자산군인지 말하지 않고,
 *   그러는 동안 자산군 줄은 여전히 **0 과 0.0%** 를 숫자로 들이민다.
 *
 * ★단정 여부는 지어내지 않는다 — 집계가 말해 준다★ `asset_known`·`cash_known`
 *   (2026-10-08 추가). `false` 인 회에만 못 읽었다고 적는다.
 *   ★`undefined` 는 「못 읽었다」가 아니다★ 이 칸을 모르는 **구버전 서버**이므로
 *   종전 글자를 **한 글자도 바꾸지 않는다**(모르면 침묵한다 · §178).
 *
 * ★새 어휘 0단어★ 「평가」·「현금」·「미확인」 은 이 앱이 이미 쓰는 말이다.
 */

/** 이 판정이 실제로 읽는 칸만 요구한다. */
export type ClassAmountMetric = {
  asset_krw?: number | null;
  cash_krw?: number | null;
  pct?: number | null;
  asset_known?: boolean;
  cash_known?: boolean;
};

/** 못 읽은 평가금액 자리에 적는 말 — 금액도 비중도 적지 않는다. */
export const CLASS_ASSET_UNKNOWN = '평가 미확인';
/** 못 읽은 현금 자리에 적는 말 — 「현금 」 뒤에 붙는다. */
export const CLASS_CASH_UNKNOWN = '미확인';

function num(v: number | null | undefined): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/**
 * 자산군 줄의 평가금액 + 비중 칸.
 *
 * `asset_known === false` 인 회에만 「평가 미확인」 이고, 그 밖에는 종전과
 * **한 글자도 같다**(구버전 서버 `undefined` 포함).
 */
export function classAssetText(
  v: ClassAmountMetric | null | undefined,
  fmtKRW: (n: number) => string,
): string {
  if (v?.asset_known === false) return CLASS_ASSET_UNKNOWN;
  return `${fmtKRW(num(v?.asset_krw))} (${num(v?.pct).toFixed(1)}%)`;
}

/**
 * 자산군 줄의 현금 칸(「현금 」 뒤에 붙는 토막).
 *
 * `cash_known === false` 인 회에만 「미확인」 이다 — 현금은 시세가 필요 없으므로
 * 모의계좌 상태가 있으면 **언제나** 확정이고, 못 읽는 회는 실계좌뿐인 자산군과
 * 아직 안 연 모의계좌다.
 */
export function classCashText(
  v: ClassAmountMetric | null | undefined,
  fmtKRW: (n: number) => string,
): string {
  if (v?.cash_known === false) return CLASS_CASH_UNKNOWN;
  return fmtKRW(num(v?.cash_krw));
}

/**
 * 막대를 채울 비율(%). 못 읽은 자산군은 **0** 이다 — 종전에도 0 이었으니 막대는
 * 바뀌지 않는다. 다만 금액 칸이 「평가 미확인」 이라 그 빈 막대가 **왜** 비었는지
 * 바로 옆에서 읽힌다.
 */
export function classBarPct(v: ClassAmountMetric | null | undefined): number {
  if (v?.asset_known === false) return 0;
  return Math.max(0, Math.min(num(v?.pct), 100));
}
