/**
 * 앞/뒤 구간의 **누적 수익률** — 승률·평균이 못 보여 주는 자리.
 *
 * ★이 값이 지어낸 값이 아님을 못박는다★ 엔진의 자산곡선은 청산마다
 * `realized *= 1 + pnl_pct/100` 로 쌓고(`app/services/backtest/engine.py:_simulate`),
 * 총수익률은 `(equity[-1] - 1) * 100` 이다. 그래서 두 구간의 배수를 곱하면
 * 전 구간의 총수익률과 **정확히** 같아야 한다. 아래가 그것을 잰다.
 */
import { describe, it, expect } from 'vitest'
import { holdoutOverPeriod } from './backtestHoldout'

const P_START = '2026-01-01'
const P_END = '2026-01-11' // 앞 70% 경계 = 2026-01-08

const t = (entry_date: string, pnl_pct: number) => ({ entry_date, pnl_pct })

describe('구간 누적 수익률', () => {
  it('누적은 더하기가 아니라 곱이다', () => {
    const s = holdoutOverPeriod(P_START, P_END, [
      t('2026-01-02', 10),
      t('2026-01-03', 10),
    ])
    expect(s.kind).toBe('ok')
    // 1.1 * 1.1 = 1.21 → +21%. 더하기였다면 +20% 다.
    expect(s.front?.cumReturnPct).toBe(21)
    expect(s.front?.avgReturnPct).toBe(10)
  })

  it('두 구간의 배수를 곱하면 전 구간 총수익률과 같다', () => {
    const trades = [
      t('2026-01-02', 5),
      t('2026-01-03', -3),
      t('2026-01-05', 8),
      t('2026-01-10', -12),
      t('2026-01-11', 4),
    ]
    const s = holdoutOverPeriod(P_START, P_END, trades)
    expect(s.kind).toBe('ok')
    const whole = trades.reduce((a, x) => a * (1 + x.pnl_pct / 100), 1)
    const rejoined =
      (1 + (s.front!.cumReturnPct as number) / 100) * (1 + (s.back!.cumReturnPct as number) / 100)
    // 화면에 내는 값은 소수 둘째 자리 반올림이라 되곱하면 그만큼만 어긋난다.
    // 반올림 전까지는 정확히 같다 — 어긋남이 그 반올림 폭을 넘지 않는 것을 잰다.
    expect(rejoined).toBeCloseTo(whole, 4)
  })

  it('거래 0건인 구간은 0% 가 아니라 null 이다(§178)', () => {
    const s = holdoutOverPeriod(P_START, P_END, [t('2026-01-02', 5)])
    expect(s.front?.cumReturnPct).toBe(5)
    expect(s.back?.tradeCount).toBe(0)
    expect(s.back?.cumReturnPct).toBeNull()
    expect(s.returnNote).toBeNull() // 견줄 것이 없으면 아무 말도 안 한다
  })

  it('승률이 높아도 누적이 마이너스일 수 있다 — 그것을 문장으로 말한다', () => {
    // 앞: 작게 네 번 벌고 → 누적 +
    // 뒤: 세 번 벌고 한 번 크게 잃어 승률 75% 인데 누적은 마이너스
    const s = holdoutOverPeriod(P_START, P_END, [
      t('2026-01-02', 2),
      t('2026-01-03', 2),
      t('2026-01-04', 2),
      t('2026-01-05', 2),
      t('2026-01-09', 2),
      t('2026-01-09', 2),
      t('2026-01-10', 2),
      t('2026-01-10', -30),
    ])
    expect(s.back?.winRatePct).toBe(75)
    expect(s.back!.cumReturnPct as number).toBeLessThan(0)
    expect(s.returnNote).toContain('뒤 구간에서는 손실이었습니다')
  })

  it('부호가 같으면 아무 말도 안 한다 — 숫자 두 칸이 이미 화면에 있다', () => {
    const s = holdoutOverPeriod(P_START, P_END, [
      t('2026-01-02', 5),
      t('2026-01-10', 3),
    ])
    expect(s.front!.cumReturnPct as number).toBeGreaterThan(0)
    expect(s.back!.cumReturnPct as number).toBeGreaterThan(0)
    expect(s.returnNote).toBeNull()
  })

  it('좋아진 쪽도 같은 잣대로 말한다 — 한쪽으로 밀지 않는다', () => {
    const s = holdoutOverPeriod(P_START, P_END, [
      t('2026-01-02', -20),
      t('2026-01-10', 9),
    ])
    expect(s.returnNote).toContain('뒤 구간에서만 이익이었습니다')
  })

  it('못 가른 회차는 누적도 말하지 않는다', () => {
    const s = holdoutOverPeriod(null, null, [t('2026-01-02', 5)])
    expect(s.kind).toBe('unmeasurable')
    expect(s.returnNote).toBeNull()
    expect(s.front).toBeNull()
  })

  it('승률 문구는 한 글자도 안 바뀐다', () => {
    const s = holdoutOverPeriod(P_START, P_END, [
      t('2026-01-02', 5),
      t('2026-01-10', -3),
    ])
    expect(s.note).toContain('한쪽 거래가 5건 미만이라 이 차이는 표본이 작습니다.')
  })
})
