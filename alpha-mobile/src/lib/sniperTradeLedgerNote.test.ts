import { describe, it, expect } from 'vitest'
import { sniperTradeLedgerEmptyNote, sniperWinRateText, sniperWinRateTile } from './sniperTradeLedgerNote'

describe('sniperTradeLedgerEmptyNote', () => {
  it('장부가 비면 왜 비었는지 말한다', () => {
    const note = sniperTradeLedgerEmptyNote(0)
    expect(note).not.toBeNull()
    expect(note).toContain('주문을 내지 않습니다')
    expect(note).toContain('예약 매매')
  })

  it('행이 하나라도 있으면 아무 말도 안 붙인다', () => {
    expect(sniperTradeLedgerEmptyNote(1)).toBeNull()
    expect(sniperTradeLedgerEmptyNote(42)).toBeNull()
  })

  it('건수를 못 받은 회에는 지어내지 않는다', () => {
    expect(sniperTradeLedgerEmptyNote(undefined)).toBeNull()
    expect(sniperTradeLedgerEmptyNote(null)).toBeNull()
    expect(sniperTradeLedgerEmptyNote('0')).toBeNull()
    expect(sniperTradeLedgerEmptyNote(Number.NaN)).toBeNull()
  })

  it('컴플라이언스 — 사라고 하지 않고 「자동매매」라 하지 않는다', () => {
    const note = sniperTradeLedgerEmptyNote(0) ?? ''
    for (const banned of ['자동매매', '추천', '수익 보장', '일임', '자문']) {
      expect(note).not.toContain(banned)
    }
  })
})

describe('sniperWinRateText', () => {
  it('셀 거래가 없으면 승률을 적지 않는다', () => {
    // 「승률 0.0%」는 «다 졌다» 로 읽힌다 — 안 잰 것에 이름을 붙이지 않는다(§178).
    expect(sniperWinRateText(0, 0)).toBeNull()
  })

  it('거래가 있으면 종전 그대로 적는다', () => {
    expect(sniperWinRateText(4, 75)).toBe('승률 75.0%')
    expect(sniperWinRateText(3, 0)).toBe('승률 0.0%')
  })

  it('승률을 못 받은 회에는 지어내지 않는다', () => {
    expect(sniperWinRateText(4, undefined)).toBeNull()
    expect(sniperWinRateText(4, Number.NaN)).toBeNull()
  })

  it('건수를 못 받은 회에는 지어내지 않는다', () => {
    expect(sniperWinRateText(undefined, 75)).toBeNull()
  })
})

describe('sniperWinRateTile', () => {
  it('오늘 청산이 0건이면 「0.0%」 대신 사유를 적는다', () => {
    // 이 봇은 주문을 내지 않아 `trades_total` 이 구조적으로 늘 0 이다.
    const tile = sniperWinRateTile(0, 0, 0, 0)
    expect(tile.value).toBe('—')
    expect(tile.value).not.toContain('%')
    expect(tile.sub).toBe('오늘 청산 0건')
  })

  it('거래가 있으면 종전 그대로 숫자를 적는다', () => {
    expect(sniperWinRateTile(4, 75, 3, 1)).toEqual({ value: '75.0%', sub: '승 3 / 패 1' })
    // 정말로 4건을 다 진 회 — 이때의 0.0% 는 «잰 값» 이라 그대로 적는다.
    expect(sniperWinRateTile(4, 0, 0, 4)).toEqual({ value: '0.0%', sub: '승 0 / 패 4' })
  })

  it('건수를 못 받은 회에는 「0건」 이라고 단정하지 않는다', () => {
    for (const bad of [undefined, null, '0', Number.NaN]) {
      const tile = sniperWinRateTile(bad, 0, 0, 0)
      expect(tile.value).toBe('—')
      expect(tile.sub).toBe('못 읽음')
    }
  })

  it('승률만 못 받은 회에는 승·패만 적고 숫자를 지어내지 않는다', () => {
    const tile = sniperWinRateTile(4, undefined, 3, 1)
    expect(tile.value).toBe('—')
    expect(tile.sub).toBe('승 3 / 패 1')
  })

  it('승·패 칸이 없으면 그 자리도 0 으로 메우지 않는다', () => {
    expect(sniperWinRateTile(4, 75, undefined, undefined).sub).toBe('승 — / 패 —')
  })

  it('「최근 거래」 머리와 같은 잣대를 쓴다 — 한쪽만 숫자를 적는 일이 없다', () => {
    const cases: Array<[unknown, unknown]> = [[0, 0], [4, 75], [undefined, 75], [4, Number.NaN]]
    for (const [total, rate] of cases) {
      const headed = sniperWinRateText(total, rate) !== null
      const tiled = sniperWinRateTile(total, rate, 0, 0).value !== '—'
      expect(tiled).toBe(headed)
    }
  })
})
