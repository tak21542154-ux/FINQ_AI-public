import { describe, it, expect } from 'vitest'
import {
  serverPortfolioState, serverStockPctQty, serverStockOrderBasis, toServerPosition,
  serverBalanceReasonOf, serverBalanceActionNote,
  serverBalanceSummaryState, serverBalanceAccountNote,
  SERVER_BALANCE_EMPTY_NOTE, SERVER_ACCOUNT_RATE_UNAVAILABLE_NOTE,
} from './serverStockBalance'
import type { StockBalanceResp, StockHolding } from '../api/backend'

function resp(partial: Partial<StockBalanceResp>): StockBalanceResp {
  return {
    instance_id: 7, broker_type: 'hantu', asset_class: 'stock', is_mock: false,
    available_cash: null, total_asset: null, stock_value: null,
    cash_field: null, cash_field_expected: false, holdings: null, reason: null,
    ...partial,
  }
}

const SAMSUNG: StockHolding = {
  code: '005930', name: '삼성전자', quantity: 10, avg_price: 70000,
  current_price: 75000, profit: 50000, profit_rate: 7.1, eval_amount: 750000,
}

describe('serverPortfolioState — /stock-balance 응답 → 화면 잔고', () => {
  it('예수금·보유목록을 읽은 회', () => {
    const s = serverPortfolioState(resp({
      available_cash: 1_000_000, holdings: [{ ...SAMSUNG, sellable_qty: 7 }],
    }))
    expect(s.deposit).toBe(1_000_000)
    expect(s.depositLoaded).toBe(true)
    expect(s.positionsLoaded).toBe(true)
    expect(s.positions).toEqual([{
      code: '005930', name: '삼성전자', quantity: 10, avgPrice: 70000,
      currentPrice: 75000, profit: 50000, profitRate: 7.1, evalAmount: 750000,
      sellableQty: 7,
    }])
    expect(s.reason).toBeNull()
  })

  it('중지된 인스턴스 — not_running', () => {
    const s = serverPortfolioState(resp({ reason: 'not_running' }))
    expect(s.depositLoaded).toBe(false)
    expect(s.positionsLoaded).toBe(false)
    expect(s.reason).toBe('not_running')
  })

  it('보유 종목이 정말 없는 회 — [] 는 「물어봤고 없다」다', () => {
    const s = serverPortfolioState(resp({ available_cash: 500_000, holdings: [] }))
    expect(s.positionsLoaded).toBe(true)
    expect(s.positions).toEqual([])
  })

  it('알 수 없는 사정은 unreadable 로 뭉친다', () => {
    expect(serverBalanceReasonOf('unreadable_balance')).toBe('unreadable')
    expect(serverBalanceReasonOf('error: RuntimeError: EGW00123')).toBe('unreadable')
    expect(serverBalanceReasonOf(null)).toBeNull()
  })

  it('사정 문구는 "키움"·"브리지" 를 언급하지 않는다(§178 — 거짓 안내 금지)', () => {
    expect(serverBalanceActionNote('not_running')).not.toMatch(/키움|브리지/)
    expect(serverBalanceActionNote('unreadable')).not.toMatch(/키움|브리지/)
    expect(serverBalanceActionNote(null)).not.toMatch(/키움|브리지/)
  })

  it('모의/실계좌 여부를 응답에서 그대로 옮긴다 — 모르면 null(아무 말도 안 함)', () => {
    expect(serverPortfolioState(resp({ is_mock: true })).isMock).toBe(true)
    expect(serverPortfolioState(resp({ is_mock: false })).isMock).toBe(false)
    expect(serverPortfolioState(resp({ is_mock: null })).isMock).toBeNull()
  })
})

describe('serverBalanceSummaryState — 잔고 탭 요약(브리지 어휘 0)', () => {
  it('보유가 있으면 요약을 그린다', () => {
    const s = serverBalanceSummaryState({ loaded: true, positionCount: 2, reason: null })
    expect(s).toEqual({ kind: 'ready', showStats: true, note: null })
  })

  it('중지된 계좌는 [시작] 안내를 내고 숫자를 그리지 않는다', () => {
    const s = serverBalanceSummaryState({ loaded: false, positionCount: 0, reason: 'not_running' })
    expect(s.showStats).toBe(false)
    expect(s.kind).toBe('unloaded')
    expect(s.note).toContain('[시작]')
    expect(s.note).not.toMatch(/키움|브리지/)
  })

  it('못 읽었으면 사유를 말하되 브리지를 이름으로 부르지 않는다', () => {
    const s = serverBalanceSummaryState({ loaded: false, positionCount: 0, reason: 'unreadable' })
    expect(s.kind).toBe('unloaded')
    expect(s.note).toContain('잔고를 아직 읽지 못했습니다')
    expect(s.note).not.toMatch(/키움|브리지/)
  })

  it('물어봤고 보유가 없으면 «없다»고 말한다 — 못 읽음과 다르다', () => {
    const s = serverBalanceSummaryState({ loaded: true, positionCount: 0, reason: null })
    expect(s).toEqual({ kind: 'empty', showStats: false, note: SERVER_BALANCE_EMPTY_NOTE })
  })

  it('수익률 불가 안내도 브리지를 가리키지 않는다', () => {
    expect(SERVER_ACCOUNT_RATE_UNAVAILABLE_NOTE).not.toMatch(/키움|브리지/)
  })
})

describe('serverBalanceAccountNote — 어느 계좌의 잔고인가', () => {
  it('모의투자는 경고색로 세울 수 있게 mock=true', () => {
    const n = serverBalanceAccountNote(true)
    expect(n?.mock).toBe(true)
    expect(n?.text).toContain('모의투자')
  })

  it('실계좌는 mock=false', () => {
    expect(serverBalanceAccountNote(false)?.mock).toBe(false)
  })

  it('서버가 안 밝혔으면 아무 말도 하지 않는다', () => {
    expect(serverBalanceAccountNote(null)).toBeNull()
  })
})

describe('toServerPosition', () => {
  it('매매가능수량이 없으면 그 키를 안 싣는다', () => {
    const p = toServerPosition(SAMSUNG)
    expect(p.sellableQty).toBeUndefined()
  })
})

describe('serverStockPctQty — % 버튼이 서버 경로 계좌에서 수량을 채운다(Q-180 수용기준 2)', () => {
  it('매수 [50%] — 예수금 × 50% 를 수수료까지 셈해 채운다', () => {
    const r = serverStockPctQty({
      side: 'buy', pct: 50, price: 70000,
      deposit: 1_000_000, depositLoaded: true,
      positions: [], positionsLoaded: true,
      code: '005930', hasStock: true, reason: null,
    })
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') expect(Number(r.qty)).toBeGreaterThan(0)
  })

  it('매도 [100%] — 매매가능수량이 보유보다 적으면 그 수까지만 채운다', () => {
    const positions = [{ code: '005930', name: '', quantity: 10, avgPrice: 0, currentPrice: 0, profit: 0, profitRate: 0, sellableQty: 7 }]
    const r = serverStockPctQty({
      side: 'sell', pct: 100, price: 75000,
      deposit: 0, depositLoaded: true,
      positions, positionsLoaded: true,
      code: '005930', hasStock: true, reason: null,
    })
    expect(r).toEqual({ kind: 'ok', qty: '7' })
  })

  it('잔고를 아직 못 읽은 회에는 수량을 채우지 않고 사정을 말한다', () => {
    const r = serverStockPctQty({
      side: 'buy', pct: 50, price: 70000,
      deposit: null, depositLoaded: false,
      positions: null, positionsLoaded: false,
      code: '005930', hasStock: true, reason: 'not_running',
    })
    expect(r.kind).toBe('notice')
    if (r.kind === 'notice') {
      expect(r.note).not.toMatch(/키움|브리지/)
      expect(r.note).toContain('[시작]')
    }
  })

  it('종목을 안 고르면 종전과 같은 안내', () => {
    const r = serverStockPctQty({
      side: 'buy', pct: 50, price: 0,
      deposit: null, depositLoaded: false,
      positions: null, positionsLoaded: false,
      code: null, hasStock: false, reason: null,
    })
    expect(r).toEqual({ kind: 'notice', note: '종목을 먼저 선택해 주세요.' })
  })
})

describe('serverStockOrderBasis', () => {
  it('매수가능 상자 — 값을 읽었다', () => {
    const b = serverStockOrderBasis({
      side: 'buy', hasStock: true, deposit: 1_000_000, depositLoaded: true,
      heldQty: null, reason: null,
    })
    expect(b).toEqual({ label: '매수가능 (예수금)', value: '1,000,000 원', known: true, note: null })
  })

  it('못 읽었으면 숫자를 지어내지 않는다', () => {
    const b = serverStockOrderBasis({
      side: 'buy', hasStock: true, deposit: null, depositLoaded: false,
      heldQty: null, reason: 'unreadable',
    })
    expect(b.known).toBe(false)
    expect(b.value).toBe('— 원')
    expect(b.note).not.toMatch(/키움|브리지/)
  })
})
