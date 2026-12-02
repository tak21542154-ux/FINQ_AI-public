/**
 * todayPnlPctText — 폰 「통합 포트폴리오」 ★총평가 카드의 「오늘 ▲ …」 줄★ 뒤
 * 괄호가 ⟪낼 수 없었던 비율⟫ 을 「0.00%」 로 적지 않게 하는 한 벌.
 *
 * ★고치기 전에 있던 것(2026-10-08 · 소스로 셌다 · 추측 0건)★
 *   `app/portfolio.tsx` 는 서버가 준 수를 **그대로** 그렸다 —
 *   `({s.today_pnl_pct >= 0 ? '+' : ''}{s.today_pnl_pct.toFixed(2)}%)`.
 *   그 수를 만드는 식은 `portfolio_aggregator.build_user_portfolio` 의
 *   `realized_today_krw / total_asset * 100` 인데, **분모가 늘어나는 자리가
 *   `if amounts["valued"]` 한 곳뿐**이고 그 갈래의 `stock_value` 는 ★언제나
 *   `0.0`★ 이다(`amounts_from_paper_state` 는 보유 **0종목**인 회에만
 *   `valued=true` 로 두고 그때 `stock_value=0.0` 이다).
 *   ⟹ `total_asset` 은 ★어느 고객에게도 0 보다 커지지 않는다★ → 식은 늘
 *   `else 0.0` 로 떨어져 ★모든 고객의 오늘 손익률이 언제나 `0.00%`★ 였다.
 *
 * ★그래서 화면이 무엇을 말했나★ 오늘 예약매매로 50만원을 번 고객이 총평가
 *   카드에서 「오늘 ▲ 500,000 (+0.00%)」 을 읽었다 — 금액은 맞고 비율만
 *   거짓인데, 둘이 한 줄에 붙어 있어 ⟪벌었지만 수익률은 0⟫ 으로 읽힌다.
 *   그 0 은 「0% 였다」가 아니라 「비율을 낼 분모가 없다」다(§178).
 *   같은 집계를 읽는 텔레그램 `/잔고`·`/수익` 과 AI 코파일럿 컨텍스트도 같은
 *   0 을 적고 있었다(같은 조각이 셋 다 고쳤다 · 백엔드 `portfolio_pnl_text`).
 *
 * ★분모를 새로 정하지 않았다★ 「오늘 손익률의 분모는 보유 평가금액인가 총평가
 *   인가」는 ⟪제품이 정할 몫⟫ 이다 — 이 한 벌은 ⟪못 낸 비율을 0 이라고 적지
 *   않게⟫ 만 한다. 서버 식은 0줄 바뀌지 않았다.
 *
 * ★모르면 침묵한다★ `today_pnl_pct_known` 이 `undefined` 인 회(이 칸을 모르는
 *   **구버전 서버**)는 종전 글자를 ★한 글자도★ 바꾸지 않는다. `false` 인 회에만
 *   못 냈다고 적는다.
 *
 * ★새 어휘 0단어★ 「수익률」·「미확인」 은 이 앱이 이미 쓰는 말이다.
 */

/** 이 판정이 실제로 읽는 칸만 요구한다. */
export type TodayPnlMetric = {
  today_pnl_pct?: number | null;
  today_pnl_pct_known?: boolean;
};

/** 비율을 못 낸 회의 괄호 — 수를 적지 않는다. */
export const PNL_PCT_UNKNOWN_TEXT = '(수익률 미확인)';

/**
 * 오늘 손익 금액 뒤에 붙는 괄호 한 토막.
 *
 * ★`false` 인 회에만 글자가 바뀐다★ `undefined`·`true` 는 종전과 같다.
 */
export function todayPnlPctText(s: TodayPnlMetric | null | undefined): string {
  if (s?.today_pnl_pct_known === false) return PNL_PCT_UNKNOWN_TEXT;
  const pct = s?.today_pnl_pct;
  if (typeof pct !== 'number' || !Number.isFinite(pct)) {
    // 꼴을 모르는 값을 0 으로 읽지 않는다 — 그것이 이 결함의 꼴이었다.
    return PNL_PCT_UNKNOWN_TEXT;
  }
  return `(${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
}
