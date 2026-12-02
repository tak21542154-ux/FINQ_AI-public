import { describe, it, expect } from 'vitest'
import { executionSummary } from './executionSummary'
import type { Order } from '../types'

function order(p: Partial<Order>): Order {
  return {
    id: 'x', code: '005930', name: '삼성전자',
    type: 'buy', quantity: 1, price: 1000, status: 'filled',
    // 브리지가 주는 실제 모양 — 키움 opt10076 '체결시간' 은 HHMMSS 다(날짜가 없다).
    time: '090512',
    ...p,
  }
}

describe('executionSummary — 당일 체결내역으로 낼 수 있는 것만', () => {
  it('매도·매수 금액과 건수를 따로 센다', () => {
    expect(executionSummary([
      order({ type: 'sell', quantity: 10, price: 70_000 }),
      order({ type: 'buy', quantity: 5, price: 60_000 }),
      order({ type: 'sell', quantity: 2, price: 50_000 }),
    ])).toEqual({ sellAmount: 800_000, buyAmount: 300_000, sellCount: 2, buyCount: 1 })
  })

  it('체결되지 않은 주문은 세지 않는다 — 아직 돈이 오가지 않았다', () => {
    expect(executionSummary([
      order({ type: 'sell', quantity: 10, price: 70_000, status: 'pending' }),
      order({ type: 'buy', quantity: 10, price: 70_000, status: 'cancelled' }),
    ])).toEqual({ sellAmount: 0, buyAmount: 0, sellCount: 0, buyCount: 0 })
  })

  it('빈 목록은 전부 0 이다', () => {
    expect(executionSummary([])).toEqual({ sellAmount: 0, buyAmount: 0, sellCount: 0, buyCount: 0 })
  })

  it('★회귀★ 체결시간이 HHMMSS 여도 매도금액이 잡힌다 — 옛 코드는 날짜 대조에 실패해 항상 0 이었다', () => {
    const s = executionSummary([order({ type: 'sell', quantity: 3, price: 100_000, time: '153012' })])
    expect(s.sellAmount).toBe(300_000)
    expect(s.sellCount).toBe(1)
  })

  it('★회귀★ 손실 매도만 있어도 승률 같은 값을 만들어 내지 않는다 — 반환 키는 네 개뿐이다', () => {
    expect(Object.keys(executionSummary([order({ type: 'sell' })])).sort())
      .toEqual(['buyAmount', 'buyCount', 'sellAmount', 'sellCount'])
  })
})
