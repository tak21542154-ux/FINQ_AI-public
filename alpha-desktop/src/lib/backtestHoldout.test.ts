import { describe, it, expect } from 'vitest'
import {
  backtestHoldout, HOLDOUT_FRONT_RATIO, HOLDOUT_MIN_TRADES, HOLDOUT_GAP_PP,
} from './backtestHoldout'
import type { BacktestSimResult, BacktestSimTrade } from '../api/backend'

const trade = (entry: string, pnl: number): BacktestSimTrade => ({
  entry_date: entry, entry_price: 100, exit_date: entry, exit_price: 100 + pnl,
  pnl_pct: pnl, holding_days: 1, exit_reason: 'take_profit',
})

// 2026-01-01 ~ 2026-01-101일(100일) → 앞 70일 · 뒤 30일. 자르는 지점은 2026-03-12.
const res = (trades: BacktestSimTrade[], over: Partial<BacktestSimResult> = {}): BacktestSimResult => ({
  status: 'ok',
  period: { start: '2026-01-01T00:00:00Z', end: '2026-04-11T00:00:00Z', bars: 100, interval: '1d' },
  trade_count: trades.length, win_count: 0, loss_count: 0, win_rate: 0,
  total_return_pct: 0, avg_return_pct: 0, mdd_pct: 0, sharpe: null,
  trades, notice: '', ...over,
})

describe('backtestHoldout — 앞 구간/뒤 구간을 갈라 다시 잰다', () => {
  it('진입 시점으로 가르고 두 구간을 따로 센다', () => {
    const s = backtestHoldout(res([
      trade('2026-01-05', 5), trade('2026-01-20', 5), trade('2026-02-10', -3),
      trade('2026-04-01', -3), trade('2026-04-05', -3),
    ]))
    expect(s.kind).toBe('ok')
    expect(s.front?.tradeCount).toBe(3)
    expect(s.back?.tradeCount).toBe(2)
    // 두 구간의 합이 전체 거래수와 어긋나면 안 된다.
    expect((s.front?.tradeCount ?? 0) + (s.back?.tradeCount ?? 0)).toBe(5)
  })

  it('자른 날짜를 밝힌다 — 고객이 눈으로 확인할 수 있어야 한다', () => {
    const s = backtestHoldout(res([trade('2026-01-05', 1), trade('2026-04-01', 1)]))
    expect(s.splitDate).toBe('2026-03-12')
    expect(HOLDOUT_FRONT_RATIO).toBe(0.7)
  })

  it('거래가 0건인 구간에는 승률을 0% 라고 말하지 않는다(§178)', () => {
    const s = backtestHoldout(res([trade('2026-01-05', 5), trade('2026-01-06', 5)]))
    expect(s.back?.tradeCount).toBe(0)
    expect(s.back?.winRatePct).toBeNull()
    expect(s.back?.avgReturnPct).toBeNull()
    expect(s.note).toContain('뒤 구간에는 진입한 거래가 없어')
  })

  it('승률이 크게 떨어지면 그 사실을 문장으로 말한다', () => {
    const front = [1, 2, 3, 4, 5, 6, 7, 8].map((i, k) => trade(`2026-01-0${i}`, k < 6 ? 4 : -4)) // 6/8 = 75%
    const back = [1, 2, 3, 4, 5, 6, 7, 8].map((i, k) => trade(`2026-04-0${i}`, k < 2 ? 4 : -4))  // 2/8 = 25%
    const s = backtestHoldout(res([...front, ...back]))
    expect(s.front?.winRatePct).toBe(75)
    expect(s.back?.winRatePct).toBe(25)
    expect(s.note).toBe('뒤 구간에서는 승률이 75% → 25% 로 떨어집니다.')
  })

  it('올라가는 쪽도 같은 잣대로 말한다 — 나쁠 때만 말하지 않는다', () => {
    const front = [1, 2, 3, 4, 5, 6, 7, 8].map((i, k) => trade(`2026-01-0${i}`, k < 2 ? 4 : -4))
    const back = [1, 2, 3, 4, 5, 6, 7, 8].map((i, k) => trade(`2026-04-0${i}`, k < 6 ? 4 : -4))
    const s = backtestHoldout(res([...front, ...back]))
    expect(s.note).toBe('뒤 구간에서는 승률이 25% → 75% 로 올라갑니다.')
  })

  it('차이가 작으면 갈렸다고 하지 않고 차이를 그대로 적는다', () => {
    // 앞 4/8 = 50% · 뒤 5/9 = 55.6% → 5.6%p 차이(문턱 10%p 미만)
    const front = [1, 2, 3, 4, 5, 6, 7, 8].map((i, k) => trade(`2026-01-0${i}`, k < 4 ? 4 : -4))
    const back = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i, k) => trade(`2026-04-0${i}`, k < 5 ? 4 : -4))
    const s = backtestHoldout(res([...front, ...back]))
    expect(s.front?.winRatePct).toBe(50)
    expect(s.back?.winRatePct).toBe(55.6)
    expect(s.note).toBe('두 구간의 승률 차이는 5.6%p 입니다(앞 50% · 뒤 55.6%).')
    expect(HOLDOUT_GAP_PP).toBe(10)
  })

  it('한쪽 표본이 작으면 차이를 단정하지 않는다', () => {
    const front = [1, 2, 3, 4, 5, 6, 7, 8].map((i, k) => trade(`2026-01-0${i}`, k < 6 ? 4 : -4))
    const s = backtestHoldout(res([...front, trade('2026-04-01', -4), trade('2026-04-02', -4)]))
    expect(s.back?.tradeCount).toBe(2)
    expect(s.note).toContain('표본이 작습니다')
    expect(s.note).not.toContain('떨어집니다')
    expect(HOLDOUT_MIN_TRADES).toBe(5)
  })

  it('거래가 아예 없으면 아무 말도 하지 않는다 — 그 화면이 이미 말하고 있다', () => {
    const s = backtestHoldout(res([]))
    expect(s.kind).toBe('unmeasurable')
    expect(s.note).toBeNull()
  })

  it("status 가 ok 가 아니면 아무 말도 하지 않는다", () => {
    expect(backtestHoldout(res([trade('2026-01-05', 1)], { status: 'insufficient_data' })).note).toBeNull()
    expect(backtestHoldout(null).kind).toBe('unmeasurable')
  })

  it('기간을 못 읽으면 사유를 낸다 — 지어내지 않는다', () => {
    const s = backtestHoldout(res([trade('2026-01-05', 1)], {
      period: { start: null, end: null, bars: 100, interval: '1d' },
    }))
    expect(s.kind).toBe('unmeasurable')
    expect(s.note).toContain('백테스트 기간을 읽지 못해')
  })

  it('진입 시각을 못 읽은 거래가 하나라도 있으면 통째로 물러난다', () => {
    const s = backtestHoldout(res([trade('2026-01-05', 1), trade('', 1)]))
    expect(s.kind).toBe('unmeasurable')
    expect(s.note).toContain('진입 시각을 읽지 못한 거래')
    expect(s.front).toBeNull()
  })
})
