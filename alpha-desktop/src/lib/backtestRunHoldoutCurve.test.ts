import { describe, it, expect } from 'vitest'
import { backtestRunHoldout } from './backtestRunHoldout'

/**
 * ★매매화면 백테스트·트레이닝 시스템의 「앞 구간 / 뒤 구간」 낙폭·샤프 두 칸★
 *
 * 그 둘은 거래 목록으로 못 재는 값이다(peak 대비 낙폭 · 봉간 수익률의 분산) —
 * `/api/backtest/run` 이 **자르기 전 자산곡선**에서 재서 `holdout_curve` 로 싣고
 * 이 어댑터가 `withCurveStats` 로 얹는다. 프론트는 **다시 셈하지 않는다.**
 *
 * 2026-01-01 ~ 2026-12-31 을 앞 70% 로 자르면 경계는 2026-09-12 다(이 파일의 형제
 * 시험이 쓰는 그 값이다 — 백엔드 `split_date` 가 이 값과 같아야 얹힌다).
 */
const PERIOD = { start: '2026-01-01', end: '2026-12-31' }
const SPLIT = '2026-09-12'

const t = (entry_date: string, pnl_pct: number) => ({ entry_date, pnl_pct })

const CURVE = {
  split_date: SPLIT,
  front: { mdd_pct: 7.5, sharpe: 1.23 },
  back: { mdd_pct: 18.75, sharpe: -0.44 },
}

/** 두 구간 다 거래가 있어 `kind:'ok'` 로 서는 입력. */
const okInput = (extra: Record<string, unknown> = {}) => ({
  period: PERIOD,
  total_trades: 4,
  trades: [t('2026-02-01', 5), t('2026-03-01', -3), t('2026-10-01', 2), t('2026-11-01', -4)],
  ...extra,
})

describe('backtestRunHoldout — 백엔드가 곡선에서 잰 낙폭·샤프', () => {
  it('자른 자리가 같으면 네 칸을 그대로 얹는다', () => {
    const r = backtestRunHoldout(okInput({ holdout_curve: CURVE }))
    expect(r.splitDate).toBe(SPLIT)
    expect(r.front?.mddPct).toBe(7.5)
    expect(r.front?.sharpe).toBe(1.23)
    expect(r.back?.mddPct).toBe(18.75)
    expect(r.back?.sharpe).toBe(-0.44)
  })

  it('승률·평균·누적은 한 자리도 안 움직인다', () => {
    const plain = backtestRunHoldout(okInput())
    const withCurve = backtestRunHoldout(okInput({ holdout_curve: CURVE }))
    expect(withCurve.front?.winRatePct).toBe(plain.front?.winRatePct)
    expect(withCurve.back?.winRatePct).toBe(plain.back?.winRatePct)
    expect(withCurve.front?.cumReturnPct).toBe(plain.front?.cumReturnPct)
    expect(withCurve.back?.cumReturnPct).toBe(plain.back?.cumReturnPct)
    expect(withCurve.note).toBe(plain.note)
  })

  it('표식(`trade_marks`)으로 가른 회에도 얹힌다 — 거래 50건을 넘긴 고객의 자리다', () => {
    const marks = [t('2026-02-01', 5), t('2026-10-01', -2)]
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 2,
      trades: [],
      trade_marks: marks,
      holdout_curve: CURVE,
    })
    expect(r.kind).toBe('ok')
    expect(r.front?.mddPct).toBe(7.5)
    expect(r.back?.sharpe).toBe(-0.44)
  })

  it('★자른 자리가 다르면 두 칸을 비운다★ — 서로 다른 자리에서 잘린 수가 한 상자에 서는 것이 가장 나쁘다', () => {
    const r = backtestRunHoldout(
      okInput({ holdout_curve: { ...CURVE, split_date: '2026-05-05' } }),
    )
    expect(r.kind).toBe('ok')
    expect(r.front?.mddPct).toBeNull()
    expect(r.front?.sharpe).toBeNull()
    expect(r.back?.mddPct).toBeNull()
    expect(r.back?.sharpe).toBeNull()
  })

  it('구버전 백엔드(칸 없음)는 종전과 한 글자도 같다 — 0픽셀', () => {
    const plain = backtestRunHoldout(okInput())
    expect(backtestRunHoldout(okInput({ holdout_curve: undefined }))).toEqual(plain)
    expect(backtestRunHoldout(okInput({ holdout_curve: null }))).toEqual(plain)
  })

  it('반쪽만 온 회는 통째로 물러난다 — 「낙폭 0%」 로 바꿔 적지 않는다(§178)', () => {
    const plain = backtestRunHoldout(okInput())
    for (const curve of [
      { split_date: SPLIT, front: CURVE.front },
      { split_date: SPLIT, back: CURVE.back },
      { front: CURVE.front, back: CURVE.back },
      { split_date: '', front: CURVE.front, back: CURVE.back },
    ]) {
      expect(backtestRunHoldout(okInput({ holdout_curve: curve as never }))).toEqual(plain)
    }
  })

  it('숫자가 아닌 칸은 비운 채로 둔다 — 0 으로 채우지 않는다', () => {
    const r = backtestRunHoldout(
      okInput({
        holdout_curve: {
          split_date: SPLIT,
          front: { mdd_pct: null, sharpe: 1.1 },
          back: { mdd_pct: 4.4, sharpe: null },
        },
      }),
    )
    expect(r.front?.mddPct).toBeNull()
    expect(r.front?.sharpe).toBe(1.1)
    expect(r.back?.mddPct).toBe(4.4)
    expect(r.back?.sharpe).toBeNull()
  })

  it('못 가른 회차에는 얹을 자리가 아예 없다', () => {
    // 거래가 0건이면 이 상자는 서지 않는다 — 곡선이 와도 침묵이다.
    const r = backtestRunHoldout({ period: PERIOD, total_trades: 0, trades: [], holdout_curve: CURVE })
    expect(r.kind).toBe('unmeasurable')
    expect(r.front).toBeNull()
  })

  it('목록이 잘려 온 회의 사유는 종전 글자 그대로다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 80,
      trades: [t('2026-02-01', 5)],
      holdout_curve: CURVE,
    })
    expect(r.kind).toBe('unmeasurable')
    expect(r.note).toContain('앞 1건까지만 실려 와')
  })
})
