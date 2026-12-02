import { describe, expect, it } from 'vitest'
import { applyLiveTick, candleSeconds } from './liveCandle'

const last = { time: 1_000_000 - (1_000_000 % 60), open: 100, high: 105, low: 95, close: 100 }

describe('applyLiveTick — 틱을 마지막 캔들에', () => {
  it('같은 봉 안이면 고·저·종가만 고친다', () => {
    const r = applyLiveTick(last, 110, last.time + 30, 60)!
    expect(r.isNew).toBe(false)
    expect(r.candle).toEqual({ ...last, high: 110, close: 110 })
    expect(applyLiveTick(last, 90, last.time + 30, 60)!.candle.low).toBe(90)
  })
  it('봉 길이가 지나면 그 격자 위에 새 봉을 연다', () => {
    const r = applyLiveTick(last, 101, last.time + 60, 60)!
    expect(r.isNew).toBe(true)
    expect(r.candle).toEqual({ time: last.time + 60, open: 101, high: 101, low: 101, close: 101 })
    // 몇 봉을 건너뛰어도 격자에 맞춘다
    expect(applyLiveTick(last, 101, last.time + 185, 60)!.candle.time).toBe(last.time + 180)
  })
  it('가격·주기를 모르면 아무것도 그리지 않는다', () => {
    expect(applyLiveTick(last, 0, last.time + 1, 60)).toBeNull()
    expect(applyLiveTick(last, 100, last.time + 1, null)).toBeNull()
    expect(applyLiveTick(null, 100, last.time + 1, 60)).toBeNull()
  })
  it('주기 표', () => {
    expect(candleSeconds('1')).toBe(60)
    expect(candleSeconds('60')).toBe(3600)
    expect(candleSeconds('D')).toBe(86_400)
    expect(candleSeconds('T')).toBeNull()
  })
})
