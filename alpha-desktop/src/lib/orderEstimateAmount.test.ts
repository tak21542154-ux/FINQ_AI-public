import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  orderEstimateAmount,
  MARKET_ESTIMATE_NO_QUOTE_NOTE,
  MARKET_ESTIMATE_NO_QTY_NOTE,
  MARKET_ESTIMATE_LIVE_NOTE,
  MARKET_ESTIMATE_DAILY_NOTE,
} from './orderEstimateAmount'

describe('orderEstimateAmount — 지정가 갈래는 종전 그대로다', () => {
  // 종전 식 그대로: (parseFloat(price) || 0) * (parseInt(qty) || 0)
  const before = (price: number, qty: number) => (price || 0) * (qty || 0)

  it('친 가격 × 수량이다 — 그 수가 실제로 주문에 실린다', () => {
    const r = orderEstimateAmount({ price: 70_000, qty: 10, isMarket: false })
    expect(r.amount).toBe(before(70_000, 10))
    expect(r.amount).toBe(700_000)
  })

  it('가격 칸이 비어도 종전처럼 0 이다 — 칸이 바로 위에 보이므로 말을 덧대지 않는다', () => {
    const r = orderEstimateAmount({ price: 0, qty: 10, isMarket: false })
    expect(r.amount).toBe(0)
    expect(r.note).toBeNull()
  })

  it('현재가가 있어도 지정가는 그것을 곱하지 않는다', () => {
    const r = orderEstimateAmount({ price: 70_000, qty: 10, isMarket: false, quote: 99_999 })
    expect(r.amount).toBe(700_000)
  })

  it('지정가에는 어떤 회에도 말이 붙지 않는다', () => {
    for (const price of [0, 1, 70_000]) {
      for (const qty of [0, 1, 10]) {
        expect(orderEstimateAmount({ price, qty, isMarket: false }).note).toBeNull()
      }
    }
  })
})

describe('orderEstimateAmount — 시장가는 친 숫자를 곱하지 않는다', () => {
  it('곱하는 값은 현재가다 — 친 숫자(낡은 지정가·씨앗값)는 주문에 안 실린다', () => {
    const r = orderEstimateAmount({ price: 55_000, qty: 10, isMarket: true, quote: 70_000 })
    expect(r.amount).toBe(700_000)
    expect(r.note).toBe(MARKET_ESTIMATE_LIVE_NOTE)
  })

  it('현재가를 못 받으면 0원을 지어내지 않고 줄을 안 낸다', () => {
    const r = orderEstimateAmount({ price: 55_000, qty: 10, isMarket: true, quote: null })
    expect(r.amount).toBeNull()
    expect(r.note).toBe(MARKET_ESTIMATE_NO_QUOTE_NOTE)
  })

  it('0·음수·NaN 현재가는 «아직 못 쟀다» 다 — 0 으로 치지 않는다', () => {
    for (const q of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
      const r = orderEstimateAmount({ price: 55_000, qty: 10, isMarket: true, quote: q as number })
      expect(r.amount).toBeNull()
      expect(r.note).toBe(MARKET_ESTIMATE_NO_QUOTE_NOTE)
    }
  })

  it('수량을 안 정했으면 금액이 아니라 수량을 말한다', () => {
    const r = orderEstimateAmount({ price: 0, qty: 0, isMarket: true, quote: 70_000 })
    expect(r.amount).toBeNull()
    expect(r.note).toBe(MARKET_ESTIMATE_NO_QTY_NOTE)
  })

  it('곱한 값이 일봉 종가면 「현재가 기준」이라고 말하지 않는다(§178)', () => {
    const r = orderEstimateAmount({ price: 0, qty: 10, isMarket: true, quote: 70_000, quoteDelayed: true })
    expect(r.amount).toBe(700_000)
    expect(r.note).toBe(MARKET_ESTIMATE_DAILY_NOTE)
    expect(r.note).toContain('일봉 종가')
    expect(r.note).not.toContain('현재가 기준')
  })

  it('실시간 회의 말과 지연 회의 말은 서로 다른 문장이다', () => {
    expect(MARKET_ESTIMATE_LIVE_NOTE).not.toBe(MARKET_ESTIMATE_DAILY_NOTE)
    expect(MARKET_ESTIMATE_LIVE_NOTE).toContain('현재가 기준')
  })
})

describe('문구를 새로 짓지 않았다 — 폰 `orderConfirmAmounts` 글자 그대로다', () => {
  // ★이 시험이 빨개지면★ 두 기기가 같은 사실을 다른 말로 하기 시작한 것이다.
  // 문장을 한쪽만 고치지 말고 양쪽을 같이 고쳐라.
  const phone = readFileSync(
    resolve(__dirname, '../../../alpha-mobile/src/lib/orderConfirmAmounts.ts'),
    'utf-8',
  )
  for (const [name, text] of [
    ['현재가 미수신', MARKET_ESTIMATE_NO_QUOTE_NOTE],
    ['수량 미정', MARKET_ESTIMATE_NO_QTY_NOTE],
    ['실시간 예상', MARKET_ESTIMATE_LIVE_NOTE],
    ['일봉 종가 예상', MARKET_ESTIMATE_DAILY_NOTE],
  ] as const) {
    it(`${name} 문장이 폰 소스에 그대로 있다`, () => {
      expect(phone).toContain(text)
    })
  }
})

describe('화면 배선 — 시장가 상자가 판정을 실제로 쓴다', () => {
  const panel = readFileSync(
    resolve(__dirname, '../components/trading/OrderPanel.tsx'),
    'utf-8',
  )

  it('주문유형을 보고 판정을 부른다 — 종전처럼 친 숫자만 곱하지 않는다', () => {
    expect(panel).toContain('orderEstimateAmount({')
    expect(panel).toContain("isMarket: orderType !== 'limit'")
    expect(panel).toContain('quote: selectedStock?.price ?? null')
  })

  it('곱할 값이 없는 회에는 금액·수수료 줄을 안 그린다', () => {
    expect(panel).toContain('estimate.amount !== null && (<>')
  })

  it('사유 한 줄을 그리는 자리가 있다', () => {
    expect(panel).toContain('{estimate.note}')
  })

  it('종전 식(친 숫자만 곱하기)이 화면에 남아 있지 않다', () => {
    expect(panel).not.toContain('const estAmount = (parseFloat(price) || 0)')
  })
})

// ── 코인 주문패널도 같은 판정을 쓴다(조각 ᵈʳᵛ-ᵉˢᵗᵐᵏᵗ ⑵) ────────────────────────
//  앞 회차가 「같은 병이 의심되지만 곱할 현재가를 먼저 갈라야 한다」고 남긴 그 자리다.
//  갈라 보니 같은 병이었고(`CoinOrderPanel.tsx:284` 가 주문유형을 안 봤다), 곱할
//  현재가는 이 패널이 이미 쓰는 `fallbackPrice`(= `coinHeadFallbackPrice`)였다.
describe('orderEstimateAmount — 코인 갈래(수량이 소수 · 통화가 USDT 일 수 있다)', () => {
  it('시장가는 소수 수량에도 현재가를 곱한다 — 코인 수량은 정수가 아니다', () => {
    const r = orderEstimateAmount({ price: 0, qty: 0.0025, isMarket: true, quote: 110_997_000 })
    expect(r.amount).toBeCloseTo(277_492.5, 6)
    expect(r.note).toBe(MARKET_ESTIMATE_LIVE_NOTE)
  })

  it('현재가를 못 받은 회(머리 시세 미수신·종목/통화 불일치 → 0)에는 금액이 없다', () => {
    const r = orderEstimateAmount({ price: 0, qty: 0.0025, isMarket: true, quote: null })
    expect(r.amount).toBeNull()
    expect(r.note).toBe(MARKET_ESTIMATE_NO_QUOTE_NOTE)
  })

  it('수량을 아직 안 정한 회에는 금액이 아니라 수량을 말한다', () => {
    const r = orderEstimateAmount({ price: 0, qty: 0, isMarket: true, quote: 110_997_000 })
    expect(r.amount).toBeNull()
    expect(r.note).toBe(MARKET_ESTIMATE_NO_QTY_NOTE)
  })

  it('코인 지정가는 한 글자도 안 바뀐다 — 친 값 × 소수 수량, 말 0줄', () => {
    const r = orderEstimateAmount({ price: 110_000_000, qty: 0.0025, isMarket: false, quote: 1 })
    expect(r.amount).toBe(110_000_000 * 0.0025)
    expect(r.note).toBeNull()
  })
})

describe('화면 배선 — 코인 시장가 상자가 판정을 실제로 쓴다', () => {
  const panel = readFileSync(
    resolve(__dirname, '../components/trading/CoinOrderPanel.tsx'),
    'utf-8',
  )

  it('주문유형을 보고 판정을 부른다', () => {
    expect(panel).toContain('orderEstimateAmount({')
    expect(panel).toContain("isMarket: orderType !== 'limit'")
  })

  it('곱하는 값은 머리 시세의 문(`fallbackPrice`)이다 — 코인에서 `selectedStock.price` 는 영영 0 이다', () => {
    expect(panel).toContain('quote: fallbackPrice || null')
    expect(panel).not.toContain('quote: selectedStock?.price')
  })

  it('일봉 갈래는 안 넘긴다 — 코인 머리 시세는 실시간 공개 티커다(§178)', () => {
    expect(panel).not.toContain('quoteDelayed:')
  })

  it('곱할 값이 없는 회에는 금액·수수료 줄을 안 그린다', () => {
    expect(panel).toContain('estimate.amount !== null && (<>')
  })

  it('사유 한 줄을 그리는 자리가 있다', () => {
    expect(panel).toContain('{estimate.note}')
  })

  it('종전 식(친 숫자만 곱하기)이 화면에 남아 있지 않다', () => {
    expect(panel).not.toContain('const estAmount = (parseFloat(price) || 0) * (parseFloat(qty) || 0)')
  })

  it('시장가에서 그 친 숫자가 주문에 실리지 않는다는 전제가 그대로다', () => {
    expect(panel).toContain("price: orderType === 'limit' ? p : undefined")
  })
})
