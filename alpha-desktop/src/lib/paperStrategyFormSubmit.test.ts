import { describe, it, expect } from 'vitest'
import { buildPaperStrategyBody, paperStrategyEntrySizeType, type PaperStrategyFormInput } from './paperStrategyFormSubmit'

const base: PaperStrategyFormInput = {
  market: 'kr_stock',
  symbol: '005930',
  symbolName: '삼성전자',
  entryPrice: '',
  entrySizeValue: '500000',
  dcaMaxTiers: '1',
  dcaDropPct: '0',
  dcaMultiplier: '1',
  targetPct: '2',
  stopLossPct: '1.5',
  useHoldLine: false,
  holdLinePct: '',
  useHalfSell: false,
  recursive: false,
  recursiveMaxCycles: '',
  expiresInDays: '5',
}

describe('paperStrategyEntrySizeType — 자산군 통화로 투입금 단위를 가른다', () => {
  it('원화 계좌(국내주식·코인)는 krw', () => {
    expect(paperStrategyEntrySizeType('kr_stock')).toBe('krw')
    expect(paperStrategyEntrySizeType('crypto')).toBe('krw')
  })
  it('달러 계좌(해외주식·글로벌 현물/선물)는 usdt', () => {
    expect(paperStrategyEntrySizeType('us_stock')).toBe('usdt')
    expect(paperStrategyEntrySizeType('spot')).toBe('usdt')
    expect(paperStrategyEntrySizeType('futures')).toBe('usdt')
  })
})

describe('buildPaperStrategyBody — 등록 전 검증·클램프', () => {
  it('종목이 없으면 거절한다', () => {
    const r = buildPaperStrategyBody({ ...base, symbol: '  ' })
    expect(r.ok).toBe(false)
  })

  it('투입금이 0이거나 비어 있으면 거절한다', () => {
    expect(buildPaperStrategyBody({ ...base, entrySizeValue: '0' }).ok).toBe(false)
    expect(buildPaperStrategyBody({ ...base, entrySizeValue: '' }).ok).toBe(false)
  })

  it('1차매수가를 비우면 시장가 진입(entry_value: 0)으로 보낸다', () => {
    const r = buildPaperStrategyBody({ ...base, entryPrice: '' })
    if (!r.ok) throw new Error('expected ok')
    expect(r.body.entry_condition_type).toBe('market')
    expect(r.body.entry_value).toBe(0)
  })

  it('1차매수가를 채우면 price_below 로 그 값을 싣는다', () => {
    const r = buildPaperStrategyBody({ ...base, entryPrice: '70000' })
    if (!r.ok) throw new Error('expected ok')
    expect(r.body.entry_condition_type).toBe('price_below')
    expect(r.body.entry_value).toBe(70000)
  })

  it('자산군에 맞는 투입금 단위를 싣는다', () => {
    const krw = buildPaperStrategyBody({ ...base, market: 'kr_stock' })
    const usdt = buildPaperStrategyBody({ ...base, market: 'futures', symbol: 'BTC/USDT' })
    if (!krw.ok || !usdt.ok) throw new Error('expected ok')
    expect(krw.body.entry_size_type).toBe('krw')
    expect(usdt.body.entry_size_type).toBe('usdt')
  })

  it('DCA 회차·하락폭·배수를 백엔드 상한으로 클램프한다(1~10 · 0~50 · 1~10)', () => {
    const r = buildPaperStrategyBody({ ...base, dcaMaxTiers: '99', dcaDropPct: '-5', dcaMultiplier: '0' })
    if (!r.ok) throw new Error('expected ok')
    expect(r.body.dca_max_tiers).toBe(10)
    expect(r.body.dca_drop_pct).toBe(0)
    expect(r.body.dca_multiplier).toBe(1)
  })

  it('보유선을 켰는데 범위(0.1~90) 밖이면 거절한다', () => {
    expect(buildPaperStrategyBody({ ...base, useHoldLine: true, holdLinePct: '0' }).ok).toBe(false)
    expect(buildPaperStrategyBody({ ...base, useHoldLine: true, holdLinePct: '91' }).ok).toBe(false)
  })

  it('보유선을 켜고 값을 채우면 그대로 싣는다', () => {
    const r = buildPaperStrategyBody({ ...base, useHoldLine: true, holdLinePct: '10' })
    if (!r.ok) throw new Error('expected ok')
    expect(r.body.hold_line_pct).toBe(10)
  })

  it('보유선을 안 쓰면 null — 백엔드 기본 손절 로직을 그대로 둔다', () => {
    const r = buildPaperStrategyBody({ ...base })
    if (!r.ok) throw new Error('expected ok')
    expect(r.body.hold_line_pct).toBeNull()
  })

  it('절반매도를 켜면 half_sell_pct 는 목표선 값과 같다(엔진 트리거)', () => {
    const r = buildPaperStrategyBody({ ...base, useHalfSell: true, targetPct: '3.5' })
    if (!r.ok) throw new Error('expected ok')
    expect(r.body.half_sell_pct).toBe(3.5)
  })

  it('절반매도를 안 쓰면 half_sell_pct 는 null', () => {
    const r = buildPaperStrategyBody({ ...base })
    if (!r.ok) throw new Error('expected ok')
    expect(r.body.half_sell_pct).toBeNull()
  })

  it('반복매매를 껐으면 recursive_max_cycles 는 항상 0(칸 값을 무시한다)', () => {
    const r = buildPaperStrategyBody({ ...base, recursive: false, recursiveMaxCycles: '7' })
    if (!r.ok) throw new Error('expected ok')
    expect(r.body.recursive).toBe(false)
    expect(r.body.recursive_max_cycles).toBe(0)
  })

  it('반복매매를 켰으면 회수를 0~100으로 클램프한다', () => {
    const r = buildPaperStrategyBody({ ...base, recursive: true, recursiveMaxCycles: '999' })
    if (!r.ok) throw new Error('expected ok')
    expect(r.body.recursive).toBe(true)
    expect(r.body.recursive_max_cycles).toBe(100)
  })

  it('만료일을 1~30으로 클램프하고 기본값은 5다', () => {
    expect(buildPaperStrategyBody({ ...base, expiresInDays: '' }).ok && (buildPaperStrategyBody({ ...base, expiresInDays: '' }) as { ok: true; body: { expires_in_days: number } }).body.expires_in_days).toBe(5)
    const over = buildPaperStrategyBody({ ...base, expiresInDays: '99' })
    if (!over.ok) throw new Error('expected ok')
    expect(over.body.expires_in_days).toBe(30)
  })
})
