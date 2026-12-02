import { describe, it, expect } from 'vitest'
import {
  BACKTEST_DAILY_ROW_LIMIT,
  toEquityCurve,
  backtestChartRangeText,
  equityAxisLabel,
} from './backtestModalChart'

describe('toEquityCurve — 엔진이 실제로 주는 필드로 그린다', () => {
  it('엔진이 주는 {date, value} 를 누적 손익으로 바꾼다', () => {
    const rows = [
      { date: '2026-01-02', value: 10_000_000 },
      { date: '2026-01-03', value: 10_250_000 },
      { date: '2026-01-06', value: 9_800_000 },
    ]
    expect(toEquityCurve(rows, 10_000_000)).toEqual([
      { date: '2026-01-02', profit: 0 },
      { date: '2026-01-03', profit: 250_000 },
      { date: '2026-01-06', profit: -200_000 },
    ])
  })

  it('★없던 `cumulative` 필드는 곡선을 NaN 으로 만들었다 — 이제 그 줄은 안 그린다★', () => {
    // 고치기 전 화면이 읽던 모양. value 가 없으므로 그릴 수 없다.
    const rows = [{ date: '2026-01-02' }, { date: '2026-01-03' }] as Array<{ date: string }>
    expect(toEquityCurve(rows, 10_000_000)).toEqual([])
  })

  it('평가액이 숫자로 안 온 줄만 버리고 나머지는 그린다', () => {
    const rows = [
      { date: 'a', value: 1_000_000 },
      { date: 'b', value: Number.NaN },
      { date: 'c', value: undefined },
      { date: 'd', value: 1_200_000 },
    ]
    expect(toEquityCurve(rows, 1_000_000)).toEqual([
      { date: 'a', profit: 0 },
      { date: 'd', profit: 200_000 },
    ])
  })

  it('투자금을 모르면 누적 손익을 지어내지 않는다', () => {
    const rows = [{ date: 'a', value: 1_000_000 }]
    expect(toEquityCurve(rows, Number.NaN)).toEqual([])
    expect(toEquityCurve(rows, undefined as unknown as number)).toEqual([])
  })

  it('배열이 아니거나 비었으면 빈 곡선', () => {
    expect(toEquityCurve(null, 100)).toEqual([])
    expect(toEquityCurve(undefined, 100)).toEqual([])
    expect(toEquityCurve([], 100)).toEqual([])
    expect(toEquityCurve(undefined as unknown as never, 100)).toEqual([])
  })

  it('날짜가 없어도 값이 있으면 그린다(날짜 칸만 빈다)', () => {
    expect(toEquityCurve([{ value: 500 }], 0)).toEqual([{ date: '', profit: 500 }])
  })
})

describe('backtestChartRangeText — 잘린 그림을 전체인 척하지 않는다', () => {
  it('상한에 안 닿았으면 한 줄도 안 붙는다', () => {
    expect(backtestChartRangeText(0, 365)).toBeNull()
    expect(backtestChartRangeText(80, 120)).toBeNull()
    expect(backtestChartRangeText(BACKTEST_DAILY_ROW_LIMIT - 1, 365)).toBeNull()
  })

  it('상한에 닿았으면 마지막 90 거래일이라고 적고 요청 기간을 함께 밝힌다', () => {
    const text = backtestChartRangeText(90, 365)
    expect(text).toContain('마지막 90 거래일')
    expect(text).toContain('365일')
  })

  it('★정확히 90 이면 딱 맞은 것일 수도 있으므로 단정하지 않는다★', () => {
    expect(backtestChartRangeText(90, 365)).toContain('아닐 수 있습니다')
  })

  it('요청 기간을 모르면 그 자리를 지어내지 않는다', () => {
    const text = backtestChartRangeText(90)
    expect(text).toContain('전체 기간이 아닐 수 있습니다')
    expect(text).not.toContain('0일')
  })

  it('요약 수치는 전 구간으로 계산됐다는 사실도 함께 적는다', () => {
    expect(backtestChartRangeText(90, 365)).toContain('전 구간')
  })

  it('줄 수가 숫자가 아니면 붙이지 않는다', () => {
    expect(backtestChartRangeText(Number.NaN, 365)).toBeNull()
  })
})

describe('equityAxisLabel — 눈금 셋이 모두 0만 이 되지 않게', () => {
  it('폭이 넓으면 만원 단위', () => {
    expect(equityAxisLabel(250_000, 450_000)).toBe('+25만')
    expect(equityAxisLabel(-200_000, 450_000)).toBe('-20만')
    expect(equityAxisLabel(0, 450_000)).toBe('0만')
  })

  it('폭이 1만원도 안 되면 원 단위로 적는다', () => {
    expect(equityAxisLabel(5_000, 8_000)).toBe('+5,000')
    expect(equityAxisLabel(-3_000, 8_000)).toBe('-3,000')
  })

  it('숫자가 아니면 빈 글자 — NaN 을 축에 찍지 않는다', () => {
    expect(equityAxisLabel(Number.NaN, 100)).toBe('')
    expect(equityAxisLabel(undefined as unknown as number, 100)).toBe('')
  })
})
