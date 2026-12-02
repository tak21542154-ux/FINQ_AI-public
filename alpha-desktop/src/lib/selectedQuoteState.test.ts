import { describe, it, expect } from 'vitest'
import {
  selectedQuoteState,
  NO_STOCK_NOTE,
  NO_QUOTE_NOTE_STOCK,
  NO_QUOTE_NOTE_COIN,
  NO_QUOTE_NOTE_US_STOCK,
} from './selectedQuoteState'

describe('selectedQuoteState', () => {
  it('종목을 안 골랐으면 숫자를 안 내고 무엇을 하라고 말한다', () => {
    const s = selectedQuoteState(null, { isCoin: false })
    expect(s.kind).toBe('none')
    expect(s.showQuote).toBe(false)
    expect(s.note).toBe(NO_STOCK_NOTE)
  })

  it('undefined 도 미선택으로 본다', () => {
    expect(selectedQuoteState(undefined, { isCoin: true }).kind).toBe('none')
  })

  // ★이 회차가 고친 결함★ 종목 선택 네 경로가 모두 price:0 을 박아 넣는다.
  // 예전 화면은 그 0 을 가격·등락·거래량·등락률 신호 배지로 그렸다(§178).
  it('골랐지만 시세가 0 이면 숫자를 안 낸다 — 주식', () => {
    const s = selectedQuoteState({ price: 0 }, { isCoin: false })
    expect(s.kind).toBe('no_quote')
    expect(s.showQuote).toBe(false)
    expect(s.note).toBe(NO_QUOTE_NOTE_STOCK)
  })

  it('골랐지만 시세가 0 이면 코인은 호가창을 가리킨다 — 없는 연결을 확인하라고 하지 않는다', () => {
    const s = selectedQuoteState({ price: 0 }, { isCoin: true })
    expect(s.kind).toBe('no_quote')
    expect(s.note).toBe(NO_QUOTE_NOTE_COIN)
  })

  it('NaN 가격도 시세 미수신으로 본다', () => {
    expect(selectedQuoteState({ price: NaN }, { isCoin: false }).showQuote).toBe(false)
  })

  it('음수 가격은 체결가가 아니다 — 숫자를 안 낸다', () => {
    expect(selectedQuoteState({ price: -1 }, { isCoin: false }).showQuote).toBe(false)
  })

  // ★막는 쪽으로 틀리지 않는다★ 값이 있으면 어떤 경우에도 숨기지 않는다.
  it('국내주식 시세가 들어오면 그대로 낸다', () => {
    const s = selectedQuoteState({ price: 187800 }, { isCoin: false })
    expect(s.kind).toBe('ready')
    expect(s.showQuote).toBe(true)
    expect(s.note).toBeNull()
  })

  it('가장 싼 코인(BTT 0.0004)도 0 이 아니라 시세다 — 숨기지 않는다', () => {
    const s = selectedQuoteState({ price: 0.000401 }, { isCoin: true })
    expect(s.kind).toBe('ready')
    expect(s.showQuote).toBe(true)
  })

  it('코인 실측 시세(BTC 110,997,000)도 ready 다', () => {
    expect(selectedQuoteState({ price: 110997000 }, { isCoin: true }).showQuote).toBe(true)
  })

  it('값이 있으면 note 는 없다 — 사유 줄이 시세 옆에 같이 뜨지 않는다', () => {
    expect(selectedQuoteState({ price: 1 }, { isCoin: false }).note).toBeNull()
    expect(selectedQuoteState({ price: 1 }, { isCoin: true }).note).toBeNull()
  })

  it('네 문구가 서로 다르다 — 고객이 상태를 구분할 수 있어야 한다', () => {
    const notes = new Set([
      NO_STOCK_NOTE,
      NO_QUOTE_NOTE_STOCK,
      NO_QUOTE_NOTE_COIN,
      NO_QUOTE_NOTE_US_STOCK,
    ])
    expect(notes.size).toBe(4)
  })

  // ★이 회차가 고친 결함(조각 ㋿¹⁴⁸′)★ 직전 조각이 해외주식 검색을 열어 준 뒤로
  // 미국 종목을 고를 수 있게 됐는데, 고르자마자 읽는 줄이 국내용 안내였다.
  // 키움 브리지는 국내(KRX) 경로라 그 조치는 해도 안 풀린다(§178).
  describe('해외주식 갈래', () => {
    it('시세 미수신이면 국내용 키움 브리지 안내를 내지 않는다', () => {
      const s = selectedQuoteState({ price: 0 }, { isCoin: false, isUsStock: true })
      expect(s.kind).toBe('no_quote')
      expect(s.showQuote).toBe(false)
      expect(s.note).toBe(NO_QUOTE_NOTE_US_STOCK)
      expect(s.note).not.toBe(NO_QUOTE_NOTE_STOCK)
    })

    it('없는 조치를 시키지 않는다 — 문구가 「확인해주세요」로 끝나지 않는다', () => {
      expect(NO_QUOTE_NOTE_US_STOCK).not.toContain('확인해주세요')
    })

    it('시세가 들어오면 국내와 똑같이 그대로 낸다 — 막는 쪽으로 틀리지 않는다', () => {
      const s = selectedQuoteState({ price: 185.32 }, { isCoin: false, isUsStock: true })
      expect(s.kind).toBe('ready')
      expect(s.showQuote).toBe(true)
      expect(s.note).toBeNull()
    })

    it('종목 미선택 문구는 자산군과 무관하게 한 벌이다', () => {
      expect(selectedQuoteState(null, { isCoin: false, isUsStock: true }).note).toBe(NO_STOCK_NOTE)
    })
  })

  // ★종전 화면이 한 글자도 안 바뀌는 것을 못박는다★
  describe('국내주식·코인은 그대로다', () => {
    it('isUsStock 을 안 넘기면 국내주식은 종전 문구 그대로', () => {
      expect(selectedQuoteState({ price: 0 }, { isCoin: false }).note).toBe(NO_QUOTE_NOTE_STOCK)
    })

    it('isUsStock:false 도 종전 문구 그대로', () => {
      expect(selectedQuoteState({ price: 0 }, { isCoin: false, isUsStock: false }).note)
        .toBe(NO_QUOTE_NOTE_STOCK)
    })

    it('코인이면 isUsStock 이 켜져 있어도 코인 문구다 — 코인 화면은 안 바뀐다', () => {
      expect(selectedQuoteState({ price: 0 }, { isCoin: true, isUsStock: true }).note)
        .toBe(NO_QUOTE_NOTE_COIN)
    })
  })
})
