import { describe, it, expect } from 'vitest'
import { coinPctBudget, type CoinPctBudgetInput } from './coinPctBudget'

//  기본값 — 국내 코인(업비트) · 매수 · 매매가능 조회 성공.
const base: CoinPctBudgetInput = {
  side: 'buy',
  assetClass: 'crypto',
  canAsk: true,
  availState: 'ok',
  avail: 1_000_000,
  availNote: null,
  totalAsset: 10_000_000,
}

describe('coinPctBudget — 매수는 매매가능이 기준이다', () => {
  it('국내 코인 매수: 총평가(10,000,000)가 아니라 매매가능(1,000,000)을 기준으로 준다', () => {
    const r = coinPctBudget(base)
    expect(r).toEqual({ kind: 'ok', budget: 1_000_000, caption: '매매가능 1,000,000 KRW 기준' })
  })

  it('글로벌 거래소 매수: USDT 소수 2자리로 캡션을 적고 환율을 곱하지 않는다', () => {
    const r = coinPctBudget({ ...base, assetClass: 'futures', avail: 1234.56, totalAsset: 9999 })
    expect(r).toEqual({ kind: 'ok', budget: 1234.56, caption: '매매가능 1,234.56 USDT 기준' })
  })
})

describe('coinPctBudget — 매매가능을 모르면 총평가로 갈아타지 않는다', () => {
  it('조회 중이면 수량을 만들지 않고 그렇게 말한다', () => {
    const r = coinPctBudget({ ...base, availState: 'loading', avail: null })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toBe('매매가능 잔고를 아직 조회하는 중입니다. 잠시 후 다시 눌러 주세요.')
    //  숫자를 적지 않는다 — 총평가를 매매가능인 척 보이게 하는 자리다.
    expect(r.caption).toBe('매매가능 잔고 기준')
    expect(r.caption).not.toContain('10,000,000')
  })

  it('미연결이면 무엇을 해야 하는지까지 말한다', () => {
    const r = coinPctBudget({ ...base, availState: 'disconnected', avail: null })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toBe(
      '매매가능 잔고를 받지 못했습니다 — 인스턴스가 서버에 연결되어 있지 않습니다. 연결한 뒤 다시 눌러 주세요.',
    )
  })

  it('조회 실패면 그 줄이 이미 그리는 사유 문장을 그대로 잇는다(새 어휘 0개)', () => {
    const note = '거래소 API 키가 아직 등록되지 않았습니다.'
    const r = coinPctBudget({ ...base, availState: 'error', avail: null, availNote: note })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toBe(`매매가능 잔고를 받지 못해 주문 수량을 계산할 수 없습니다. ${note}`)
  })

  it('사유조차 없으면 없는 사유를 지어내지 않는다', () => {
    const r = coinPctBudget({ ...base, availState: 'error', avail: null, availNote: null })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toBe('매매가능 잔고를 받지 못해 주문 수량을 계산할 수 없습니다.')
  })
})

describe("coinPctBudget — '못 받았다' 와 '읽어 보니 0' 은 다르다", () => {
  it('매매가능 0원은 「아직 불러오지 못했습니다」가 아니라 0원이라고 말한다', () => {
    const r = coinPctBudget({ ...base, avail: 0 })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toContain('매매가능 잔고가 0 KRW 라')
    expect(r.note).toContain('미체결 주문을 취소하면')
    expect(r.note).not.toContain('불러오지 못했습니다')
  })
})

describe('coinPctBudget — 안 건드린 갈래는 종전 글자 그대로다', () => {
  it('매매가능을 물을 수 없는 자산군은 매수여도 종전 그대로다', () => {
    const r = coinPctBudget({ ...base, canAsk: false, availState: 'idle', avail: null })
    expect(r).toEqual({ kind: 'ok', budget: 10_000_000, caption: '잔고 10,000,000 KRW 기준' })
  })

  it('★선물 매도(=숏 진입)는 보유 수량과 무관하다 — 종전 글자 그대로★', () => {
    const r = coinPctBudget({
      ...base, side: 'sell', assetClass: 'futures', totalAsset: 9999.25,
      holdings: [], code: 'BTC/USDT:USDT',
    })
    expect(r).toEqual({ kind: 'ok', budget: 9999.25, caption: '잔고 9,999.25 USDT 기준' })
  })
})

//  조각 ㋿¹⁹³ — 매도의 기준은 금액이 아니라 보유 수량이다.
const sell: CoinPctBudgetInput = {
  ...base,
  side: 'sell',
  holdings: [{ currency: 'BTC', balance: 0.5 }, { currency: 'ETH', balance: 3 }],
  code: 'KRW-BTC',
}

describe('coinPctBudget — 매도는 보유 수량이 기준이다', () => {
  it('국내 코인 매도: 총평가가 아니라 보유 0.5 BTC 를 기준으로 준다', () => {
    expect(coinPctBudget(sell)).toEqual({
      kind: 'qty', held: 0.5, symbol: 'BTC', caption: '보유 0.5 BTC 기준', basisLabel: '보유',
    })
  })

  it('글로벌 현물 매도도 같은 판정이다 — 종목코드 모양만 다르다', () => {
    const r = coinPctBudget({ ...sell, assetClass: 'spot', code: 'BTCUSDT' })
    expect(r).toEqual({
      kind: 'qty', held: 0.5, symbol: 'BTC', caption: '보유 0.5 BTC 기준', basisLabel: '보유',
    })
  })

  it('선택한 종목만 센다 — 다른 코인 보유를 끌어오지 않는다', () => {
    const r = coinPctBudget({ ...sell, code: 'KRW-ETH' })
    expect(r).toEqual({
      kind: 'qty', held: 3, symbol: 'ETH', caption: '보유 3 ETH 기준', basisLabel: '보유',
    })
  })
})

describe('coinPctBudget — 보유를 모르면 총평가로 갈아타지 않는다', () => {
  it('조회 중이면 수량을 만들지 않고 그렇게 말한다', () => {
    const r = coinPctBudget({ ...sell, availState: 'loading', holdings: null })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toContain('보유 수량을 아직 조회하는 중입니다')
    expect(r.caption).toBe('보유 BTC 기준')   // 값을 모르면 수량을 안 적는다
  })

  it('미연결이면 연결하라고 말한다', () => {
    const r = coinPctBudget({ ...sell, availState: 'disconnected', holdings: null })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toContain('서버에 연결되어 있지 않습니다')
  })

  it('실패 사유를 얻었으면 매매가능 줄이 쓰는 그 문장을 그대로 잇는다', () => {
    const note = '거래소 API 키가 등록되어 있지 않습니다.'
    const r = coinPctBudget({ ...sell, availState: 'error', holdings: null, availNote: note })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toBe(`보유 수량을 받지 못해 주문 수량을 계산할 수 없습니다. ${note}`)
  })

  it('종목을 안 골랐으면 어느 코인을 파는지 모른다고 말한다', () => {
    const r = coinPctBudget({ ...sell, code: null })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toBe('종목을 먼저 선택해 주세요.')
  })

  it("★'못 받았다' 와 '안 들고 있다' 를 가른다★", () => {
    const r = coinPctBudget({ ...sell, holdings: [] })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    expect(r.note).toContain('BTC 보유 수량이 0 이라')
    expect(r.note).not.toContain('받지 못해')
  })
})

//  조각 ㋿¹⁹³′ᵃ³ — 보유가 곧 팔 수 있는 양은 아니다. 미체결 매도에 묶인 수량은 못 넣는다.
describe('coinPctBudget — 매도 기준은 묶인 수량을 뺀 매도가능이다', () => {
  it('묶인 수량이 왔으면 보유(0.5)가 아니라 매도가능(0.2)을 기준으로 준다', () => {
    const r = coinPctBudget({
      ...sell,
      holdings: [{ currency: 'BTC', balance: 0.5, available: 0.2 }],
    })
    expect(r).toEqual({
      kind: 'qty', held: 0.2, symbol: 'BTC',
      caption: '매도가능 0.2 BTC 기준', basisLabel: '매도가능',
    })
  })

  it('★안 왔으면 종전 그대로 보유가 기준이다 — 0 으로 넘겨짚지 않는다★', () => {
    //  거래소가 묶인 수량을 안 주는 계좌다. 0 으로 대신하면 팔 수 있는 코인을 못 판다.
    const r = coinPctBudget({ ...sell, holdings: [{ currency: 'BTC', balance: 0.5 }] })
    expect(r).toEqual({
      kind: 'qty', held: 0.5, symbol: 'BTC', caption: '보유 0.5 BTC 기준', basisLabel: '보유',
    })
  })

  it('서버가 보유보다 큰 매도가능을 줘도 보유를 넘지 않는다', () => {
    const r = coinPctBudget({
      ...sell,
      holdings: [{ currency: 'BTC', balance: 0.5, available: 9 }],
    })
    expect(r.kind).toBe('qty')
    if (r.kind !== 'qty') throw new Error('unreachable')
    expect(r.held).toBe(0.5)
  })

  it("★§178 — 전부 묶인 계좌에 '보유 0' 이라고 말하지 않는다★", () => {
    const r = coinPctBudget({
      ...sell,
      holdings: [{ currency: 'BTC', balance: 0.5, available: 0 }],
    })
    expect(r.kind).toBe('notice')
    if (r.kind !== 'notice') throw new Error('unreachable')
    //  들고는 있다 — 지금 못 팔 뿐이다. 보유 수량을 그대로 밝힌다.
    expect(r.note).toContain('보유 0.5')
    expect(r.note).toContain('매도할 수 있는 수량이 0')
    expect(r.note).not.toContain('보유 수량이 0 이라')
    expect(r.caption).toBe('매도가능 0 BTC 기준')
  })

  it('한 행이라도 묶인 수량을 못 세면 그 코인은 종전대로 보유 기준이다', () => {
    //  일부만 더하면 보유보다 작은 수량이 '매도가능' 이라는 이름으로 찍힌다.
    const r = coinPctBudget({
      ...sell,
      holdings: [
        { currency: 'BTC', balance: 0.3, available: 0.1 },
        { currency: 'BTC', balance: 0.2 },
      ],
    })
    expect(r).toEqual({
      kind: 'qty', held: 0.5, symbol: 'BTC', caption: '보유 0.5 BTC 기준', basisLabel: '보유',
    })
  })
})
