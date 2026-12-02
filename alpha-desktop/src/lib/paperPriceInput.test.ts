import { describe, expect, it } from 'vitest'
import {
  paperBookPick,
  paperMainBookPick,
  paperPriceFractionDigits,
  paperPriceInputStep,
  paperPriceInputValue,
} from './paperPriceInput'

describe('paperPriceInputValue — 수정 전에 막히던 자리', () => {
  it('글로벌 현물의 1달러 미만 종목이 "0" 으로 채워지지 않는다', () => {
    // 종전: String(Math.round(0.15234)) === '0' → 「지정가 주문에는 주문 가격이 필요합니다.」
    expect(Math.round(0.15234)).toBe(0)
    expect(paperPriceInputValue(0.15234, 'spot')).toBe('0.15234')
    expect(paperPriceInputValue(0.15234, 'futures')).toBe('0.15234')
  })

  it('업비트 KRW 의 소액 코인도 "0" 이 되지 않는다', () => {
    // BTT 0.000401 — 호가단위 0.000001 을 덮는 7자리.
    expect(paperPriceInputValue(0.000401, 'crypto')).toBe('0.000401')
  })

  it('해외주식이 0.73달러 위로 올라가지 않는다', () => {
    expect(paperPriceInputValue(310.73, 'us_stock')).toBe('310.73')
  })
})

describe('paperPriceInputValue — 입력칸에 넣을 수 있는 형태', () => {
  it('천단위 쉼표를 넣지 않는다', () => {
    // <input type="number"> 는 '110,997,000' 을 값으로 받지 못한다.
    expect(paperPriceInputValue(110_997_000, 'crypto')).toBe('110997000')
    expect(paperPriceInputValue(82_150.5, 'spot')).toBe('82150.5')
  })

  it('없는 자리를 채우지 않는다 — 꼬리 0 이 붙지 않는다', () => {
    expect(paperPriceInputValue(80_250, 'spot')).toBe('80250')
    expect(paperPriceInputValue(4.5, 'crypto')).toBe('4.5')
  })

  it('parseFloat 로 되읽으면 같은 값이다', () => {
    for (const v of [0.000401, 0.15234, 4.5, 310.73, 82_150.5]) {
      expect(parseFloat(paperPriceInputValue(v, 'spot'))).toBeCloseTo(v, 8)
    }
  })
})

describe('paperPriceInputValue — 채울 값이 없을 때', () => {
  it('없는 값을 지어내지 않는다', () => {
    for (const v of [null, undefined, NaN, Infinity, 0, -1]) {
      expect(paperPriceInputValue(v as number | null | undefined, 'spot')).toBe('')
    }
  })

  it('자릿수 상한 아래의 극소가는 받은 값을 그대로 낸다 — 0 으로 지우지 않는다', () => {
    expect(Number(paperPriceInputValue(1e-9, 'spot'))).toBe(1e-9)
    expect(Number(paperPriceInputValue(1e-9, 'crypto'))).toBe(1e-9)
  })
})

describe('자산군별 자릿수·step', () => {
  it('국내주식은 소수 호가가 없다', () => {
    expect(paperPriceFractionDigits(74_800, 'kr_stock')).toBe(0)
    expect(paperPriceInputValue(74_812.4, 'kr_stock')).toBe('74812')
    expect(paperPriceInputStep('kr_stock')).toBe(1)
  })

  it('국내주식 말고는 step 이 소수를 막지 않는다', () => {
    for (const m of ['crypto', 'us_stock', 'spot', 'futures'] as const) {
      expect(paperPriceInputStep(m)).toBe('any')
    }
  })

  it('KRW 코인은 업비트 호가단위표, USD 는 유효숫자 6자리표를 쓴다', () => {
    expect(paperPriceFractionDigits(82_150.5, 'crypto')).toBe(0)   // KRW tick 1,000
    expect(paperPriceFractionDigits(82_150.5, 'spot')).toBe(2)     // USDT tick 0.01
  })
})

describe('paperBookPick — 호가 행을 눌렀을 때', () => {
  it('그 호가를 주문가로 넣는다 — 자릿수는 자동채움과 같은 한 벌이다', () => {
    expect(paperBookPick(310.73, 'us_stock')).toEqual({ price: '310.73', orderType: '지정가' })
    expect(paperBookPick(0.000401, 'crypto')).toEqual({ price: '0.000401', orderType: '지정가' })
    expect(paperBookPick(74_800, 'kr_stock')).toEqual({ price: '74800', orderType: '지정가' })
  })

  it('시장가로 두지 않는다 — 가격칸이 disabled 라 클릭이 아무 일도 안 한 것처럼 보인다', () => {
    // 시장가는 price 를 아예 보내지 않는다(PaperTradingPanel 의 submit) — 누른 호가가 조용히 사라진다.
    expect(paperBookPick(0.15234, 'spot')?.orderType).toBe('지정가')
  })

  it('쓸 수 없는 값이면 null — 있던 주문가를 빈칸으로 지우지 않는다', () => {
    for (const v of [null, undefined, NaN, Infinity, 0, -1]) {
      expect(paperBookPick(v as number | null | undefined, 'spot')).toBeNull()
    }
  })

  it('국내주식 호가는 소수를 만들지 않는다', () => {
    expect(paperBookPick(74_812.4, 'kr_stock')?.price).toBe('74812')
  })
})

describe('paperMainBookPick — 좌측 호가창의 호가 행을 눌렀을 때', () => {
  it('국내주식이면 받는다 — 모의투자 중에도 누른 호가가 주문가로 들어간다', () => {
    // 종전에는 `strategyEntryPrice` 를 읽는 곳이 StrategyForm 하나뿐이라, 모의투자 모드
    // (주문 열이 통째로 PaperTradingPanel 인 상태)에서는 눌러도 아무 일도 없었다.
    expect(paperMainBookPick(74_800, 'kr_stock')).toEqual({ price: '74800', orderType: '지정가' })
  })

  it('자산군이 어긋나면 받지 않는다 — 다른 종목의 값이 주문가로 들어가면 안 된다', () => {
    // kr_stock 이 아닐 때 주문판은 자기 종목 선택기를 쓴다(usesOwnPicker) — 좌측 호가창이
    // 보고 있는 종목과 다르다.
    for (const m of ['us_stock', 'crypto', 'spot', 'futures'] as const) {
      expect(paperMainBookPick(74_800, m)).toBeNull()
    }
  })

  it('쓸 수 없는 값이면 null — 있던 주문가를 빈칸으로 지우지 않는다', () => {
    for (const v of [null, undefined, NaN, Infinity, 0, -1]) {
      expect(paperMainBookPick(v as number | null | undefined, 'kr_stock')).toBeNull()
    }
  })

  it('판정을 새로 만들지 않았다 — 받는 갈래는 paperBookPick 과 한 글자도 다르지 않다', () => {
    expect(paperMainBookPick(74_812.4, 'kr_stock')).toEqual(paperBookPick(74_812.4, 'kr_stock'))
  })
})
