/**
 * 매매화면 백테스트(`/api/backtest/run` · 주식 분할매수)의 결과를
 * **앞 구간 / 뒤 구간**으로 갈라 다시 재는 얇은 어댑터.
 *
 * ★왜 미리보기 모달의 함수를 그대로 못 쓰나(집기 전에 실측한 것)★
 * 그쪽(`/api/backtest/simulate` · `BacktestSimResult`)과 이쪽은 **응답 모양이 다르다.**
 *  · 이쪽 거래 한 줄은 `{date, type, price, qty, profit, pnl_pct}` 로 **청산 시점만** 적혔다
 *    (`app/engine/backtester.py` 가 매도할 때만 `trades.append` 한다). 진입 시점이 없었다 —
 *    그래서 이 회차가 엔진에 `entry_date`(1차수 매수일)를 실었다.
 *  · 기간도 없었다. 라우트가 `daily_returns` 를 **마지막 90 거래일만** 잘라 보내서
 *    그것으로 기간을 읽으면 뒤쪽만 잡힌다 — 그래서 자르기 전 값을 `period` 로 함께 싣는다.
 *  · 거래 목록은 **앞 50건까지만** 온다(`result.trades[:50]`). 잘린 목록을 가르면
 *    두 구간의 합이 화면의 '총 거래수' 와 어긋난다 — 그때는 통째로 물러났다(§178).
 *    그래서 거래가 50건을 넘은 고객은 앞/뒤 비교를 **아예 못 봤다.** 이제 라우트가
 *    가르는 데 필요한 두 값만(`trade_marks`) 자르지 않고 함께 실어 보낸다 —
 *    목록은 그대로 50건이고(표가 안 늘어난다) 구간은 전부를 세어 가른다.
 *
 * 잣대(앞 70% · 표본 하한 5건 · 승률 10%p)와 문구는 `backtestHoldout` **한 벌 그대로**다.
 * 두 벌로 두면 같은 제품의 두 화면이 조용히 갈린다.
 *
 * ★낙폭·샤프도 미리보기 모달과 같은 길을 탄다(2026-10-08)★ 그 두 칸은 거래 목록으로
 * 못 재는 값이라 백엔드가 **자르기 전 자산곡선**에서 재서 `holdout_curve` 로 싣고,
 * 여기서 `withCurveStats` 한 줄이 얹는다 — ★자른 자리(`split_date`)가 프론트와
 * 같을 때만★ 얹히고, 구버전 백엔드(칸 없음)·못 가른 회차에는 **0픽셀**이다.
 * 프론트가 MDD·샤프를 **다시 셈하지 않는다**(셈이 두 벌이 되면 조용히 갈린다).
 */
import {
  holdoutOverPeriod,
  withCurveStats,
  type HoldoutCurveLike,
  type HoldoutState,
  type HoldoutTradeLike,
} from './backtestHoldout'
import type { BacktestRunTrade } from './backtestRun'

/** 이 판정에 필요한 것만. 모달의 결과 타입도 이 모양을 만족한다. */
export interface BacktestRunHoldoutInput {
  trades?: BacktestRunTrade[]
  total_trades?: number
  /** 자르기 전의 전 구간. 구버전 백엔드는 이 필드가 아예 없다. */
  period?: { start?: string | null; end?: string | null }
  /**
   * 자르지 않은 **표식 목록** — 거래마다 진입 시점과 손익률 둘뿐이다.
   * 구버전 백엔드는 이 필드가 없다(그때는 종전대로 `trades` 로 가르고,
   * 잘려 왔으면 물러난다).
   */
  trade_marks?: HoldoutTradeLike[]
  /**
   * 백엔드가 **자르기 전 자산곡선**에서 잰 앞/뒤 구간의 최대낙폭·샤프.
   *
   * ★왜 프론트가 못 재나★ 승률·평균·누적은 거래 목록만으로 갈라지는데 MDD·샤프는
   * **봉 단위 곡선**에서만 나온다(peak 대비 낙폭 · 봉간 수익률의 분산). 이 응답의
   * `daily_returns` 는 화면 곡선을 위해 마지막 90 거래일만 잘려 오므로 그것으로
   * 앞 구간을 재면 앞 구간이 통째로 사라진다 — 라우트가 자르기 전 곡선에서 재서
   * 숫자 넷만 싣는다(`_holdout_curve`). 구버전 백엔드는 이 필드가 아예 없다.
   */
  holdout_curve?: HoldoutCurveLike | null
}

const WITHDRAW = (note: string | null): HoldoutState =>
  ({ kind: 'unmeasurable', splitDate: null, front: null, back: null, note, returnNote: null, mddNote: null, sharpeNote: null })

export function backtestRunHoldout(
  result: BacktestRunHoldoutInput | null | undefined,
): HoldoutState {
  if (!result) return WITHDRAW(null)

  const trades = Array.isArray(result.trades) ? result.trades : []
  const total = result.total_trades
  const knownTotal =
    typeof total === 'number' && Number.isFinite(total) ? Math.floor(total) : null

  // ★잘린 목록보다 표식이 먼저다★ 표식은 자르지 않고 오므로, 목록이 50건에서
  // 끊겨 왔어도 표식이 전부 있으면 그것으로 가른다. **총 거래수와 수가 맞을 때만**
  // 쓴다 — 표식마저 모자라면 앞 구간이 실제보다 커 보인다.
  const marks = Array.isArray(result.trade_marks) ? result.trade_marks : null
  if (marks && (knownTotal === null || marks.length === knownTotal)) {
    if (marks.length === 0) return WITHDRAW(null)
    return withCurveStats(
      holdoutOverPeriod(result.period?.start, result.period?.end, marks),
      result.holdout_curve,
    )
  }

  // 거래가 아예 없으면 아무 말도 안 한다 — 그 화면은 이미 '총 거래수 0건' 을 말하고 있다.
  if (trades.length === 0) return WITHDRAW(null)

  // 목록이 잘려 왔으면 물러난다. 온 것만 세면 앞 구간이 실제보다 커 보인다.
  if (knownTotal !== null && knownTotal > trades.length) {
    return WITHDRAW(
      `체결 기록이 앞 ${trades.length}건까지만 실려 와(전체 ${knownTotal}건) 앞·뒤 구간을 가르지 못했습니다.`,
    )
  }

  return withCurveStats(
    holdoutOverPeriod(result.period?.start, result.period?.end, trades),
    result.holdout_curve,
  )
}
