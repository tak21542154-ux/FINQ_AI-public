import { describe, it, expect } from 'vitest'
import { coinDonutGroups, COIN_TABLE_SPLIT_NOTE, type CoinDonutRow } from './coinDonutGroups'
import { COIN_PALETTE } from '../components/trading/AssetAllocationChart'

// 조각 ㋿¹¹⁰ — 코인별 도넛의 **조각(비중·금액) 자체**가 통화를 섞던 것.
describe('coinDonutGroups', () => {
  it('통화가 하나면 묶음도 하나이고 비중·정렬·색이 종전과 같다', () => {
    const gs = coinDonutGroups(
      [
        { assetClass: 'crypto', symbol: 'BTC', value: 7_500_000, pnl: 100_000 },
        { assetClass: 'crypto', symbol: 'ETH', value: 2_500_000, pnl: -50_000 },
      ],
      COIN_PALETTE,
    )
    expect(gs).toHaveLength(1)
    expect(gs[0].currency).toBe('KRW')
    expect(gs[0].total).toBe(10_000_000)
    expect(gs[0].slices.map((s) => [s.key, s.pct])).toEqual([
      ['BTC', 75],
      ['ETH', 25],
    ])
    // 색은 큰 순서대로 팔레트 순환 — 종전 `coinDonut` 과 같은 규칙이다.
    expect(gs[0].slices.map((s) => s.color)).toEqual([COIN_PALETTE[0], COIN_PALETTE[1]])
    expect(gs[0].slices[0].pnl).toBe(100_000)
  })

  it('★업비트(원)와 바이낸스(USDT) 보유를 1:1 로 더해 비중을 내지 않는다★', () => {
    // 종전: 1,000만원 + $10,000 을 더한 10,010,000 으로 나눠 원화 BTC 가 99.9% 였다.
    const gs = coinDonutGroups(
      [
        { assetClass: 'crypto', symbol: 'BTC', value: 10_000_000, pnl: 0 },
        { assetClass: 'futures', symbol: 'BTC', value: 10_000, pnl: 0 },
      ],
      COIN_PALETTE,
    )
    expect(gs.map((g) => g.currency)).toEqual(['KRW', 'USD'])
    expect(gs[0].slices[0].pct).toBe(100)
    expect(gs[0].total).toBe(10_000_000)
    expect(gs[1].slices[0].pct).toBe(100)
    expect(gs[1].total).toBe(10_000)
  })

  it('같은 통화 안의 거래소 둘은 심볼로 합친다 — 통화가 다르면 합치지 않는다', () => {
    // `spot`(글로벌 현물)·`futures`(글로벌 선물)는 둘 다 달러 정산이라 한 도넛이다.
    const gs = coinDonutGroups(
      [
        { assetClass: 'spot', symbol: 'ETH', value: 3_000, pnl: 100 },
        { assetClass: 'futures', symbol: 'ETH', value: 1_000, pnl: -40 },
        { assetClass: 'crypto', symbol: 'ETH', value: 500_000, pnl: 0 },
      ],
      COIN_PALETTE,
    )
    const usd = gs.find((g) => g.currency === 'USD')!
    expect(usd.slices).toHaveLength(1)
    expect(usd.slices[0].value).toBe(4_000)
    expect(usd.slices[0].pnl).toBe(60)
    expect(usd.slices[0].pct).toBe(100)
    // 원화 ETH 는 달러 ETH 에 섞이지 않는다 — 환율을 지어내야 합칠 수 있는 값이다(§178).
    expect(gs.find((g) => g.currency === 'KRW')!.slices[0].value).toBe(500_000)
  })

  it('평가금액이 0 이하이거나 숫자가 아닌 보유는 종전처럼 뺀다', () => {
    const rows: CoinDonutRow[] = [
      { assetClass: 'crypto', symbol: 'BTC', value: 1_000_000, pnl: 0 },
      { assetClass: 'crypto', symbol: 'DOGE', value: 0, pnl: 0 },
      { assetClass: 'crypto', symbol: 'XRP', value: Number.NaN, pnl: 0 },
    ]
    const gs = coinDonutGroups(rows, COIN_PALETTE)
    expect(gs[0].slices.map((s) => s.key)).toEqual(['BTC'])
  })

  it('손익이 숫자가 아니면 0 으로 본다 — 조각을 통째로 지우지 않는다', () => {
    const gs = coinDonutGroups(
      [{ assetClass: 'crypto', symbol: 'BTC', value: 1_000_000, pnl: Number.NaN }],
      COIN_PALETTE,
    )
    expect(gs[0].slices[0].value).toBe(1_000_000)
    expect(gs[0].slices[0].pnl).toBe(0)
  })

  it('그릴 것이 없으면 빈 배열 — 없는 도넛을 만들지 않는다', () => {
    expect(coinDonutGroups([], COIN_PALETTE)).toEqual([])
    expect(
      coinDonutGroups([{ assetClass: 'crypto', symbol: 'BTC', value: 0, pnl: 0 }], COIN_PALETTE),
    ).toEqual([])
  })
})

describe("'보유 코인 상세' 표를 갈라 적은 사유 (조각 ㋿¹¹¹)", () => {
  it('같은 코인이 두 행으로 나오는 이유를 말한다 — 중복으로 읽히지 않게', () => {
    expect(COIN_TABLE_SPLIT_NOTE).toContain('통화가 달라')
    expect(COIN_TABLE_SPLIT_NOTE).toContain('한 행씩')
  })

  it('환율로 합치지 않는다는 것을 밝힌다 — 폴백 상수로 잰 비중을 참인 척하지 않는다', () => {
    expect(COIN_TABLE_SPLIT_NOTE).toContain('환율로 합치지 않습니다')
  })

  it('★표에는 비중 열이 없다★ 도넛 각주와 달리 비중(%)을 설명하지 않는다', () => {
    expect(COIN_TABLE_SPLIT_NOTE).not.toContain('비중')
  })

  it('통화가 둘일 때만 쓰이는 문장 — 묶음 수는 상위가 센다(여기 두 통화 묶음이 실제로 나온다)', () => {
    const gs = coinDonutGroups(
      [
        { assetClass: 'crypto', symbol: 'BTC', value: 5_000_000, pnl: 0 },
        { assetClass: 'spot', symbol: 'BTC', value: 4_000, pnl: 0 },
      ],
      COIN_PALETTE,
    )
    expect(gs.map((g) => g.currency)).toEqual(['KRW', 'USD'])
    expect(gs[0].slices[0].value).toBe(5_000_000)
    expect(gs[1].slices[0].value).toBe(4_000)
  })
})
