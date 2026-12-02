import { describe, it, expect } from 'vitest'
import { coinPctQty, coinHoldPctQty, COIN_QTY_STEP } from './coinPctQty'
import { COIN_FEE_LABEL, COIN_FEE_RATE, coinBuyTotal, coinTradeFee } from './coinTradeFee'

const base = { budget: 1_000_000, pct: 25, price: 110_997_000, hasStock: true, quote: 'KRW' }

describe('coinPctQty', () => {
  //  조각 ㋿¹⁹⁵ᶠ′³ᵇ — 종전 기대값은 `0.01000000`(수수료 0원 가정)이었다.
  //  같은 화면이 그 아래에서 「수수료 (0.05%)」를 더 얹어 보여 주므로 그 수량은
  //  잔고를 넘긴다 — 거래소가 「잔액 부족」으로 되돌리던 수다.
  it('잔고·현재가가 있으면 8자리 수량을 낸다 — 수수료를 뺀 뒤다', () => {
    const r = coinPctQty({ ...base, budget: 1_000_000, pct: 100, price: 100_000_000 })
    expect(r).toEqual({ kind: 'ok', qty: '0.00999500' })
  })

  it('★[100%] 가 채운 수량은 수수료까지 내도 잔고를 넘지 않는다★', () => {
    const budget = 1_000_000
    const price = 100_000_000
    const r = coinPctQty({ ...base, budget, pct: 100, price })
    if (r.kind !== 'ok') throw new Error('unreachable')
    expect(coinBuyTotal(parseFloat(r.qty), price)).toBeLessThanOrEqual(budget)
  })

  it('[50%] 는 잔고의 절반 안에서 수수료도 낸다', () => {
    const budget = 1_000_000
    const price = 100_000_000
    const r = coinPctQty({ ...base, budget, pct: 50, price })
    if (r.kind !== 'ok') throw new Error('unreachable')
    expect(coinBuyTotal(parseFloat(r.qty), price)).toBeLessThanOrEqual(budget / 2)
  })

  it('★수량을 반올림해 올리지 않는다 — 8자리에서 버린다★', () => {
    //  수수료를 뺀 연속값이 0.0099950024… 라 반올림하면 0.00999500 을 넘는다.
    const r = coinPctQty({ ...base, budget: 1_000_000, pct: 100, price: 100_000_000 })
    if (r.kind !== 'ok') throw new Error('unreachable')
    expect(parseFloat(r.qty)).toBeLessThanOrEqual(1_000_000 / (100_000_000 * 1.0005))
  })

  it('종전에 조용히 빠져나가던 자리 — 현재가가 0 이면 사유를 낸다', () => {
    const r = coinPctQty({ ...base, price: 0 })
    expect(r.kind).toBe('notice')
    if (r.kind === 'notice') expect(r.note).toContain('지정가 칸에 가격을 입력하면')
  })

  it('종목을 안 골랐으면 현재가 사유가 아니라 종목 사유를 낸다', () => {
    const r = coinPctQty({ ...base, hasStock: false, price: 0 })
    expect(r).toEqual({ kind: 'notice', note: '종목을 먼저 선택해 주세요.' })
  })

  it('잔고를 못 받았으면(버튼이 뜬 경우를 방어) 잔고 사유를 낸다', () => {
    expect(coinPctQty({ ...base, budget: null }).kind).toBe('notice')
    expect(coinPctQty({ ...base, budget: 0 }).kind).toBe('notice')
  })

  it('수량이 표시 단위 미만이면 0 을 채우지 않고 사유를 낸다', () => {
    // 잔고 1 KRW 의 10% 를 1억짜리 코인에 → 1e-9
    const r = coinPctQty({ ...base, budget: 1, pct: 10, price: 100_000_000 })
    expect(r.kind).toBe('notice')
    if (r.kind === 'notice') expect(r.note).toContain('0.00000001 미만')
  })

  it('딱 표시 단위면 계산한다 — 막는 쪽으로 틀리지 않는다', () => {
    //  조각 ㋿¹⁹⁵ᶠ′³ᵇ — 잔고가 수수료까지 딱 덮으면 최소 수량은 계산된다.
    //  (종전 값 `budget: 1` 은 수수료 0원 가정이었다.)
    const price = 1 / COIN_QTY_STEP
    const r = coinPctQty({ ...base, budget: 1 * 1.0005, pct: 100, price })
    expect(r).toEqual({ kind: 'ok', qty: '0.00000001' })
  })

  it('★수수료 때문에 한 틱이 모자라는 회는 그렇게 말한다 — 사유를 뭉개지 않는다★', () => {
    //  잔고 1 KRW 로 1 KRW 짜리 최소 수량을 사려면 수수료 0.0005 가 모자란다.
    const r = coinPctQty({ ...base, budget: 1, pct: 100, price: 1 / COIN_QTY_STEP })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toContain('수수료(0.05%)')
    //  수수료와 무관하게 애초에 턱없이 모자란 회는 종전 문장 그대로다.
    const far = coinPctQty({ ...base, budget: 1, pct: 10, price: 100_000_000 })
    if (far.kind !== 'notice') throw new Error('unreachable')
    expect(far.note).toContain('0.00000001 미만')
    expect(far.note).not.toContain('수수료')
  })

  it('글로벌(USDT) 잔고도 통화를 그대로 문구에 쓴다', () => {
    const r = coinPctQty({ ...base, budget: 0.000000001, pct: 10, price: 90_000, quote: 'USDT' })
    expect(r.kind).toBe('notice')
    if (r.kind === 'notice') expect(r.note).toContain('USDT')
  })

  it('현재가가 NaN 이어도 수량을 지어내지 않는다', () => {
    expect(coinPctQty({ ...base, price: Number.NaN }).kind).toBe('notice')
  })
})

//  조각 ㋿¹⁹³ — 매도 % 는 보유 수량의 몇 % 다(가격으로 나누지 않는다).
describe('coinHoldPctQty — 매도는 보유 수량이 기준이다', () => {
  it('보유 0.5 BTC 의 100% 는 0.5 BTC 다 — 금액을 가격으로 나누지 않는다', () => {
    expect(coinHoldPctQty({ held: 0.5, pct: 100, symbol: 'BTC' })).toEqual({
      kind: 'ok', qty: '0.50000000',
    })
  })

  it('25% 도 수량 기준이다', () => {
    expect(coinHoldPctQty({ held: 0.5, pct: 25, symbol: 'BTC' })).toEqual({
      kind: 'ok', qty: '0.12500000',
    })
  })

  it('★보유보다 많이 넣지 않는다 — 8자리에서 버린다(반올림 금지)★', () => {
    //  toFixed(8) 은 반올림이라 0.000000005 가 0.00000001(보유 초과)로 올라간다.
    expect(coinHoldPctQty({ held: 5e-9, pct: 100, symbol: 'BTC' }).kind).toBe('notice')
    //  8자리 아래 자리는 버림 — 보유를 넘기지 않는다.
    const r = coinHoldPctQty({ held: 0.123456789, pct: 100, symbol: 'BTC' })
    expect(r).toEqual({ kind: 'ok', qty: '0.12345678' })
  })

  it('0.00000001 미만이면 수량을 지어내지 않고 사유를 낸다', () => {
    const r = coinHoldPctQty({ held: 0.00000005, pct: 10, symbol: 'BTC' })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toContain('0.00000001 미만')
  })

  it('보유가 없으면 그렇게 말한다', () => {
    const r = coinHoldPctQty({ held: 0, pct: 100, symbol: 'ETH' })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toContain('ETH 보유 수량이 없어')
  })
})
