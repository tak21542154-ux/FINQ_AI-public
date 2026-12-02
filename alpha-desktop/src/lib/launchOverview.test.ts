import { describe, it, expect } from 'vitest'
import {
  instancePnlView,
  anyPnlSynced,
  launchOverviewCounts,
  todayPnlAggregate,
  totalPnlAggregate,
  totalPnlSyncedRows,
  totalPnlPctByCurrency,
  DONUT_PNL_MIXED_NOTE,
  PNL_UNSYNCED_NOTE,
  pnlWonOf,
  launchOverviewEmptyView,
} from './launchOverview'
import { instanceListEmptyView } from './instanceListEmptyState'
import { sumByCurrency, profitPartsText, profitPartsTone } from './instanceBarSummary'
import type { TradingInstance } from '../types'

function inst(over: Partial<TradingInstance> = {}): TradingInstance {
  return {
    id: 'inst_1',
    name: '키움 실계좌',
    brokerType: 'kiwoom',
    brokerName: '키움증권',
    accountNo: '1234',
    isMock: false,
    status: 'running',
    totalAsset: 0,
    todayProfit: 0,
    todayProfitRate: 0,
    runningStrategies: 0,
    createdAt: '2026-08-28T00:00:00Z',
    ...over,
  }
}

describe('instancePnlView', () => {
  it('스냅샷 전 0 은 값이 아니다 — +0 을 만들지 않는다', () => {
    expect(instancePnlView(inst())).toEqual({ kind: 'unsynced' })
  })

  it('스냅샷으로 받은 0 은 진짜 0 이다 — 보합으로 보여 준다', () => {
    expect(instancePnlView(inst({ todayProfit: 0, pnlSynced: true }))).toEqual({
      kind: 'value',
      profit: 0,
      up: true,
    })
  })

  it('플래그보다 데이터가 우선 — 값이 있으면 숨기지 않는다', () => {
    expect(instancePnlView(inst({ todayProfit: -12345 }))).toEqual({
      kind: 'value',
      profit: -12345,
      up: false,
    })
  })

  it('받은 값이 이익이면 up', () => {
    expect(instancePnlView(inst({ todayProfit: 5000, pnlSynced: true }))).toEqual({
      kind: 'value',
      profit: 5000,
      up: true,
    })
  })
})

describe('anyPnlSynced', () => {
  it('전부 미수신이면 false', () => {
    expect(anyPnlSynced([inst(), inst({ id: 'inst_2' })])).toBe(false)
  })

  it('하나라도 받았으면 true', () => {
    expect(anyPnlSynced([inst(), inst({ id: 'inst_2', pnlSynced: true })])).toBe(true)
  })

  it('빈 목록은 false', () => {
    expect(anyPnlSynced([])).toBe(false)
  })
})

describe('launchOverviewCounts', () => {
  it('가동중만 running 으로 센다', () => {
    const rows = [
      inst({ id: 'a', status: 'running' }),
      inst({ id: 'b', status: 'stopped' }),
      inst({ id: 'c', status: 'running' }),
    ]
    expect(launchOverviewCounts(rows)).toEqual({ total: 3, running: 2 })
  })

  it('전략 수는 아예 세지 않는다 — 채우는 곳이 없어 늘 0 이기 때문', () => {
    const counts = launchOverviewCounts([inst({ runningStrategies: 0 })])
    expect(counts).not.toHaveProperty('strategies')
  })
})

describe('todayPnlAggregate — 통합 대시보드 오늘 수익 타일', () => {
  it('인스턴스가 없으면 none', () => {
    expect(todayPnlAggregate([])).toEqual({ kind: 'none' })
  })

  it('한 건도 못 받았으면 숫자를 내지 않는다(unsynced)', () => {
    expect(
      todayPnlAggregate([
        { todayProfit: 0, asset: 1_000_000 },
        { todayProfit: 0, pnlSynced: false, asset: 500_000 },
      ]),
    ).toEqual({ kind: 'unsynced', total: 2 })
  })

  it('전부 받았으면 합산과 비율을 낸다', () => {
    expect(
      todayPnlAggregate([
        { todayProfit: 30_000, pnlSynced: true, asset: 1_000_000 },
        { todayProfit: -10_000, pnlSynced: true, asset: 1_000_000 },
      ]),
    ).toEqual({ kind: 'ready', profit: 20_000, rate: 1 })
  })

  it('일부만 받았으면 받은 것만 합산하고 몇 개 기준인지 밝힌다', () => {
    // 못 받은 인스턴스의 자산(9,000,000)이 분모에 섞이면 1% 가 0.1% 로 작아진다.
    expect(
      todayPnlAggregate([
        { todayProfit: 10_000, pnlSynced: true, asset: 1_000_000 },
        { todayProfit: 0, pnlSynced: false, asset: 9_000_000 },
      ]),
    ).toEqual({ kind: 'partial', profit: 10_000, rate: 1, syncedCount: 1, total: 2 })
  })

  it('★플래그보다 데이터가 우선★ pnlSynced 가 없어도 손익 값이 있으면 센다', () => {
    const r = todayPnlAggregate([{ todayProfit: 5_000, asset: 100_000 }])
    expect(r.kind).toBe('ready')
  })

  it('평가금액을 아직 못 읽었으면 비율을 지어내지 않는다(rate=null)', () => {
    expect(todayPnlAggregate([{ todayProfit: 7_000, pnlSynced: true, asset: 0 }])).toEqual({
      kind: 'ready',
      profit: 7_000,
      rate: null,
    })
  })
})

describe('totalPnlAggregate — 통합 대시보드 "총 수익률" 타일', () => {
  it('인스턴스가 없으면 none', () => {
    expect(totalPnlAggregate([])).toEqual({ kind: 'none' })
  })

  it('스냅샷 전(전 인스턴스 rate 0 · pnlSynced 미설정)에는 +0.00% 를 찍지 않는다', () => {
    expect(
      totalPnlAggregate([
        { todayProfit: 0, todayProfitRate: 0, asset: 5_000_000 },
        { todayProfit: 0, todayProfitRate: 0, asset: 3_000_000 },
      ]),
    ).toEqual({ kind: 'unsynced', total: 2 })
  })

  it('전부 받으면 ready — 종전과 같은 수치(원금 역산)', () => {
    // 평가액 1,100,000 · 수익률 +10% → 원금 1,000,000 · 평가손익 +100,000
    const r = totalPnlAggregate([
      { todayProfit: 100_000, todayProfitRate: 10, pnlSynced: true, asset: 1_100_000 },
    ])
    expect(r.kind).toBe('ready')
    if (r.kind !== 'ready') return
    expect(Math.round(r.pnl)).toBe(100_000)
    expect(r.rate).toBeCloseTo(10, 6)
  })

  it('★못 받은 계좌를 rate 0 으로 섞지 않는다★ 분모가 커져 수익률이 작아지던 일', () => {
    const rows = [
      { todayProfit: 100_000, todayProfitRate: 10, pnlSynced: true, asset: 1_100_000 },
      { todayProfit: 0, todayProfitRate: 0, asset: 9_000_000 },
    ]
    const r = totalPnlAggregate(rows)
    expect(r.kind).toBe('partial')
    if (r.kind !== 'partial') return
    expect(r.syncedCount).toBe(1)
    expect(r.total).toBe(2)
    // 받은 계좌만의 원금(1,000,000)이 분모다 → +10%.
    expect(r.rate).toBeCloseTo(10, 6)
    // 종전 화면(못 받은 계좌를 0 으로 섞음)은 원금 10,000,000 이라 +1% 로 찍혔다.
    expect(r.rate).not.toBeCloseTo(1, 6)
  })

  it('★플래그보다 데이터가 우선★ pnlSynced 가 없어도 수익률이 0 이 아니면 센다', () => {
    const r = totalPnlAggregate([
      { todayProfit: 0, todayProfitRate: -2.5, asset: 975_000 },
    ])
    expect(r.kind).toBe('ready')
    if (r.kind !== 'ready') return
    expect(r.pnl).toBeLessThan(0)
  })

  it('평가금액을 아직 못 읽어 원금이 0 이면 비율을 지어내지 않는다(rate=null)', () => {
    expect(totalPnlAggregate([{ todayProfit: 3_000, todayProfitRate: 0, pnlSynced: true, asset: 0 }])).toEqual({
      kind: 'ready',
      pnl: 0,
      rate: null,
    })
  })
})

describe('★통화가 다른 계좌의 평가손익을 한 숫자로 더하지 않는다★ (조각 ㋿¹⁷ᵃ²ʳ)', () => {
  // 통합 대시보드 「총 수익률」 타일이 쓰는 그대로의 조합 —
  // `totalPnlSyncedRows`(합산 대상) → `pnlWonOf`(금액) → `sumByCurrency`(통화별 소계).
  const rows = [
    // 키움 국내주식: 평가 11,000,000원 · +10% → 평가손익 +1,000,000원
    { todayProfit: 0, todayProfitRate: 10, pnlSynced: true, asset: 11_000_000, assetClass: 'kr_stock' },
    // 바이낸스 선물: 평가 $1,100 · +10% → 평가손익 +$100
    { todayProfit: 0, todayProfitRate: 10, pnlSynced: true, asset: 1_100, assetClass: 'futures' },
  ]
  const parts = () => sumByCurrency(totalPnlSyncedRows(rows), (r) => pnlWonOf(r.asset || 0, r.todayProfitRate || 0))

  it('합산 대상은 totalPnlAggregate 와 같은 집합이다 — 필터가 갈라지면 큰 줄과 작은 줄이 다른 계좌를 말한다', () => {
    const notSynced = { todayProfit: 0, todayProfitRate: 0, asset: 9_000_000, assetClass: 'kr_stock' }
    const r = totalPnlAggregate([...rows, notSynced])
    expect(r.kind).toBe('partial')
    if (r.kind !== 'partial') return
    expect(totalPnlSyncedRows([...rows, notSynced]).length).toBe(r.syncedCount)
  })

  it('통화별로 나뉜다 — 달러 평가손익이 원화에 더해지지 않는다', () => {
    const p = parts()
    expect(p.map((x) => x.currency)).toEqual(['KRW', 'USD'])
    expect(Math.round(p[0].value)).toBe(1_000_000)
    expect(Math.round(p[1].value)).toBe(100)
    // 종전 화면은 이 둘을 그냥 더해 `+1,000,100 원` 을 찍었다(달러가 원으로 읽혔다).
    expect(profitPartsText(p)).toBe('+1,000,000원 · +$100.00')
  })

  it('원화 계좌만 쓰면 단위 한 글자만 달라진다(+1,000,000원)', () => {
    const only = [rows[0]]
    const p = sumByCurrency(totalPnlSyncedRows(only), (r) => pnlWonOf(r.asset || 0, r.todayProfitRate || 0))
    expect(p.length).toBe(1)
    expect(profitPartsText(p)).toBe('+1,000,000원')
    expect(profitPartsTone(p)).toBe('up')
  })

  it('원은 잃고 달러는 번 날의 색은 한쪽으로 칠하지 않는다(mixed)', () => {
    const mixed = [
      { todayProfit: 0, todayProfitRate: -10, pnlSynced: true, asset: 9_000_000, assetClass: 'kr_stock' },
      { todayProfit: 0, todayProfitRate: 10, pnlSynced: true, asset: 1_100, assetClass: 'futures' },
    ]
    const p = sumByCurrency(totalPnlSyncedRows(mixed), (r) => pnlWonOf(r.asset || 0, r.todayProfitRate || 0))
    expect(profitPartsTone(p)).toBe('mixed')
    // 종전 색 규칙(합계 부호)이라면 -1,000,000 + 100 < 0 이라 빨강 하나로 칠했다.
    expect(p[0].value).toBeLessThan(0)
    expect(p[1].value).toBeGreaterThan(0)
  })
})

// ── 조각 ㋿⁹⁴ — '오늘의 매매 시작' 창의 빈 자리 ────────────────────────────
describe('launchOverviewEmptyView', () => {
  it('목록을 아직 못 읽었으면 「없습니다」라고 하지 않는다', () => {
    const v = launchOverviewEmptyView({ count: 0, loaded: false })
    expect(v.kind).toBe('unloaded')
    expect(v.text).not.toContain('없습니다')
  })

  it('못 읽음 문장은 통합 대시보드 목록 빈 자리와 한 글자도 다르지 않다', () => {
    expect(launchOverviewEmptyView({ count: 0, loaded: false }).text).toBe(
      instanceListEmptyView({ count: 0, loaded: false }).text,
    )
  })

  it('loaded 를 안 넘기면(=아직 모름) 못 읽음으로 본다', () => {
    expect(launchOverviewEmptyView({ count: 0 }).kind).toBe('unloaded')
  })

  it('읽었고 정말 없으면 이 창의 종전 문장을 그대로 쓴다 — 대시보드의 「우측 상단」 문구가 아니다', () => {
    const v = launchOverviewEmptyView({ count: 0, loaded: true })
    expect(v.kind).toBe('empty')
    expect(v.text).toBe('아직 등록된 인스턴스가 없습니다. 증권사/거래소를 연결하면 여기에 표시됩니다.')
    expect(v.text).not.toContain('우측 상단')
  })

  it('★플래그보다 데이터가 우선★ 항목이 있으면 loaded 가 false 여도 실제 계좌를 숨기지 않는다', () => {
    const v = launchOverviewEmptyView({ count: 2, loaded: false })
    expect(v.kind).toBe('ready')
    expect(v.text).toBe('')
  })
})

describe('★도넛 중앙 손익률도 통화를 섞지 않는다★ (조각 ㋿¹⁰⁹ — BACKLOG 의 ㋿¹⁰⁸′)', () => {
  // 키움(원) + 바이낸스 선물(USDT) 을 같이 쓰는 고객. 두 계좌의 수익률은 서로 다르다.
  //   키움:   평가 11,000,000원 · +10%  → 원금 10,000,000원
  //   바이낸스: 평가 $900        · −10% → 원금 $1,000
  const rows = [
    { todayProfit: 0, todayProfitRate: 10, pnlSynced: true, asset: 11_000_000, assetClass: 'kr_stock' },
    { todayProfit: 0, todayProfitRate: -10, pnlSynced: true, asset: 900, assetClass: 'futures' },
  ]

  it('통화마다 제 원금으로 나눈다 — 합산 rate 는 어느 쪽도 아니다', () => {
    const pct = totalPnlPctByCurrency(rows)
    expect(pct.KRW).toBeCloseTo(10, 6)
    expect(pct.USD).toBeCloseTo(-10, 6)
    // 종전 도넛 중앙이 찍던 값 — 달러 평가액이 원화 분모에 그대로 들어가 있다.
    const mixed = totalPnlAggregate(rows)
    expect(mixed.kind).toBe('ready')
    if (mixed.kind !== 'ready') return
    expect(mixed.rate).not.toBeCloseTo(10, 6)
    expect(mixed.rate).not.toBeCloseTo(-10, 6)
  })

  it('통화가 하나면 종전 합산값과 같다 — 화면이 안 바뀐다', () => {
    const only = [rows[0]]
    const pct = totalPnlPctByCurrency(only)
    const agg = totalPnlAggregate(only)
    expect(agg.kind).toBe('ready')
    if (agg.kind !== 'ready') return
    expect(pct.KRW).toBe(agg.rate)
    expect(pct.USD).toBeUndefined() // 행이 없는 통화는 키 자체가 없다
  })

  it("행은 있는데 못 쟀으면 `null` — '없다'와 '못 쟀다'를 가른다", () => {
    const pct = totalPnlPctByCurrency([
      { todayProfit: 0, todayProfitRate: 0, pnlSynced: false, asset: 5_000_000, assetClass: 'kr_stock' },
    ])
    expect(Object.prototype.hasOwnProperty.call(pct, 'KRW')).toBe(true)
    expect(pct.KRW).toBeNull()
  })

  it('원금을 못 읽어 비율을 지어낼 수 없으면 `null` 이다', () => {
    const pct = totalPnlPctByCurrency([
      { todayProfit: 1_000, todayProfitRate: 0, pnlSynced: true, asset: 0, assetClass: 'kr_stock' },
    ])
    expect(pct.KRW).toBeNull()
  })

  it('%자리를 비운 사유는 이미 쓰는 어휘로 말한다', () => {
    expect(DONUT_PNL_MIXED_NOTE).toContain('통화가 달라')
    expect(DONUT_PNL_MIXED_NOTE).toContain('합치지 않습니다')
  })
})

describe('PNL_UNSYNCED_NOTE — 인스턴스 표의 오늘 수익 칸과 KPI 타일이 같은 말을 한다', () => {
  it('스냅샷을 못 받은 계좌는 숫자를 내지 않는다 — 표의 칸이 이 갈래를 탄다', () => {
    // 종전에는 이 계좌에도 초록 `+0원` 이 찍혔다(조각 ㋿¹⁷¹).
    expect(instancePnlView({ todayProfit: 0, pnlSynced: false }).kind).toBe('unsynced')
    expect(instancePnlView({ todayProfit: 0, pnlSynced: undefined }).kind).toBe('unsynced')
  })

  it('받은 값은 0 이어도 그대로 낸다 — 화면이 어제와 같다', () => {
    expect(instancePnlView({ todayProfit: 0, pnlSynced: true })).toEqual({ kind: 'value', profit: 0, up: true })
    expect(instancePnlView({ todayProfit: -1, pnlSynced: false })).toEqual({ kind: 'value', profit: -1, up: false })
  })

  it('사유 문장은 KPI 타일이 쓰던 한 벌 그대로다 — 새로 짓지 않았다', () => {
    expect(PNL_UNSYNCED_NOTE).toBe('오늘 손익은 계좌 동기화가 끝나면 표시됩니다 — 아직 받지 못했습니다.')
  })
})
