import { describe, it, expect } from 'vitest'
import {
  instanceBarSummary,
  barPartialLabel,
  barAssetText,
  barProfitText,
  barProfitTone,
  sumByCurrency,
  amountPartsText,
  profitPartsText,
  profitPartsTone,
  assetMeasured,
} from './instanceBarSummary'

const row = (
  totalAsset: number,
  todayProfit: number,
  pnlSynced?: boolean,
  assetClass?: string,
) => ({
  totalAsset,
  todayProfit,
  pnlSynced,
  assetClass,
})

describe('instanceBarSummary', () => {
  it('스냅샷 전(전부 0·플래그 없음) — 자산도 손익도 숫자를 내지 않는다', () => {
    const s = instanceBarSummary([row(0, 0), row(0, 0)])
    expect(s.asset.kind).toBe('unsynced')
    expect(s.profit.kind).toBe('unsynced')
    expect(s.allUnsynced).toBe(true)
    expect(s.total).toBe(2)
  })

  it('전부 받았으면 종전과 같은 합계를 낸다(부분 표기 없음)', () => {
    const s = instanceBarSummary([row(1_000_000, 10_000, true), row(2_000_000, -5_000, true)])
    expect(s.asset).toEqual({
      kind: 'value',
      parts: [{ currency: 'KRW', value: 3_000_000 }],
      syncedCount: 2,
      total: 2,
    })
    expect(s.profit).toEqual({
      kind: 'value',
      parts: [{ currency: 'KRW', value: 5_000 }],
      syncedCount: 2,
      total: 2,
    })
    // ★원화 계좌뿐이면 화면은 종전과 한 글자도 같다★
    expect(barAssetText(s.asset)).toBe('3,000,000원')
    expect(s.allUnsynced).toBe(false)
    expect(barPartialLabel(s.asset)).toBeNull()
    expect(barPartialLabel(s.profit)).toBeNull()
  })

  it('일부만 받으면 받은 것만 더하고 몇 개 기준인지 밝힌다', () => {
    const s = instanceBarSummary([row(1_000_000, 10_000, true), row(0, 0)])
    expect(s.asset).toEqual({
      kind: 'value',
      parts: [{ currency: 'KRW', value: 1_000_000 }],
      syncedCount: 1,
      total: 2,
    })
    expect(s.profit).toEqual({
      kind: 'value',
      parts: [{ currency: 'KRW', value: 10_000 }],
      syncedCount: 1,
      total: 2,
    })
    expect(barPartialLabel(s.asset)).toBe('1/2')
  })

  it('★못 받은 계좌를 0 으로 섞지 않는다★ 종전 합산과 갈라지는 자리', () => {
    // 종전 `_calcDashboard` 는 둘을 그냥 더해 손익 0 원을 '2계좌 집계 결과' 로 냈다.
    const rows = [row(1_000_000, 0, true), row(0, 0)]
    const s = instanceBarSummary(rows)
    // 받은 계좌 하나만 센다 — 값은 같아도 '1/2 기준' 이라는 사실이 붙는다.
    expect(barPartialLabel(s.profit)).toBe('1/2')
  })

  it('★플래그보다 데이터가 우선★ pnlSynced 가 없어도 값이 있으면 낸다', () => {
    const s = instanceBarSummary([row(500_000, -1_200)])
    expect(s.asset).toEqual({
      kind: 'value',
      parts: [{ currency: 'KRW', value: 500_000 }],
      syncedCount: 1,
      total: 1,
    })
    expect(s.profit).toEqual({
      kind: 'value',
      parts: [{ currency: 'KRW', value: -1_200 }],
      syncedCount: 1,
      total: 1,
    })
  })

  it('스냅샷이 왔고 잔고가 정말 0 원이면 그것도 측정된 값이다', () => {
    // handleInstanceSync 는 asset·pnl 을 한 번에 쓴다 — pnlSynced 가 켜졌으면 asset 도 왔다.
    const s = instanceBarSummary([row(0, 0, true)])
    expect(s.asset).toEqual({
      kind: 'value',
      parts: [{ currency: 'KRW', value: 0 }],
      syncedCount: 1,
      total: 1,
    })
    expect(s.profit).toEqual({
      kind: 'value',
      parts: [{ currency: 'KRW', value: 0 }],
      syncedCount: 1,
      total: 1,
    })
    expect(s.allUnsynced).toBe(false)
  })

  it('잔고만 받고 손익은 못 받은 중간 상태를 갈라 낸다', () => {
    const s = instanceBarSummary([row(1_000_000, 0)])
    expect(s.asset.kind).toBe('value')
    expect(s.profit.kind).toBe('unsynced')
    expect(s.allUnsynced).toBe(false)
  })

  it('인스턴스가 0개면 둘 다 미수신이다(탭줄은 그 전에 이미 빈 화면을 낸다)', () => {
    const s = instanceBarSummary([])
    expect(s.total).toBe(0)
    expect(s.allUnsynced).toBe(true)
  })
})

describe('instanceBarSummary — 통화가 섞인 계좌', () => {
  it('★원과 달러를 한 숫자로 더하지 않는다★ 종전에는 그 합에 「원」 을 붙였다', () => {
    // 키움(원) + 바이낸스 선물(USDT). 종전: `10,001,234원` — 1,234 는 달러였다.
    const s = instanceBarSummary([
      row(10_000_000, 12_345, true, 'stock'),
      row(1_234, 45.678, true, 'futures'),
    ])
    expect(s.asset).toEqual({
      kind: 'value',
      parts: [
        { currency: 'KRW', value: 10_000_000 },
        { currency: 'USD', value: 1_234 },
      ],
      syncedCount: 2,
      total: 2,
    })
    expect(barAssetText(s.asset)).toBe('10,000,000원 · $1,234.00')
    expect(barProfitText(s.profit)).toBe('+12,345원 · +$45.68')
    // 부분 수신 표기는 통화와 무관하다 — 둘 다 받았으니 붙지 않는다.
    expect(barPartialLabel(s.asset)).toBeNull()
  })

  it('미국주식·글로벌 현물·선물은 한 달러 통에 모인다(백엔드 detect_currency 와 같은 구분)', () => {
    const s = instanceBarSummary([
      row(100, 1, true, 'us_stock'),
      row(200, 2, true, 'spot'),
      row(300, 3, true, 'futures'),
    ])
    expect(s.asset).toEqual({
      kind: 'value',
      parts: [{ currency: 'USD', value: 600 }],
      syncedCount: 3,
      total: 3,
    })
    expect(barAssetText(s.asset)).toBe('$600.00')
  })

  it('자산군이 없으면 원으로 본다(scheduledCurrency 의 안전 기본값) — 국내 코인도 원이다', () => {
    const s = instanceBarSummary([row(500_000, 100, true), row(500_000, 100, true, 'crypto')])
    expect(s.asset).toEqual({
      kind: 'value',
      parts: [{ currency: 'KRW', value: 1_000_000 }],
      syncedCount: 2,
      total: 2,
    })
  })

  it('$1 미만 손익이 반올림돼 사라지지 않는다(§178)', () => {
    const s = instanceBarSummary([row(1_000, 0.42, true, 'us_stock')])
    expect(barProfitText(s.profit)).toBe('+$0.42')
  })

  it('★색★ 통화별로 부호가 갈리면 한쪽 색을 고르지 않는다', () => {
    const mixed = instanceBarSummary([
      row(1_000_000, 10_000, true, 'stock'),
      row(1_000, -5, true, 'futures'),
    ])
    expect(barProfitTone(mixed.profit)).toBe('mixed')
    expect(barProfitText(mixed.profit)).toBe('+10,000원 · -$5.00')

    // 통화가 하나면 종전과 같다.
    const up = instanceBarSummary([row(1_000_000, 10_000, true, 'stock')])
    expect(barProfitTone(up.profit)).toBe('up')
    const down = instanceBarSummary([row(1_000_000, -1, true, 'stock')])
    expect(barProfitTone(down.profit)).toBe('down')
    // 0 은 종전과 같이 `up` 이다(`>= 0`).
    const zero = instanceBarSummary([row(0, 0, true, 'stock')])
    expect(barProfitTone(zero.profit)).toBe('up')
  })

  it('못 받은 계좌는 통화 통에도 안 들어간다 — 달러 계좌만 못 받으면 원만 나온다', () => {
    const s = instanceBarSummary([row(1_000_000, 10_000, true, 'stock'), row(0, 0, false, 'futures')])
    expect(s.asset).toEqual({
      kind: 'value',
      parts: [{ currency: 'KRW', value: 1_000_000 }],
      syncedCount: 1,
      total: 2,
    })
    expect(barPartialLabel(s.asset)).toBe('1/2')
  })

  it('미수신이면 텍스트도 null 이다(화면이 「미수신」 문구로 갈라진다)', () => {
    const s = instanceBarSummary([row(0, 0)])
    expect(barAssetText(s.asset)).toBeNull()
    expect(barProfitText(s.profit)).toBeNull()
    expect(barProfitTone(s.profit)).toBeNull()
  })
})

/**
 * 통합 대시보드 「총 평가금액」 타일이 부르는 자리(조각 ㋿¹⁷ᵃ).
 * 그 타일은 `BarField` 갈래 없이 합계만 쓰므로 두 함수를 직접 부른다 —
 * 판정이 두 벌로 갈라지지 않게 여기서 같이 못박는다.
 */
describe('sumByCurrency / amountPartsText — 대시보드 총 평가금액', () => {
  const a = (assetClass: string | null | undefined, value: number) => ({ assetClass, value })

  it('원화 계좌만이면 종전과 한 글자도 같다', () => {
    const parts = sumByCurrency([a('stock', 7_000_000), a('crypto', 3_000_000)], (r) => r.value)
    expect(parts).toEqual([{ currency: 'KRW', value: 10_000_000 }])
    expect(amountPartsText(parts)).toBe('10,000,000원')
  })

  it('원·달러를 합치지 않고 나란히 낸다(종전엔 그냥 더해 「원」 을 붙였다)', () => {
    const parts = sumByCurrency(
      [a('stock', 10_000_000), a('futures', 1_234), a('us_stock', 100)],
      (r) => r.value,
    )
    expect(parts).toEqual([
      { currency: 'KRW', value: 10_000_000 },
      { currency: 'USD', value: 1_334 },
    ])
    expect(amountPartsText(parts)).toBe('10,000,000원 · $1,334.00')
  })

  it('달러 계좌만이면 「원」 이 아예 안 붙는다', () => {
    const parts = sumByCurrency([a('spot', 1_234.5)], (r) => r.value)
    expect(amountPartsText(parts)).toBe('$1,234.50')
  })

  it('$1 미만도 사라지지 않는다(종전 toLocaleString 은 「0」 이었다)', () => {
    expect(amountPartsText(sumByCurrency([a('spot', 0.42)], (r) => r.value))).toBe('$0.42')
  })

  it('자산군이 없으면 원으로 본다(scheduledCurrency 의 안전 기본값)', () => {
    const parts = sumByCurrency([a(undefined, 500), a(null, 500)], (r) => r.value)
    expect(parts).toEqual([{ currency: 'KRW', value: 1_000 }])
  })

  it('인스턴스가 없으면 소계가 비고 문구는 null 이다(화면이 「0원」 을 정한다)', () => {
    expect(sumByCurrency([], (r: { assetClass?: string; value: number }) => r.value)).toEqual([])
    expect(amountPartsText([])).toBeNull()
  })
})

/**
 * 조각 ㋿¹⁷ᵃ³ᵗ — 통합 대시보드 '분산 포트폴리오 현황' 표는 **행 하나가 자산군 하나**라
 * 집계 갈래(`BarField`)가 필요 없다. 그래서 표줄은 `amountPartsText`/`profitPartsText`
 * 를 소계 한 건으로 직접 부른다 — 그 자리에서 나오는 문구를 못박는다.
 */
describe('profitPartsText — 표 한 줄(소계 1건)', () => {
  it('원화 계좌 행은 「+」 와 「원」 이 둘 다 붙는다(종전엔 단위가 없었다)', () => {
    expect(profitPartsText([{ currency: 'KRW', value: 12_345 }])).toBe('+12,345원')
  })

  it('달러 계좌 행은 「$」 가 붙어 원화 행과 같은 열에서 구별된다', () => {
    expect(profitPartsText([{ currency: 'USD', value: 45.68 }])).toBe('+$45.68')
  })

  it('손실은 부호가 앞이고 금액은 절댓값이다(「-$45.68」, 「$-45.68」 아니다)', () => {
    expect(profitPartsText([{ currency: 'USD', value: -45.68 }])).toBe('-$45.68')
    expect(profitPartsText([{ currency: 'KRW', value: -12_345 }])).toBe('-12,345원')
  })

  it('0 은 「+0원」 — 종전 화면과 부호가 같다(단위만 늘었다)', () => {
    expect(profitPartsText([{ currency: 'KRW', value: 0 }])).toBe('+0원')
  })

  it('barProfitText 와 한 벌이다 — 같은 소계면 한 글자도 다르지 않다', () => {
    const parts = [
      { currency: 'KRW' as const, value: 12_345 },
      { currency: 'USD' as const, value: -45.68 },
    ]
    expect(barProfitText({ kind: 'value', parts, syncedCount: 2, total: 2 })).toBe(
      profitPartsText(parts),
    )
  })

  it('소계가 없으면 null 이다(「0원」 과 「잰 것이 없다」 는 다르다 — §178)', () => {
    expect(profitPartsText([])).toBeNull()
  })
})

describe('amountPartsText — 표 한 줄(평가금액)', () => {
  it('달러 계좌 행의 평가금액에 「원」 이 붙지 않는다', () => {
    expect(amountPartsText([{ currency: 'USD', value: 1_334 }])).toBe('$1,334.00')
  })

  it('원화 계좌 행은 종전 숫자에 「원」 만 붙는다', () => {
    expect(amountPartsText([{ currency: 'KRW', value: 10_000_000 }])).toBe('10,000,000원')
  })
})

/**
 * `profitPartsTone` — 통합 대시보드 「오늘 수익」 타일의 색(2026-09-03 조각 ㋿¹⁷ᵃ²ᵗ).
 * 종전 타일은 **원과 달러를 섞어 더한 합계의 부호**로 색을 골랐다 — 원을 크게 잃고
 * 달러를 조금 번 날에도 그 합이 양수면 초록이었다. 소계들의 부호로 고른다.
 */
describe('profitPartsTone — 타일 색(소계 기준)', () => {
  it('통화가 하나면 종전과 같다 — 0 도 up', () => {
    expect(profitPartsTone([{ currency: 'KRW', value: 12_345 }])).toBe('up')
    expect(profitPartsTone([{ currency: 'KRW', value: 0 }])).toBe('up')
    expect(profitPartsTone([{ currency: 'USD', value: -45.68 }])).toBe('down')
  })

  it('통화 둘의 부호가 같으면 그 색이다', () => {
    expect(
      profitPartsTone([
        { currency: 'KRW', value: 12_345 },
        { currency: 'USD', value: 45.68 },
      ]),
    ).toBe('up')
    expect(
      profitPartsTone([
        { currency: 'KRW', value: -12_345 },
        { currency: 'USD', value: -45.68 },
      ]),
    ).toBe('down')
  })

  it('★부호가 갈리면 mixed 다 — 한쪽 색을 고르면 거짓말이 된다★', () => {
    expect(
      profitPartsTone([
        { currency: 'KRW', value: -1_000_000 },
        { currency: 'USD', value: 45.68 },
      ]),
    ).toBe('mixed')
  })

  it('소계가 없으면 null — 「잰 통화가 없다」는 색을 고르지 않는다', () => {
    expect(profitPartsTone([])).toBeNull()
  })

  it('`barProfitTone` 은 이 함수를 부른다 — 규칙이 두 벌이 아니다', () => {
    const f = {
      kind: 'value' as const,
      parts: [
        { currency: 'KRW' as const, value: -1_000_000 },
        { currency: 'USD' as const, value: 45.68 },
      ],
      syncedCount: 2,
      total: 2,
    }
    expect(barProfitTone(f)).toBe(profitPartsTone(f.parts))
  })
})

/**
 * 조각 ㋿¹⁷¹‴ᶜ — 통합 대시보드 KPI 「총 평가금액」 타일도 이 판정을 부른다.
 * 종전 타일은 못 받은 계좌를 0 으로 더해 `0원` 을 단정했고, 같은 화면 형제 타일 둘과
 * 아래 표의 '평가금액' 칸은 같은 계좌를 「아직 받지 못했습니다」라고 말했다(§178).
 * 판정이 두 벌로 갈라지면 그 모순이 되살아나므로 여기서 갈래를 못박는다.
 */
describe('assetMeasured — 평가금액을 실제로 받았는가', () => {
  it('아무 근거도 없으면 못 받은 것이다(0 을 합에 섞지 않는다)', () => {
    expect(assetMeasured({ totalAsset: 0 })).toBe(false)
  })

  it('평가금액이 0 이 아니면 플래그가 없어도 받은 것이다(데이터가 플래그보다 우선)', () => {
    expect(assetMeasured({ totalAsset: 1 })).toBe(true)
    expect(assetMeasured({ totalAsset: -1 })).toBe(true)
  })

  it('assetSynced 가 켜졌으면 0원도 측정된 값이다(조각 ㋿¹⁷¹‴ 이 넣은 플래그)', () => {
    expect(assetMeasured({ totalAsset: 0, assetSynced: true })).toBe(true)
  })

  it('pnlSynced 갈래는 그대로 남는다 — 같은 스냅샷에 asset 이 실려 온다', () => {
    expect(assetMeasured({ totalAsset: 0, pnlSynced: true })).toBe(true)
  })

  it('코인은 거래소 잔고 조회 성공이 곧 측정이다(빈 계좌도 0원으로 받은 것이다)', () => {
    expect(assetMeasured({ totalAsset: 0, coinConnected: true })).toBe(true)
  })

  // ★탭줄이 실제로 겪던 모순★ (2026-09-05 조각 ㋿¹⁷³) 거래소 API 키를 걸어 잔고를
  // **읽어 보니 0원**인 코인 계좌를, 하이드레이트가 성공 사실을 흘려 「아직 못 받음」으로
  // 만들었다 — 같은 화면 아래 통합 대시보드 KPI 는 측정된 0원이라 말하는데(§178).
  // 이제 스토어가 `coinConnected` 를 들고 오므로 탭줄은 「1/2개 …」를 띄우지 않는다.
  it('읽어 보니 0원인 코인 계좌는 일부만 받은 것으로 세지 않는다', () => {
    const s = instanceBarSummary([
      { assetClass: 'stock', totalAsset: 10_000_000, todayProfit: 0, assetSynced: true },
      { assetClass: 'crypto', totalAsset: 0, todayProfit: 0, coinConnected: true },
    ])
    expect(barPartialLabel(s.asset)).toBeNull()
    expect(s.asset).toMatchObject({ kind: 'value', syncedCount: 2, total: 2 })
  })

  it('플래그가 명시적으로 false 면 못 받은 것이다', () => {
    expect(assetMeasured({ totalAsset: 0, assetSynced: false, pnlSynced: false, coinConnected: false })).toBe(false)
  })

  it('받은 계좌만 합산하면 못 받은 계좌의 0 이 소계에서 빠진다(타일이 부르는 그대로)', () => {
    const rows = [
      { assetClass: 'stock', totalAsset: 10_000_000, assetSynced: true },
      { assetClass: 'stock', totalAsset: 0 },
      { assetClass: 'futures', totalAsset: 0, coinConnected: true },
    ]
    const measured = rows.filter(assetMeasured)
    expect(measured).toHaveLength(2)
    expect(sumByCurrency(measured, (r) => r.totalAsset)).toEqual([
      { currency: 'KRW', value: 10_000_000 },
      { currency: 'USD', value: 0 },
    ])
  })

  it('한 건도 못 받으면 소계가 비어 화면이 숫자 대신 사유를 낸다', () => {
    const rows = [
      { assetClass: 'stock', totalAsset: 0 },
      { assetClass: 'stock', totalAsset: 0 },
    ]
    const measured = rows.filter(assetMeasured)
    expect(measured).toHaveLength(0)
    expect(amountPartsText(sumByCurrency(measured, (r) => r.totalAsset))).toBeNull()
  })
})
