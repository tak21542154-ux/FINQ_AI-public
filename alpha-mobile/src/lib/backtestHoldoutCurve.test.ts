/**
 * 「앞 구간 / 뒤 구간」 의 ★낙폭·샤프★ — 백엔드가 자산곡선에서 잰 값을 얹는 자리.
 *
 * ★왜 프론트가 안 재는가★ 승률·평균·누적은 거래 목록만으로 갈라지지만 MDD·샤프는
 * **봉 단위 자산곡선**에서 나오고 그 곡선은 응답에 실리지 않는다. 곡선을 실으면
 * 셈이 파이썬·TS 두 벌이 되므로 백엔드가 재서 내려준다(`engine.holdout_curve_stats`).
 *
 * 이 시험이 못박는 것 ::
 *   ⑴ 받은 값을 **그대로** 싣는다(프론트가 다시 셈하지 않는다)
 *   ⑵ ★자른 자리가 다르면 입을 다문다★ — 승률은 A 에서, 낙폭은 B 에서 자른 값이
 *      한 상자에 나란히 서는 것이 가장 나쁜 거짓이다
 *   ⑶ 모르면 침묵한다(§178) — 구버전 백엔드(칸 없음)·반쪽 응답은 **종전과 0글자 같다**
 */
import { describe, it, expect } from 'vitest'
import { backtestHoldout, holdoutOverPeriod, withCurveStats } from './backtestHoldout'

const TRADES = [
  { entry_date: '2026-01-02', pnl_pct: 5 },
  { entry_date: '2026-01-03', pnl_pct: -2 },
  { entry_date: '2026-01-04', pnl_pct: 3 },
  { entry_date: '2026-01-09', pnl_pct: -7 },
]
const okState = () => holdoutOverPeriod('2026-01-01', '2026-01-10', TRADES)

const CURVE = {
  split_date: '2026-01-07',
  front: { mdd_pct: 2.5, sharpe: 1.23 },
  back: { mdd_pct: 18.75, sharpe: -0.44 },
}

describe('withCurveStats — 백엔드가 곡선에서 잰 낙폭·샤프', () => {
  it('★종전에는 두 칸이 늘 비어 있었다★ 가르기만으로는 null 이다', () => {
    const s = okState()
    expect(s.kind).toBe('ok')
    expect(s.front!.mddPct).toBeNull()
    expect(s.front!.sharpe).toBeNull()
    expect(s.back!.mddPct).toBeNull()
    expect(s.back!.sharpe).toBeNull()
  })

  it('자른 자리가 같으면 받은 값을 **그대로** 싣는다 — 다시 셈하지 않는다', () => {
    const s = okState()
    expect(s.splitDate).toBe('2026-01-07')
    const out = withCurveStats(s, CURVE)
    expect(out.front!.mddPct).toBe(2.5)
    expect(out.front!.sharpe).toBe(1.23)
    expect(out.back!.mddPct).toBe(18.75)
    expect(out.back!.sharpe).toBe(-0.44)
    // 승률·평균·누적은 **한 글자도 안 바뀐다**
    expect(out.front!.winRatePct).toBe(s.front!.winRatePct)
    expect(out.back!.cumReturnPct).toBe(s.back!.cumReturnPct)
    expect(out.note).toBe(s.note)
  })

  it('★자른 자리가 다르면 두 칸을 비운다★ 서로 다른 구간의 수를 나란히 세우지 않는다', () => {
    const out = withCurveStats(okState(), { ...CURVE, split_date: '2026-01-05' })
    expect(out.front!.mddPct).toBeNull()
    expect(out.back!.sharpe).toBeNull()
  })

  it('구버전 백엔드(칸 없음)·반쪽 응답에는 종전과 0글자 같다(§178)', () => {
    const s = okState()
    for (const curve of [undefined, null, {}, { split_date: '2026-01-07' }, { split_date: '2026-01-07', front: CURVE.front }]) {
      expect(withCurveStats(s, curve as never)).toEqual(s)
    }
  })

  it('수가 아닌 값(null·문자열)은 null 로 둔다 — 0 으로 바꿔 적지 않는다', () => {
    const out = withCurveStats(okState(), {
      split_date: '2026-01-07',
      front: { mdd_pct: null, sharpe: 'x' as never },
      back: { mdd_pct: 1.5, sharpe: null },
    })
    expect(out.front!.mddPct).toBeNull()
    expect(out.front!.sharpe).toBeNull()
    expect(out.back!.mddPct).toBe(1.5)
    expect(out.back!.sharpe).toBeNull()
  })

  it('못 가른 회차에는 곡선이 와도 가른 척하지 않는다', () => {
    const bad = holdoutOverPeriod(null, null, TRADES)
    expect(bad.kind).toBe('unmeasurable')
    expect(withCurveStats(bad, CURVE)).toEqual(bad)
  })

  it('`split_date` 의 날짜 10자리만 본다 — 시각이 붙어 와도 맞춘다', () => {
    const out = withCurveStats(okState(), { ...CURVE, split_date: '2026-01-07T07:12:00Z' })
    expect(out.back!.mddPct).toBe(18.75)
  })
})

describe('backtestHoldout — 응답에서 곡선 칸을 집어 온다', () => {
  const result = {
    status: 'ok',
    period: { start: '2026-01-01', end: '2026-01-10', bars: 10, interval: '1d' },
    trades: TRADES,
    holdout_curve: CURVE,
  }

  it('응답에 곡선 칸이 있으면 두 칸이 채워진다', () => {
    const out = backtestHoldout(result as never)
    expect(out.front!.mddPct).toBe(2.5)
    expect(out.back!.mddPct).toBe(18.75)
  })

  it('곡선 칸이 없는 응답은 종전과 같다 — 두 칸이 null 이다', () => {
    const { holdout_curve: _drop, ...noCurve } = result
    const out = backtestHoldout(noCurve as never)
    expect(out.kind).toBe('ok')
    expect(out.front!.mddPct).toBeNull()
    expect(out.back!.mddPct).toBeNull()
  })
})
