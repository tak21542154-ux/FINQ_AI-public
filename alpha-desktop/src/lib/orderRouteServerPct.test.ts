// Q-180 — 서버 갈래 국내주식 매수 [%] 는 그 계좌의 stock-balance 로 센다.
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serverStockBuyPctQty, serverStockSellPctQty, serverBalanceReasonText, SERVER_ROUTE_NO_BALANCE_NOTE } from './orderRoute'

const bal = (available_cash: number | null, reason: string | null = null, cash_field: string | null = 'ord_psbl_cash') =>
  ({ available_cash, cash_field, reason })

describe('serverStockBuyPctQty', () => {
  it('매수가능 현금 × % ÷ 가격 으로 정수 주수를 채운다', async () => {
    const r = await serverStockBuyPctQty({ pct: 50, price: 50_000, hasStock: true, fetchBalance: async () => bal(1_000_000) })
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') {
      expect(Number(r.qty)).toBeGreaterThan(0)
      expect(Number(r.qty)).toBeLessThanOrEqual(10)
    }
  })
  it('계좌가 멈춰 있으면 사유를 말하고 채우지 않는다', async () => {
    const r = await serverStockBuyPctQty({ pct: 100, price: 50_000, hasStock: true, fetchBalance: async () => bal(null, 'not_running') })
    expect(r).toEqual({ kind: 'notice', note: serverBalanceReasonText('not_running') })
    expect(r.kind === 'notice' && r.note).toContain('가동 중이 아니라')
  })
  it('조회가 넘어지면 지어내지 않는다', async () => {
    const r = await serverStockBuyPctQty({ pct: 100, price: 50_000, hasStock: true, fetchBalance: async () => { throw new Error('net') } })
    expect(r.kind).toBe('notice')
  })
  it('종목을 안 골랐으면 조회하지 않는다', async () => {
    const f = vi.fn(async () => bal(1_000_000))
    const r = await serverStockBuyPctQty({ pct: 100, price: 0, hasStock: false, fetchBalance: f })
    expect(r.kind).toBe('notice')
    expect(f).not.toHaveBeenCalled()
  })
  it('사유가 없으면 종전 안내문을 쓴다', () => {
    expect(serverBalanceReasonText(null)).toBe(SERVER_ROUTE_NO_BALANCE_NOTE)
  })
})

describe('OrderPanel 배선', () => {
  const src = readFileSync(join(__dirname, '..', 'components', 'trading', 'OrderPanel.tsx'), 'utf8')
  it('서버 갈래 매수 %는 stock-balance, 매도 %는 stock-holdings 를 쓴다', () => {
    expect(src).toContain('serverStockBuyPctQty(')
    expect(src).toContain('getStockBalance(backendId)')
    expect(src).toContain('serverStockSellPctQty(')
    expect(src).toContain('getStockHoldings(backendId)')
  })
})

describe('serverStockSellPctQty (Q-180 잔여)', () => {
  const H = (items: unknown, reason: string | null = null) => async () => ({ items, reason } as never)
  it('그 계좌의 보유로 매도 수량을 센다(매도가능 수량 우선)', async () => {
    const r = await serverStockSellPctQty({ pct: 50, price: 70000, code: '005930', fetchHoldings: H([{ code: '005930', qty: 10, sellable_qty: 8 }]) })
    expect(r).toMatchObject({ kind: 'ok', qty: '4' })
  })
  it('보유가 없으면 사유', async () => {
    const r = await serverStockSellPctQty({ pct: 100, price: 70000, code: '005930', fetchHoldings: H([]) })
    expect(r.kind).toBe('notice')
  })
  it('못 읽었으면 «없음»이라 하지 않는다', async () => {
    const r = await serverStockSellPctQty({ pct: 100, price: 70000, code: '005930', fetchHoldings: H(null, 'not_running') })
    expect(r.kind === 'notice' && r.note).toContain('가동 중이 아니라')
  })
})
