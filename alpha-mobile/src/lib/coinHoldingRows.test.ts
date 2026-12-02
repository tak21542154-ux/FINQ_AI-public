import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  COIN_HOLDING_COST_MARK,
  COIN_HOLDING_UNVALUED_MARK,
  coinHoldingMarkNotes,
  coinHoldingRows,
  type CoinHoldingInput,
} from './coinHoldingRows'

const c = (
  symbol: string,
  amount: number,
  valuation: number,
  valued_at_cost?: boolean,
): CoinHoldingInput => ({ symbol, amount, valuation, valued_at_cost })

describe('coinHoldingRows — 서버가 준 세 칸을 글자로만 바꾼다', () => {
  it('평가금액이 큰 것부터 그린다', () => {
    const rows = coinHoldingRows([
      c('XRP', 1200, 1_500_000),
      c('BTC', 0.0421, 4_200_000),
      c('ETH', 0.5, 2_300_000),
    ])
    expect(rows.map((r) => r.symbol)).toEqual(['BTC', 'ETH', 'XRP'])
  })

  it('금액이 같으면 심볼 오름차순 — 새로고침마다 순서가 뒤바뀌지 않는다', () => {
    const rows = coinHoldingRows([c('SOL', 1, 100_000), c('ADA', 100, 100_000)])
    expect(rows.map((r) => r.symbol)).toEqual(['ADA', 'SOL'])
  })

  it('수량은 `formatCoinQty` 한 벌로 찍는다 — 미세 잔량을 0 으로 쓰지 않는다', () => {
    const rows = coinHoldingRows([c('BTC', 0.00004509, 4_000)])
    expect(rows[0].amountText).toBe('0.00004509')
  })

  it('평가금액은 원 단위 정수에 천단위 구분', () => {
    const rows = coinHoldingRows([c('BTC', 0.1, 9_123_456.7)])
    expect(rows[0].valuationText).toBe('9,123,457원')
  })

  it('심볼은 대문자로 맞춘다', () => {
    expect(coinHoldingRows([c('btc', 1, 1_000)])[0].symbol).toBe('BTC')
  })
})

describe('coinHoldingRows — 못 잰 것을 잰 것처럼 말하지 않는다(§178)', () => {
  it('평가금액 0 은 「0원」이 아니라 `null` 이고, 수량은 그대로 그린다', () => {
    const rows = coinHoldingRows([c('AIRDROP', 1234, 0)])
    expect(rows).toHaveLength(1)
    expect(rows[0].valuationText).toBeNull()
    expect(rows[0].amountText).toBe('1,234')
    expect(rows[0].mark).toBe(COIN_HOLDING_UNVALUED_MARK)
  })

  it('평가 못한 보유는 금액이 큰 줄 아래로 가되 사라지지 않는다', () => {
    const rows = coinHoldingRows([c('AIRDROP', 10, 0), c('BTC', 0.1, 9_000_000)])
    expect(rows.map((r) => r.symbol)).toEqual(['BTC', 'AIRDROP'])
  })

  it('매수가로 잰 금액은 그 줄에 표식이 선다', () => {
    const rows = coinHoldingRows([c('DOGE', 500, 120_000, true)])
    expect(rows[0].mark).toBe(COIN_HOLDING_COST_MARK)
  })

  it('현재가로 잰 줄에는 표식이 없다 — 흔한 경우 종전 그대로다', () => {
    expect(coinHoldingRows([c('BTC', 0.1, 9_000_000, false)])[0].mark).toBeNull()
  })

  it('예전 서버가 `valued_at_cost` 를 안 줘도 표식이 생기지 않는다', () => {
    const rows = coinHoldingRows([{ symbol: 'BTC', amount: 0.1, valuation: 9_000_000 }])
    expect(rows[0].mark).toBeNull()
  })

  it('수량을 셀 수 없는 줄은 0 으로 채워 그리지 않는다', () => {
    expect(coinHoldingRows([
      c('BTC', Number.NaN, 1_000),
      c('ETH', 0, 0),
      c('', 5, 5_000),
    ])).toEqual([])
  })

  it('보유가 없으면 줄이 0개다', () => {
    expect(coinHoldingRows([])).toEqual([])
  })
})

describe('coinHoldingMarkNotes — 쓰인 표식만 적는다', () => {
  it('표식이 하나도 없으면 각주도 0줄', () => {
    expect(coinHoldingMarkNotes(coinHoldingRows([c('BTC', 0.1, 9_000_000)]))).toEqual([])
  })

  it('매수가 폴백만 있으면 그 한 줄', () => {
    const notes = coinHoldingMarkNotes(coinHoldingRows([c('DOGE', 500, 120_000, true)]))
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('매수가로 계산한 금액')
  })

  it('둘 다 있으면 두 줄 — 순서는 금액 있는 쪽부터', () => {
    const notes = coinHoldingMarkNotes(
      coinHoldingRows([c('DOGE', 500, 120_000, true), c('AIRDROP', 10, 0)]),
    )
    expect(notes).toHaveLength(2)
    expect(notes[0].startsWith(COIN_HOLDING_COST_MARK)).toBe(true)
    expect(notes[1].startsWith(COIN_HOLDING_UNVALUED_MARK)).toBe(true)
    expect(notes[1]).toContain('총 평가자산에 들어가지 않습니다')
  })
})

/**
 * ★화면이 이것을 실제로 부르는가 — 배선이 빠지면 고객 화면은 한 픽셀도 안 바뀐다★
 * 폰은 vitest 렌더 대상이 아니라 소스를 읽는다(이 화면의 `cryptoHomeLineHeights.test.ts`
 * 가 쓰는 방식 그대로다). 소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */
describe('코인 홈이 보유 코인 줄을 실제로 그린다', () => {
  /** ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 긁어 읽는다. */
  const SCREEN = ['app', '(tabs)', 'crypto-home.tsx'].join('/')

  function screenSrc(): string {
    const p = resolve(__dirname, '../..', SCREEN)
    if (!existsSync(p)) throw new Error(`화면 소스를 못 찾았다: ${SCREEN}`)
    return readFileSync(p, 'utf8')
  }

  it('한 벌을 불러 쓴다 — 화면에서 줄 모양을 다시 짓지 않는다', () => {
    const code = screenSrc()
    expect(code).toContain('coinHoldingRows')
    expect(code).toContain('coinHoldingMarkNotes')
    // 서버가 준 배열을 그대로 넘긴다(화면이 걸러내거나 더하지 않는다).
    expect(code).toContain('coinHoldingRows(balance.coins)')
  })

  it('세 칸을 전부 그린다 — 읽어만 두고 안 그리면 0픽셀이다', () => {
    const code = screenSrc()
    expect(code).toContain('r.symbol')
    expect(code).toContain('r.valuationText')
    expect(code).toContain('r.amountText')
    expect(code).toContain('r.mark')
  })

  it('보유가 0건이면 섹션 자체가 서지 않는다 — 빈 상자를 세우지 않는다', () => {
    expect(screenSrc()).toContain('holdingRows.length > 0')
  })
})
