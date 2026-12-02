// @vitest-environment node
// ↑ 이 시험의 전이 폐포에 DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { backtestTradeCountText, BACKTEST_TRADE_ROW_LIMIT } from './backtestModalTrades'
import { toTrainingTrades } from './backtestRun'

describe('backtestTradeCountText — 잘린 사실을 밝힌다', () => {
  it('라우트가 50건으로 잘라 보낸 80건짜리 결과를 「총 50건」이라 적지 않는다', () => {
    expect(backtestTradeCountText(50, 80)).toBe('총 80건 중 처음 50건만 표시합니다.')
  })

  it('안 잘렸으면 총건수만 적는다', () => {
    expect(backtestTradeCountText(12, 12)).toBe('총 12건')
  })

  it('거래가 없으면 빈 표 대신 그 사실을 적는다', () => {
    expect(backtestTradeCountText(0, 0)).toBe('체결된 거래가 없습니다.')
  })

  it('총건수는 있는데 내역이 안 왔으면 없는 내역을 지어내지 않고 그 사실을 적는다', () => {
    expect(backtestTradeCountText(0, 7)).toBe('총 7건 (거래 내역을 받지 못했습니다)')
  })

  it('총건수가 없는 응답(구버전)이면 받은 줄 수를 그대로 적는다', () => {
    expect(backtestTradeCountText(3, undefined)).toBe('총 3건')
    expect(backtestTradeCountText(3, NaN)).toBe('총 3건')
  })

  it('총건수가 표시 줄 수보다 작게 와도 줄 수를 줄여 말하지 않는다', () => {
    expect(backtestTradeCountText(5, 2)).toBe('총 5건')
  })

  it('730일 회차가 만들 수 있는 최대 거래수를 담는다', () => {
    // 엔진은 봉 하나에 최대 한 건 → 2년(약 494 거래일)이 이 화면의 최대치다.
    expect(BACKTEST_TRADE_ROW_LIMIT).toBe(500)
    expect(BACKTEST_TRADE_ROW_LIMIT).toBeGreaterThanOrEqual(494)
  })
})

describe('배선 — 모달만 더 달라고 하고, 트레이닝 시스템은 종전 그대로다', () => {
  // 이 두 줄은 순수 함수가 아니라 요청 본문이라 vitest 가 렌더로 못 본다.
  // 폰 사본 대조가 쓰는 방식대로 **소스를 직접 읽어** 못박는다.
  const modal = readFileSync(
    resolve(__dirname, '../components/modals/BacktestModal.tsx'),
    'utf-8',
  )
  const training = readFileSync(resolve(__dirname, '../screens/TrainingSystem.tsx'), 'utf-8')

  it('모달은 trade_rows 를 실어 보낸다', () => {
    expect(modal).toContain('trade_rows: BACKTEST_TRADE_ROW_LIMIT')
  })

  it('트레이닝 시스템은 안 보낸다 — 라우트 기본값 50 그대로다', () => {
    // 좁은 카드 안에 접히는 상세표라 줄을 늘릴 자리가 아니다(별도 조각).
    expect(training).not.toContain('trade_rows')
  })
})

describe('거래 내역 줄 — 엔진이 실제로 주는 필드로 읽는다', () => {
  /** 엔진 `backtester.py` 의 `trades.append` 가 넣는 것 그대로. */
  const engineTrades = [
    { date: '2026-08-01', type: 'sell_target', price: 71000, qty: 10, profit: 50000, pnl_pct: 7.58 },
    { date: '2026-08-11', type: 'stop_loss', price: 62000, qty: 14, profit: -84000, pnl_pct: -8.82 },
  ]

  it('`action`·`round`·`profit_rate` 는 응답에 없다 — 그걸 읽던 화면이 터졌다', () => {
    for (const t of engineTrades) {
      expect((t as Record<string, unknown>).action).toBeUndefined()
      expect((t as Record<string, unknown>).round).toBeUndefined()
      expect((t as Record<string, unknown>).profit_rate).toBeUndefined()
    }
  })

  it('트레이닝과 같은 함수로 읽으면 청산 사유·수익률이 값으로 나온다', () => {
    const rows = toTrainingTrades(engineTrades)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toEqual({
      date: '2026-08-01',
      sell_price: 71000,
      qty: 10,
      profit: 50000,
      pnl_pct: 7.58,
      reason: '목표가',
    })
    expect(rows[1].reason).toBe('손절')
    expect(rows[1].pnl_pct).toBe(-8.82)
  })
})
