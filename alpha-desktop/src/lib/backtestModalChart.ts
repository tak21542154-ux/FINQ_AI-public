/**
 * backtestModalChart.ts — 매매화면 백테스트 모달의 '결과 차트' 탭이 읽는 값.
 *
 * 엔진(`app/engine/backtester.py:318`)의 `daily_returns.append` 는 한 곳뿐이고
 * `{date, value}` 만 넣는다(`value` = 그날의 포트폴리오 평가액). 라우트
 * (`app/api/routes/backtest.py:67`)는 `result.daily_returns[-90:]` 로 잘라 내보낸다.
 *
 * 그런데 모달의 `MiniLineChart` 는 `d.cumulative` 라는 **없는 필드**를 읽고 있었다 —
 * `res.json()` 캐스팅이라 tsc 가 못 잡았고, 런타임에는 전 좌표가 `NaN` 이 돼서
 * 곡선이 한 획도 안 그려지고 Y축에 `NaN만` 이 세 줄 찍혔다.
 * 없는 필드를 만들지 말고 **엔진이 실제로 주는 `value`** 로 그린다.
 *
 * 제목이 '누적 수익 곡선' 이므로 그리는 값도 누적 수익이어야 한다(§178).
 * 엔진이 최종 손익을 `final_value - initial_amount` 로 내므로 같은 기준을 쓴다 —
 * 날짜별 누적 손익 = `value - 실행 시점 투자금`.
 */

/** 라우트가 `daily_returns[-90:]` 로 잘라 보낸다. 화면은 그 사실을 밝혀야 한다. */
export const BACKTEST_DAILY_ROW_LIMIT = 90

/** 엔진이 실제로 주는 한 줄. */
export interface BacktestDailyRow {
  date?: string
  value?: number
}

/** 차트가 그리는 한 점 — 그날까지의 누적 손익(원). */
export interface EquityPoint {
  date: string
  profit: number
}

/**
 * 일별 평가액을 누적 손익 곡선으로 바꾼다.
 *
 * 투자금을 모르면 누적 손익을 계산할 수 없다 — 지어내지 않고 빈 배열을 낸다.
 * 평가액이 숫자로 안 오는 줄은 버린다(그 줄만 버리고 나머지는 그린다).
 */
export function toEquityCurve(
  rows: BacktestDailyRow[] | null | undefined,
  initialAmount: number,
): EquityPoint[] {
  if (!Array.isArray(rows)) return []
  if (typeof initialAmount !== 'number' || !Number.isFinite(initialAmount)) return []

  const points: EquityPoint[] = []
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const v = row.value
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    points.push({ date: typeof row.date === 'string' ? row.date : '', profit: v - initialAmount })
  }
  return points
}

/**
 * 곡선 위에 적을 범위 한 줄. 안 잘렸으면 `null`(예전 화면 그대로).
 *
 * 거래일과 달력일은 다르다 — `days=120` 이어도 거래일은 80줄쯤이라 안 잘릴 수 있다.
 * 그러니 **줄 수가 상한에 닿았을 때만** 잘렸을 수 있다고 적고, 정확히 90일 때는
 * 딱 맞은 것일 수도 있으므로 단정하지 않는다.
 */
export function backtestChartRangeText(shown: number, requestedDays?: number): string | null {
  const s = Number.isFinite(shown) ? Math.floor(shown) : 0
  if (s < BACKTEST_DAILY_ROW_LIMIT) return null

  const d =
    typeof requestedDays === 'number' && Number.isFinite(requestedDays) && requestedDays > 0
      ? Math.floor(requestedDays)
      : 0
  const tail = d > 0 ? `요청한 ${d}일 전체가 아닐 수 있습니다` : '전체 기간이 아닐 수 있습니다'
  return `이 곡선은 마지막 ${BACKTEST_DAILY_ROW_LIMIT} 거래일입니다 — ${tail}. 위 요약 수치는 전 구간으로 계산된 값입니다.`
}

/**
 * Y축 눈금 글자.
 *
 * 폭이 1만원도 안 되는 구간에서 만원 단위로 반올림하면 눈금 셋이 모두 `0만` 이 돼
 * 축을 읽을 수 없다 — 그럴 때는 원 단위로 적는다.
 */
export function equityAxisLabel(value: number, span: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return ''
  const sign = value > 0 ? '+' : ''
  const wide = typeof span === 'number' && Number.isFinite(span) && Math.abs(span) >= 10000
  if (wide) return `${sign}${(value / 10000).toFixed(0)}만`
  return `${sign}${Math.round(value).toLocaleString('ko-KR')}`
}
