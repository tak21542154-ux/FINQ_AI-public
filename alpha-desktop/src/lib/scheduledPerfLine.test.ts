/**
 * PC 「📅 예약 매매」 누적 성과 토막 — 조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᵖᵉʳᶠ`.
 *
 * 이 시험이 지키는 것 ::
 *  ⑴ 서버가 준 수를 그대로 적는가(승률을 다시 깎지 않는가)
 *  ⑵ 안 온 칸을 ★0 으로 메우지 않는가★(§178)
 *  ⑶ 패널이 실제로 그 토막을 배선해 두었는가(소스를 읽어 잰다)
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { scheduledPerfLine, scheduledPerfMoney, scheduledPerfTone } from './scheduledPerfLine'
import { scheduledPerfView } from './scheduledPerfState'
import { scheduledPaperNote } from './scheduledPaperNote'

const FULL = {
  closed_trades: 8, wins: 5, losses: 3, win_rate: 62.5,
  total_realized_pnl: 1250000, avg_realized_pnl: 156250,
}

describe('scheduledPerfMoney — 0 에 부호를 안 붙인다', () => {
  it('양수는 +, 음수는 -, 0 은 맨몸이다', () => {
    expect(scheduledPerfMoney(1250000)).toBe('+1,250,000원')
    expect(scheduledPerfMoney(-42000)).toBe('-42,000원')
    expect(scheduledPerfMoney(0)).toBe('0원')
  })
  it('원 단위로 반올림한다(소수를 안 흘린다)', () => {
    expect(scheduledPerfMoney(1250.4)).toBe('+1,250원')
  })
})

describe('scheduledPerfLine — 서버 수를 그대로 두 줄로 접는다', () => {
  it('다 받은 회는 네 토막이 선다', () => {
    const v = scheduledPerfLine(FULL)
    expect(v.head).toEqual(['실현손익 +1,250,000원', '승률 62.5%'])
    expect(v.tail).toEqual(['5승 3패 / 8건', '평균 +156,250원'])
  })
  it('승률을 다시 깎지 않는다 — 서버가 소수 한 자리로 준다', () => {
    expect(scheduledPerfLine({ ...FULL, win_rate: 33.3 }).head[1]).toBe('승률 33.3%')
  })
  it('깎인 계정도 부호를 그대로 적는다', () => {
    const v = scheduledPerfLine({ ...FULL, total_realized_pnl: -300000, avg_realized_pnl: -37500 })
    expect(v.head[0]).toBe('실현손익 -300,000원')
    expect(v.tail[1]).toBe('평균 -37,500원')
  })
})

describe('★없는 수를 0 으로 메우지 않는다(§178)★', () => {
  it('구버전 서버가 승률을 안 보내면 그 토막만 빠진다', () => {
    const v = scheduledPerfLine({ ...FULL, win_rate: undefined })
    expect(v.head).toEqual(['실현손익 +1,250,000원'])
    expect(v.head.join(' ')).not.toContain('승률')
  })
  it('승·패·건 중 한 칸이라도 없으면 그 줄을 아예 안 적는다', () => {
    expect(scheduledPerfLine({ ...FULL, losses: null }).tail).toEqual(['평균 +156,250원'])
    expect(scheduledPerfLine({ ...FULL, closed_trades: null }).tail).toEqual(['평균 +156,250원'])
  })
  it('숫자가 아닌 값은 토막을 만들지 않는다', () => {
    const v = scheduledPerfLine({ total_realized_pnl: Number.NaN, win_rate: undefined })
    expect(v.head).toEqual([])
    expect(v.tail).toEqual([])
  })
  it('성과가 아예 없으면 토막이 0개다', () => {
    expect(scheduledPerfLine(null)).toEqual({ head: [], tail: [] })
    expect(scheduledPerfLine(undefined)).toEqual({ head: [], tail: [] })
  })
})

describe('scheduledPerfTone — 색은 아는 때만 고른다', () => {
  it('벌었으면 profit · 깎였으면 loss · 0 과 모름은 null', () => {
    expect(scheduledPerfTone(FULL)).toBe('profit')
    expect(scheduledPerfTone({ total_realized_pnl: -1 })).toBe('loss')
    expect(scheduledPerfTone({ total_realized_pnl: 0 })).toBeNull()
    expect(scheduledPerfTone(null)).toBeNull()
  })
})

describe('★폰 한 벌이 PC 에서도 같이 돈다★', () => {
  it('청산 0건이면 상자를 안 세운다(0픽셀)', () => {
    const v = scheduledPerfView({ attempted: true, fetched: true, perf: { closed_trades: 0 } })
    expect(v.showCard).toBe(false)
  })
  it('못 받았으면 사라지는 대신 사유를 말한다', () => {
    const v = scheduledPerfView({ attempted: true, fetched: false, errorText: '401 Unauthorized', perf: null })
    expect(v.showCard).toBe(true)
    expect(v.showStats).toBe(false)
    expect(v.tone).toBe('failed')
    expect(v.notice).toContain('401 Unauthorized')
  })
  it('직전 성과를 들고 있으면 버리지 않고 낡았다고만 적는다', () => {
    const v = scheduledPerfView({ attempted: true, fetched: false, perf: FULL })
    expect(v.tone).toBe('stale')
    expect(v.showStats).toBe(true)
  })
  it('연습분이 0건이거나 못 갈랐으면 한 글자도 안 낸다', () => {
    expect(scheduledPaperNote({ paper_closed_trades: 0 })).toBe('')
    expect(scheduledPaperNote({ paper_closed_trades: null })).toBe('')
    expect(scheduledPaperNote({ paper_closed_trades: 1, paper_realized_pnl: 1250000 }))
      .toBe('이 중 모의투자 청산 1건 · +1,250,000원 포함')
  })
})

describe('★패널이 실제로 배선해 두었는가 — 소스를 읽어 잰다★', () => {
  const PANEL = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'ScheduledStrategyPanel.tsx'),
    'utf-8',
  )
  it('성과를 조회한다 — 종전에는 PC 전체에 0건이었다', () => {
    expect(PANEL).toContain('scheduledPerformance()')
  })
  it('목록 폴링에 얹는다 — 새 주기를 만들지 않는다', () => {
    const load = PANEL.slice(PANEL.indexOf('const load = async ()'))
    expect(load.slice(0, load.indexOf('useEffect'))).toContain('scheduledPerformance()')
  })
  it('네 토막과 연습분·사유를 다 그린다', () => {
    expect(PANEL).toContain('perfNums.head.join')
    expect(PANEL).toContain('perfNums.tail.join')
    expect(PANEL).toContain('{perfPaper}')
    expect(PANEL).toContain('{perfBox.notice}')
  })
  it('갈래 판정을 화면에서 다시 적지 않는다 — 폰 한 벌을 부른다', () => {
    expect(PANEL).toContain('scheduledPerfView({')
    expect(PANEL).not.toContain('closed_trades > 0')
  })
  it('실패한 회는 노란색이다', () => {
    expect(PANEL).toContain("perfBox.tone === 'failed' ? 'text-warn'")
  })
})
