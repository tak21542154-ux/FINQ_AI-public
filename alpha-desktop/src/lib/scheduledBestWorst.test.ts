/**
 * PC 「📅 예약 매매」 최고·최저 청산 두 줄 — 조각 `ᵈʳᵛ-ᵖᶜᵉˣᵗʳᵉᵐᵉ`.
 *
 * 이 시험이 지키는 것 ::
 *  ⑴ 청산 1건이면 ★같은 청산을 두 줄로 그리지 않는가★(§178)
 *  ⑵ 안 온 칸을 ★0 으로 메우지 않는가★ · 청산 0건이면 0픽셀인가
 *  ⑶ 환산이 일어났을 때만 원통화를 덧붙이는가(국내 거래는 두 번 안 적는다)
 *  ⑷ 청산 사유 표를 ⟪세 벌째⟫ 만들지 않았는가(PC 한 벌을 import 하는가)
 *  ⑸ 패널이 실제로 그 두 줄을 배선해 두었는가(소스를 읽어 잰다)
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { scheduledExtremeRows } from './scheduledBestWorst'

const BEST = {
  id: 11, symbol: '005930', symbol_name: '삼성전자',
  realized_pnl: 123456, realized_pnl_raw: 123456, currency: 'KRW',
  realized_pnl_pct: 2.35, exit_reason: 'take_profit',
}
const WORST = {
  id: 22, symbol: 'TSLA', symbol_name: '테슬라',
  realized_pnl: -89000, realized_pnl_raw: -62.5, currency: 'USD',
  realized_pnl_pct: -4.1, exit_reason: 'stop_loss',
}

describe('scheduledExtremeRows — 두 줄', () => {
  it('최고·최저가 다른 전략이면 두 줄이다', () => {
    const rows = scheduledExtremeRows({ best: BEST, worst: WORST, closedTrades: 8 })
    expect(rows.map((r) => r.key)).toEqual(['best', 'worst'])
    expect(rows[0].label).toBe('가장 잘된 청산')
    expect(rows[0].name).toBe('삼성전자')
    expect(rows[0].pnlText).toBe('+123,456원')
    expect(rows[0].pctText).toBe('+2.35%')
    expect(rows[0].positive).toBe(true)
    expect(rows[1].label).toBe('가장 못된 청산')
    expect(rows[1].pnlText).toBe('-89,000원')
    expect(rows[1].positive).toBe(false)
  })
  it('청산 사유를 고객 말로 적는다 — 영문 내부 이름을 안 흘린다', () => {
    const rows = scheduledExtremeRows({ best: BEST, worst: WORST, closedTrades: 8 })
    expect(rows[0].exitText).toBe('목표가 도달(TP)')
    expect(rows[1].exitText).toBe('손절가 도달(SL)')
  })
  it('모르는 사유는 지우지 않고 원문을 남긴다(§178)', () => {
    const rows = scheduledExtremeRows({
      best: { ...BEST, exit_reason: 'brand_new_reason' }, worst: WORST, closedTrades: 8,
    })
    expect(rows[0].exitText).toBe('brand_new_reason')
  })
})

describe('같은 청산을 두 줄로 그리지 않는다', () => {
  it('id 가 같으면 「유일한 청산」 한 줄이다', () => {
    const rows = scheduledExtremeRows({ best: BEST, worst: { ...BEST }, closedTrades: 1 })
    expect(rows).toHaveLength(1)
    expect(rows[0].key).toBe('only')
    expect(rows[0].label).toBe('유일한 청산')
  })
  it('closedTrades 가 1 이면 id 를 못 받아도 한 줄이다', () => {
    const rows = scheduledExtremeRows({
      best: { ...BEST, id: null }, worst: { ...WORST, id: null }, closedTrades: 1,
    })
    expect(rows).toHaveLength(1)
    expect(rows[0].key).toBe('only')
  })
  it('손익이 같은 ★서로 다른★ 전략은 합치지 않는다', () => {
    const rows = scheduledExtremeRows({
      best: BEST, worst: { ...WORST, realized_pnl: 123456 }, closedTrades: 4,
    })
    expect(rows).toHaveLength(2)
  })
  it('한쪽만 왔으면 그 한 줄만 그린다', () => {
    expect(scheduledExtremeRows({ best: BEST, worst: null, closedTrades: 3 })[0].key).toBe('only')
  })
})

describe('없는 수를 지어내지 않는다(§178)', () => {
  it('청산 0건(둘 다 null)이면 0픽셀이다', () => {
    expect(scheduledExtremeRows({ best: null, worst: null, closedTrades: 0 })).toEqual([])
    expect(scheduledExtremeRows({})).toEqual([])
  })
  // ★구버전 서버는 칸을 아예 안 싣는다(`undefined`)★ — 그때 0 으로 메우면 「본전」
  // 이라고 거짓을 말한다. 반면 `null` 은 `Number(null) === 0` 이라 0 으로 읽힌다 —
  // 그 꼴은 서버가 내지 않는다(`_brief()` 는 항상 `round()` 한 수를 싣는다) ·
  // 폰 사본과 ★같은 판정★ 이어야 하므로 여기서 갈라 놓지 않는다(parity).
  it('손익 칸이 아예 없으면 0원이 아니라 「—」 다', () => {
    const { realized_pnl: _drop, ...noPnl } = BEST
    const rows = scheduledExtremeRows({ best: noPnl, closedTrades: 1 })
    expect(rows[0].pnlText).toBe('—')
    expect(rows[0].positive).toBeNull()
  })
  it('수익률 칸이 아예 없으면 칸을 비운다(0.00% 로 메우지 않는다)', () => {
    const { realized_pnl_pct: _drop, ...noPct } = BEST
    const rows = scheduledExtremeRows({ best: noPct, closedTrades: 1 })
    expect(rows[0].pctText).toBe('')
  })
  it('0 원은 수익도 손실도 아니다 — 색을 안 칠하고 부호도 안 붙인다', () => {
    const rows = scheduledExtremeRows({ best: { ...BEST, realized_pnl: 0 }, closedTrades: 1 })
    expect(rows[0].pnlText).toBe('0원')
    expect(rows[0].positive).toBeNull()
  })
  it('종목명이 없으면 심볼, 둘 다 없으면 「—」 다', () => {
    expect(scheduledExtremeRows({ best: { ...BEST, symbol_name: '' }, closedTrades: 1 })[0].name).toBe('005930')
    expect(scheduledExtremeRows({ best: { ...BEST, symbol_name: '', symbol: '' }, closedTrades: 1 })[0].name).toBe('—')
  })
})

describe('원통화는 환산이 일어났을 때만 덧붙인다', () => {
  it('달러 청산은 「USD -62.50」 이 붙는다', () => {
    const rows = scheduledExtremeRows({ best: BEST, worst: WORST, closedTrades: 8 })
    expect(rows[1].rawText).toBe('USD -62.50')
  })
  it('국내 청산은 같은 수를 두 번 적지 않는다', () => {
    const rows = scheduledExtremeRows({ best: BEST, worst: WORST, closedTrades: 8 })
    expect(rows[0].rawText).toBeNull()
  })
  it('통화를 못 받았으면 침묵한다', () => {
    const rows = scheduledExtremeRows({ best: { ...WORST, currency: null }, closedTrades: 1 })
    expect(rows[0].rawText).toBeNull()
  })
})

describe('배선 — 소스를 읽어 잰다', () => {
  const read = (p: string) => readFileSync(join(__dirname, p), 'utf8')
  const panel = read('../components/trading/ScheduledStrategyPanel.tsx')

  it('패널이 `scheduledExtremeRows` 를 import 한다', () => {
    expect(panel).toContain("from '../../lib/scheduledBestWorst'")
    expect(panel).toContain('scheduledExtremeRows')
  })
  it('서버의 두 칸과 청산 건수를 그대로 넘긴다', () => {
    expect(panel).toContain('best: perf?.best_trade')
    expect(panel).toContain('worst: perf?.worst_trade')
    expect(panel).toContain('closedTrades: perf?.closed_trades')
  })
  it('청산 0건이면 그릴 것이 없으니 아무 줄도 안 세운다', () => {
    expect(panel).toContain('perfExtremes.length > 0')
  })
  it('성과를 못 받은 회에는 이 줄도 안 선다(`showStats` 안쪽이다)', () => {
    expect(panel).toMatch(/perfBox\.showStats && perfExtremes\.length > 0/)
  })
  it('색은 패널이 이미 쓰는 두 벌이다 — 새 색을 만들지 않았다', () => {
    expect(panel).toContain("r.positive === true ? 'text-profit' : r.positive === false ? 'text-loss'")
  })
  it('청산 사유 표를 ⟪세 벌째⟫ 만들지 않았다 — PC 한 벌을 import 한다', () => {
    const mod = read('./scheduledBestWorst.ts')
    expect(mod).toContain("from './scheduledExitReasonLabel'")
    // 표 자체를 다시 선언하면 PC 안에서 갈라진다.
    expect(mod).not.toContain('take_profit:')
  })
})
