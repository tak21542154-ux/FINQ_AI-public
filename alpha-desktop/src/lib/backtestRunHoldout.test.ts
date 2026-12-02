import { describe, it, expect } from 'vitest'
import { backtestRunHoldout } from './backtestRunHoldout'

/** 2026-01-01 ~ 2026-12-31 을 앞 70% 로 자르면 경계는 2026-09-12 다(실측). */
const PERIOD = { start: '2026-01-01', end: '2026-12-31' }

const t = (entry_date: string, pnl_pct: number) => ({ entry_date, pnl_pct })

describe('backtestRunHoldout — 매매화면 백테스트를 앞/뒤로 가른다', () => {
  it('진입 시점으로 갈라 두 구간을 따로 잰다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 4,
      trades: [t('2026-02-01', 5), t('2026-03-01', -3), t('2026-10-01', 2), t('2026-11-01', -4)],
    })
    expect(r.kind).toBe('ok')
    expect(r.front?.tradeCount).toBe(2)
    expect(r.back?.tradeCount).toBe(2)
    expect(r.front?.winRatePct).toBe(50)
    expect(r.back?.winRatePct).toBe(50)
    expect(r.splitDate).toBe('2026-09-12')
  })

  it('청산일이 뒤 구간이어도 진입이 앞 구간이면 앞으로 센다', () => {
    // 그 규칙이 **판단을 내린 순간**이 물음이다 — 청산은 구간을 넘어갈 수 있다.
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 1,
      trades: [{ entry_date: '2026-02-01', date: '2026-12-20', pnl_pct: 7 }],
    })
    expect(r.front?.tradeCount).toBe(1)
    expect(r.back?.tradeCount).toBe(0)
  })

  it('승률이 크게 갈리면 그 사실을 문장으로 말한다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 10,
      trades: [
        ...Array.from({ length: 5 }, () => t('2026-02-01', 4)),
        ...Array.from({ length: 5 }, () => t('2026-10-01', -4)),
      ],
    })
    // 문구는 미리보기 모달과 **한 벌 그대로**다.
    expect(r.note).toBe('뒤 구간에서는 승률이 100% → 0% 로 떨어집니다.')
  })

  it('좋아진 쪽도 같은 잣대로 말한다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 10,
      trades: [
        ...Array.from({ length: 5 }, () => t('2026-02-01', -4)),
        ...Array.from({ length: 5 }, () => t('2026-10-01', 4)),
      ],
    })
    expect(r.note).toBe('뒤 구간에서는 승률이 0% → 100% 로 올라갑니다.')
  })

  it('한쪽 표본이 5건 미만이면 차이를 단정하지 않는다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 6,
      trades: [
        ...Array.from({ length: 5 }, () => t('2026-02-01', 4)),
        t('2026-10-01', -4),
      ],
    })
    expect(r.note).toContain('표본이 작습니다')
  })

  it('목록이 앞 50건까지만 잘려 오면 통째로 물러나고 사유를 낸다', () => {
    // 온 것만 세면 두 구간의 합이 화면의 '총 거래수' 와 어긋난다.
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 73,
      trades: Array.from({ length: 50 }, () => t('2026-02-01', 1)),
    })
    expect(r.kind).toBe('unmeasurable')
    expect(r.front).toBeNull()
    expect(r.note).toBe('체결 기록이 앞 50건까지만 실려 와(전체 73건) 앞·뒤 구간을 가르지 못했습니다.')
  })

  it('구버전 백엔드(period 없음)는 가른 척하지 않고 사유를 낸다', () => {
    const r = backtestRunHoldout({ total_trades: 2, trades: [t('2026-02-01', 1), t('2026-10-01', 2)] })
    expect(r.kind).toBe('unmeasurable')
    expect(r.note).toBe('백테스트 기간을 읽지 못해 앞·뒤 구간을 가르지 못했습니다.')
  })

  it('진입 시점이 없는 거래가 하나라도 있으면 통째로 물러난다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 2,
      trades: [t('2026-02-01', 1), { pnl_pct: 2 }],
    })
    expect(r.kind).toBe('unmeasurable')
    expect(r.note).toBe('진입 시각을 읽지 못한 거래가 있어 앞·뒤 구간을 가르지 못했습니다.')
  })

  it('손익률이 없는 거래는 0% 로 채워 패로 세지 않는다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 2,
      trades: [t('2026-02-01', 1), { entry_date: '2026-10-01' }],
    })
    expect(r.kind).toBe('unmeasurable')
    expect(r.note).toBe('손익률을 읽지 못한 거래가 있어 앞·뒤 구간을 가르지 못했습니다.')
  })

  it('거래가 0건이면 아무 말도 안 한다 — 그 화면이 이미 말하고 있다', () => {
    expect(backtestRunHoldout({ period: PERIOD, total_trades: 0, trades: [] }).note).toBeNull()
    expect(backtestRunHoldout(null).note).toBeNull()
  })

  it('한 구간에 거래가 없으면 승률을 0% 라 하지 않는다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 2,
      trades: [t('2026-02-01', 3), t('2026-03-01', 4)],
    })
    expect(r.back?.tradeCount).toBe(0)
    expect(r.back?.winRatePct).toBeNull()
    expect(r.back?.avgReturnPct).toBeNull()
    expect(r.note).toContain('뒤 구간에는 진입한 거래가 없어')
  })

  it('매매·비중을 권하지 않는다(컴플라이언스)', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 10,
      trades: [
        ...Array.from({ length: 5 }, () => t('2026-02-01', 4)),
        ...Array.from({ length: 5 }, () => t('2026-10-01', -4)),
      ],
    })
    for (const w of ['매수', '매도', '추천', '비중', '수익보장', '자동매매']) {
      expect(r.note ?? '').not.toContain(w)
    }
  })
})

describe('backtestRunHoldout — 거래가 50건을 넘어도 가른다(자르지 않은 표식)', () => {
  /** 라우트가 `trades[:50]` 로 잘라 보낸 것과 같은 모양. */
  const cut = (n: number, entry: string) => Array.from({ length: n }, () => t(entry, 1))

  it('목록이 잘려 와도 표식이 전부면 그것으로 가른다', () => {
    const marks = [
      ...Array.from({ length: 60 }, () => t('2026-02-01', 4)),
      ...Array.from({ length: 20 }, () => t('2026-10-01', -4)),
    ]
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 80,
      trades: cut(50, '2026-02-01'), // 표를 위해 잘려 온 목록
      trade_marks: marks,
    })
    expect(r.kind).toBe('ok')
    // 잘린 목록(50)이 아니라 전부(80)를 셌다.
    expect((r.front?.tradeCount ?? 0) + (r.back?.tradeCount ?? 0)).toBe(80)
    expect(r.front?.tradeCount).toBe(60)
    expect(r.back?.tradeCount).toBe(20)
    expect(r.note).toBe('뒤 구간에서는 승률이 100% → 0% 로 떨어집니다.')
  })

  it('표식마저 총 거래수에 모자라면 물러난다 — 앞 구간이 커 보이면 안 된다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 80,
      trades: cut(50, '2026-02-01'),
      trade_marks: Array.from({ length: 70 }, () => t('2026-02-01', 4)),
    })
    expect(r.kind).toBe('unmeasurable')
    expect(r.note).toBe(
      '체결 기록이 앞 50건까지만 실려 와(전체 80건) 앞·뒤 구간을 가르지 못했습니다.',
    )
  })

  it('구버전 백엔드(표식 없음)는 종전 그대로 물러난다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 80,
      trades: cut(50, '2026-02-01'),
    })
    expect(r.note).toBe(
      '체결 기록이 앞 50건까지만 실려 와(전체 80건) 앞·뒤 구간을 가르지 못했습니다.',
    )
  })

  it('표식이 비었으면 아무 말도 안 한다 — 거래 0건이다', () => {
    expect(
      backtestRunHoldout({ period: PERIOD, total_trades: 0, trades: [], trade_marks: [] }).note,
    ).toBeNull()
  })

  it('표식에 진입 시각이 없는 줄이 있으면 지어내지 않고 물러난다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 2,
      trades: cut(2, '2026-02-01'),
      trade_marks: [t('2026-02-01', 1), { entry_date: null, pnl_pct: 2 }],
    })
    expect(r.kind).toBe('unmeasurable')
    expect(r.note).toBe('진입 시각을 읽지 못한 거래가 있어 앞·뒤 구간을 가르지 못했습니다.')
  })

  it('표식의 손익률이 없으면 0% 로 채우지 않는다', () => {
    const r = backtestRunHoldout({
      period: PERIOD,
      total_trades: 2,
      trades: cut(2, '2026-02-01'),
      trade_marks: [t('2026-02-01', 1), { entry_date: '2026-10-01' }],
    })
    expect(r.note).toBe('손익률을 읽지 못한 거래가 있어 앞·뒤 구간을 가르지 못했습니다.')
  })
})
