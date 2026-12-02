import { describe, it, expect } from 'vitest'
import {
  coinAdviceHoldings, coinAdviceTotal, splitCoinBucketsBySymbol,
  stockAdviceHoldings, splitStockBucketBySymbol,
} from './adviceCoinBasis'
import type { CoinDonutRow } from './coinDonutGroups'
import type { AdviceHoldingRow, StockPositionRow } from './adviceCoinBasis'

const row = (p: Partial<CoinDonutRow>): CoinDonutRow => ({
  assetClass: 'crypto',
  symbol: 'BTC',
  value: 100,
  pnl: 0,
  ...p,
}) as CoinDonutRow

describe('coinAdviceHoldings — 거래소 코인 보유 → 조언 페이로드(조각 ㋿¹¹⁹)', () => {
  it('실을 것이 없으면 빈 배열이다 — 없는 보유를 지어내지 않는다', () => {
    expect(coinAdviceHoldings([])).toEqual([])
    expect(coinAdviceTotal([])).toBe(0)
  })

  it('평가금액이 0 이하인 줄은 도넛과 같이 뺀다', () => {
    expect(coinAdviceHoldings([row({ value: 0 }), row({ symbol: 'ETH', value: -1 })])).toEqual([])
  })

  it('심볼 단위로 싣는다 — 자산군 한 덩어리로 뭉치지 않는다(백엔드가 종목 HHI 를 센다)', () => {
    const out = coinAdviceHoldings([
      row({ symbol: 'BTC', value: 900 }),
      row({ symbol: 'ETH', value: 100 }),
    ])
    expect(out.map((h) => h.name)).toEqual(['BTC', 'ETH'])
    expect(out.every((h) => h.asset_class === 'crypto')).toBe(true)
  })

  it('같은 자산군·같은 심볼은 합친다(인스턴스가 둘이어도 한 줄)', () => {
    const out = coinAdviceHoldings([
      row({ symbol: 'BTC', value: 100, pnl: 10 }),
      row({ symbol: 'BTC', value: 300, pnl: 30 }),
    ])
    expect(out).toHaveLength(1)
    expect(out[0].value).toBe(400)
  })

  it('★같은 심볼이라도 자산군이 다르면 가르지 않는다★ 통화가 달라 합치면 백엔드가 못 가른다', () => {
    const out = coinAdviceHoldings([
      row({ assetClass: 'crypto', symbol: 'BTC', value: 1_000_000 }),
      row({ assetClass: 'futures', symbol: 'BTC', value: 1_000 }),
    ])
    expect(out).toHaveLength(2)
    expect(out.map((h) => h.asset_class).sort()).toEqual(['crypto', 'futures'])
  })

  it('자산군을 그대로 실어 보낸다 — 백엔드 detect_currency 가 통화를 가르는 유일한 근거다', () => {
    const out = coinAdviceHoldings([row({ assetClass: 'spot', symbol: 'SOL', value: 500 })])
    expect(out[0].asset_class).toBe('spot')
  })

  it('큰 순으로 정렬한다', () => {
    const out = coinAdviceHoldings([
      row({ symbol: 'XRP', value: 10 }),
      row({ symbol: 'BTC', value: 900 }),
      row({ symbol: 'ETH', value: 90 }),
    ])
    expect(out.map((h) => h.name)).toEqual(['BTC', 'ETH', 'XRP'])
  })

  it('손익률 산식이 자산군 경로와 같다 — 평가손익 ÷ (평가액 − 평가손익)', () => {
    const out = coinAdviceHoldings([row({ value: 110, pnl: 10 })])
    expect(out[0].pnl_pct).toBeCloseTo(10, 6)
  })

  it('매수가를 몰라 손익이 0 이면 손익률도 0 이다 — 수익을 지어내지 않는다', () => {
    expect(coinAdviceHoldings([row({ value: 500, pnl: 0 })])[0].pnl_pct).toBe(0)
  })

  it('평가손익이 평가액과 같아 원금이 0 이어도 NaN 을 내지 않는다', () => {
    const out = coinAdviceHoldings([row({ value: 100, pnl: 100 })])
    expect(Number.isFinite(out[0].pnl_pct)).toBe(true)
  })

  it('값이 숫자가 아니면 뺀다(NaN 이 total 을 통째로 삼키지 않는다)', () => {
    const out = coinAdviceHoldings([row({ value: Number.NaN }), row({ symbol: 'ETH', value: 50 })])
    expect(out).toHaveLength(1)
    expect(coinAdviceTotal(out)).toBe(50)
  })

  it('손익이 숫자가 아니면 0 으로 본다 — 그 줄만 손익률이 0 이고 나머지는 종전대로다', () => {
    const out = coinAdviceHoldings([row({ value: 100, pnl: Number.NaN })])
    expect(out[0].pnl_pct).toBe(0)
  })

  it('total 은 실은 줄의 합이다 — 백엔드는 이 값을 «0 보다 큰가» 판정에만 쓴다', () => {
    const out = coinAdviceHoldings([row({ value: 100 }), row({ symbol: 'ETH', value: 25 })])
    expect(coinAdviceTotal(out)).toBe(125)
  })
})

/** 백엔드 `_symbol_concentration` 과 **같은 산식**(비중 제곱합). 값이 아니라 판정을 못박는다. */
const hhi = (vals: number[]) => {
  const t = vals.reduce((a, v) => a + v, 0)
  return vals.reduce((a, v) => a + ((v / t) * 100) ** 2, 0)
}

describe('splitCoinBucketsBySymbol — 자산군 줄을 심볼 줄로 편다 (조각 ㋿¹²⁰)', () => {
  const ac = (p: Partial<AdviceHoldingRow>): AdviceHoldingRow => ({
    name: '코인',
    asset_class: 'crypto',
    value: 1000,
    pnl_pct: 0,
    ...p,
  })

  it('코인만 쓰는 고객이 «유효 투자처 1곳» 으로 판정되던 것이 사라진다', () => {
    const out = splitCoinBucketsBySymbol(
      [ac({ value: 1000 })],
      [
        row({ symbol: 'BTC', value: 30 }),
        row({ symbol: 'ETH', value: 30 }),
        row({ symbol: 'SOL', value: 40 }),
      ],
    )
    expect(out.map((h) => h.name)).toEqual(['SOL', 'BTC', 'ETH'])
    // 종전에는 「코인 100%」한 줄이라 HHI 10,000(=1곳) 이었다. 판정선은 2,500.
    expect(hhi([1000])).toBe(10000)
    expect(hhi(out.map((h) => h.value))).toBeCloseTo(3400, 6)
  })

  it('금액 총합은 한 푼도 안 바뀐다 — 자산군 사이 비중이 틀어지면 안 된다', () => {
    const out = splitCoinBucketsBySymbol(
      [ac({ value: 1000 }), ac({ name: '국내주식', asset_class: 'kr_stock', value: 4000 })],
      // 잔고 합(120)이 스냅샷 평가금액(1,000)과 다르다 — 다른 경로로 도착하기 때문이다.
      [row({ symbol: 'BTC', value: 90 }), row({ symbol: 'ETH', value: 30 })],
    )
    expect(out.reduce((a, h) => a + h.value, 0)).toBeCloseTo(5000, 6)
    expect(out.filter((h) => h.asset_class === 'crypto').reduce((a, h) => a + h.value, 0)).toBeCloseTo(1000, 6)
  })

  it('종목 목록이 없는 자산군은 종전 그대로다 — 국내주식은 한 글자도 안 바뀐다', () => {
    const kr = ac({ name: '국내주식', asset_class: 'kr_stock', value: 4000, pnl_pct: 3 })
    expect(splitCoinBucketsBySymbol([kr], [row({ symbol: 'BTC', value: 90 })])).toEqual([kr])
  })

  it('업비트 BTC(원)와 바이낸스 BTC(USDT)는 자산군이 달라 각자의 줄로 간다', () => {
    const out = splitCoinBucketsBySymbol(
      [ac({ value: 1000 }), ac({ name: '선물', asset_class: 'futures', value: 500 })],
      [
        row({ assetClass: 'crypto', symbol: 'BTC', value: 10 }),
        row({ assetClass: 'futures', symbol: 'BTC', value: 10 }),
      ],
    )
    expect(out).toHaveLength(2)
    expect(out.map((h) => [h.asset_class, h.value])).toEqual([
      ['crypto', 1000],
      ['futures', 500],
    ])
  })

  it('잔고가 아직 하나도 안 읽혔으면 종전 페이로드 그대로 나간다', () => {
    const before = [ac({ value: 1000 })]
    expect(splitCoinBucketsBySymbol(before, [])).toEqual(before)
    expect(splitCoinBucketsBySymbol(before, [row({ value: 0 })])).toEqual(before)
  })

  it('손익률은 배율에 안 흔들린다 — 잔고가 잰 값 그대로 물려준다', () => {
    const out = splitCoinBucketsBySymbol(
      [ac({ value: 1000, pnl_pct: 99 })],
      [row({ symbol: 'BTC', value: 120, pnl: 20 })],
    )
    expect(out[0].value).toBeCloseTo(1000, 6)
    expect(out[0].pnl_pct).toBeCloseTo(20, 6)
  })
})

const pos = (p: Partial<StockPositionRow>): StockPositionRow => ({
  name: '삼성전자',
  quantity: 10,
  currentPrice: 70_000,
  profit: 0,
  ...p,
})

const acStock = (p: Partial<AdviceHoldingRow>): AdviceHoldingRow => ({
  name: '국내주식',
  asset_class: 'stock',
  value: 1000,
  pnl_pct: 0,
  ...p,
})

describe('stockAdviceHoldings — 브리지 보유종목 → 조언 페이로드 줄(조각 ㋿¹²¹)', () => {
  it('실을 것이 없으면 빈 배열이다 — 없는 보유를 지어내지 않는다', () => {
    expect(stockAdviceHoldings([])).toEqual([])
  })

  it('평가금액이 실려 오면 그 값을, 없으면 수량×현재가를 쓴다', () => {
    const out = stockAdviceHoldings([
      pos({ name: '삼성전자', evalAmount: 1_234_000 }),
      pos({ name: 'SK하이닉스', quantity: 3, currentPrice: 100_000 }),
    ])
    expect(out.map((h) => [h.name, h.value])).toEqual([
      ['삼성전자', 1_234_000],
      ['SK하이닉스', 300_000],
    ])
    expect(out.every((h) => h.asset_class === 'stock')).toBe(true)
  })

  it('평가금액이 0 이하인 줄은 뺀다', () => {
    expect(stockAdviceHoldings([pos({ quantity: 0, currentPrice: 0 })])).toEqual([])
  })

  it('같은 종목이 여러 줄로 오면 합친다', () => {
    const out = stockAdviceHoldings([
      pos({ evalAmount: 100, profit: 10 }),
      pos({ evalAmount: 300, profit: 30 }),
    ])
    expect(out).toHaveLength(1)
    expect(out[0].value).toBe(400)
    expect(out[0].pnl_pct).toBeCloseTo(40 / 360 * 100, 6)
  })
})

describe('splitStockBucketBySymbol — 「국내주식」 한 줄이 HHI 10,000 을 내던 것(조각 ㋿¹²¹)', () => {
  it('20종목 균등 보유가 자산군 한 줄 대신 20줄로 나간다 — 합계는 한 푼도 안 변한다', () => {
    const positions = Array.from({ length: 20 }, (_, i) =>
      pos({ name: `종목${i}`, evalAmount: 500_000 }),
    )
    const out = splitStockBucketBySymbol([acStock({ value: 20_000_000 })], positions)
    expect(out).toHaveLength(20)
    expect(out.reduce((a, h) => a + h.value, 0)).toBeCloseTo(20_000_000, 6)
    expect(out.every((h) => h.asset_class === 'stock')).toBe(true)
    // 참값 확인 — HHI 는 비중(bp)의 제곱합이다. 20종목 균등이면 500 이다(종전 10,000).
    const total = out.reduce((a, h) => a + h.value, 0)
    const hhi = out.reduce((a, h) => a + ((h.value / total) * 100) ** 2, 0)
    expect(hhi).toBeCloseTo(500, 6)
  })

  it('브리지 잔고 합이 스냅샷과 달라도 자산군 줄의 금액을 지킨다 — 비율만 옮긴다', () => {
    const out = splitStockBucketBySymbol(
      [acStock({ value: 1_000_000 })],
      [pos({ name: 'A', evalAmount: 30 }), pos({ name: 'B', evalAmount: 70 })],
    )
    expect(out.map((h) => h.value)).toEqual([700_000, 300_000])
  })

  it('국내주식이 아닌 줄은 한 글자도 안 건드린다', () => {
    const before = [
      acStock({ value: 1000 }),
      { name: '해외주식', asset_class: 'us_stock', value: 500, pnl_pct: 3 },
    ]
    const out = splitStockBucketBySymbol(before, [pos({ name: 'A', evalAmount: 10 })])
    expect(out).toHaveLength(2)
    expect(out[1]).toEqual(before[1])
  })

  it('브리지가 아직 아무것도 안 줬으면 종전 페이로드 그대로 나간다', () => {
    const before = [acStock({ value: 1000 })]
    expect(splitStockBucketBySymbol(before, [])).toEqual(before)
    expect(splitStockBucketBySymbol(before, [pos({ quantity: 0, currentPrice: 0 })])).toEqual(before)
  })

  it('코인·국내주식을 같이 편 뒤에도 자산군 사이 비중은 그대로다', () => {
    const before = [acStock({ value: 6000 }), { name: '코인(KR)', asset_class: 'crypto', value: 4000, pnl_pct: 0 }]
    const out = splitStockBucketBySymbol(
      splitCoinBucketsBySymbol(before, [
        row({ symbol: 'BTC', value: 50 }),
        row({ symbol: 'ETH', value: 50 }),
      ]),
      [pos({ name: 'A', evalAmount: 1 }), pos({ name: 'B', evalAmount: 1 })],
    )
    const sum = (ac: string) => out.filter((h) => h.asset_class === ac).reduce((a, h) => a + h.value, 0)
    expect(sum('stock')).toBeCloseTo(6000, 6)
    expect(sum('crypto')).toBeCloseTo(4000, 6)
    expect(out).toHaveLength(4)
  })
})

describe('splitStockBucketBySymbol — 계좌가 둘 이상일 때 보이는 몫만 편다(조각 ㋿¹²²)', () => {
  it('키움 몫만 종목으로 펴고 못 보는 계좌 몫은 자산군 한 줄로 남는다', () => {
    // 자산군 줄 1,000만원 = 키움 600만 + 다른 증권사 400만 → share 0.6
    const out = splitStockBucketBySymbol(
      [acStock({ value: 10_000_000 })],
      [pos({ name: '삼성전자', evalAmount: 3 }), pos({ name: 'SK하이닉스', evalAmount: 1 })],
      0.6,
    )
    expect(out.map((h) => h.name)).toEqual(['삼성전자', 'SK하이닉스', '국내주식'])
    expect(out.map((h) => h.value)).toEqual([4_500_000, 1_500_000, 4_000_000])
    expect(out.every((h) => h.asset_class === 'stock')).toBe(true)
  })

  it('금액 합은 자산군 줄의 값 그대로다 — 한 푼도 안 새고 안 는다', () => {
    const out = splitStockBucketBySymbol(
      [acStock({ value: 7_777_777 })],
      [pos({ name: 'A', evalAmount: 1 }), pos({ name: 'B', evalAmount: 2 })],
      0.37,
    )
    expect(out.reduce((a, h) => a + h.value, 0)).toBeCloseTo(7_777_777, 6)
  })

  it('20종목을 나눠 든 고객의 집중도가 실제로 내려간다 — 종전은 HHI 10,000 이었다', () => {
    const positions = Array.from({ length: 20 }, (_, i) => pos({ name: `종목${i}`, evalAmount: 100 }))
    // 키움이 자산군 줄의 80% 인 고객. 남는 20% 는 종전 그대로 한 덩어리다.
    const out = splitStockBucketBySymbol([acStock({ value: 10_000 })], positions, 0.8)
    const total = out.reduce((a, h) => a + h.value, 0)
    const hhi = out.reduce((a, h) => a + ((h.value / total) * 100) ** 2, 0)
    // 20종목 각 4% + 나머지 20% 한 줄 → 20*16 + 400 = 720. 종전 10,000 에서 내려간다.
    expect(hhi).toBeCloseTo(720, 6)
    expect(hhi).toBeLessThan(10_000)
  })

  it('보이는 몫이 없거나 값이 이상하면 종전 페이로드 그대로다 — 지어내지 않는다', () => {
    const before = [acStock({ value: 1000 })]
    const positions = [pos({ name: 'A', evalAmount: 10 })]
    expect(splitStockBucketBySymbol(before, positions, 0)).toEqual(before)
    expect(splitStockBucketBySymbol(before, positions, -1)).toEqual(before)
    expect(splitStockBucketBySymbol(before, positions, NaN)).toEqual(before)
  })

  it('share 를 안 넘기거나 1 이면 조각 ㋿¹²¹ 과 한 글자도 같다', () => {
    const before = [acStock({ value: 1000 })]
    const positions = [pos({ name: 'A', evalAmount: 3 }), pos({ name: 'B', evalAmount: 1 })]
    expect(splitStockBucketBySymbol(before, positions, 1)).toEqual(
      splitStockBucketBySymbol(before, positions),
    )
    expect(splitStockBucketBySymbol(before, positions, 1).map((h) => h.value)).toEqual([750, 250])
  })

  it('국내주식이 아닌 줄은 몫을 나눠도 한 글자도 안 건드린다', () => {
    const other = { name: '코인(KR)', asset_class: 'crypto', value: 500, pnl_pct: 3 }
    const out = splitStockBucketBySymbol(
      [acStock({ value: 1000 }), other],
      [pos({ name: 'A', evalAmount: 10 })],
      0.5,
    )
    expect(out.filter((h) => h.asset_class === 'crypto')).toEqual([other])
  })

  it('못 보는 계좌 줄의 손익률은 자산군 줄의 값 그대로다 — 없는 수를 만들지 않는다', () => {
    const out = splitStockBucketBySymbol(
      [acStock({ value: 1000, pnl_pct: 12.5 })],
      [pos({ name: 'A', evalAmount: 10, profit: 0 })],
      0.5,
    )
    const rest = out.find((h) => h.name === '국내주식')
    expect(rest?.pnl_pct).toBe(12.5)
  })
})
