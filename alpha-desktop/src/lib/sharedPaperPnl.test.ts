// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 손익 타일 둘이 «한 계좌를 한 번» 세는가 — BACKLOG `ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹ᵝ`.
 *
 * 앞 회차(`37d6c137b`)는 「총 평가금액」 **한 타일**만 닫았다. 같은 `useMemo` 안의
 * 「총 수익률」·「오늘 수익」·도넛 묶음 %는 여전히 인스턴스마다 더해서, 코인 모의
 * 인스턴스가 둘인 고객은 같은 연습 계좌의 같은 손익을 **두 번** 봤다(§178).
 *
 * 전제(백엔드 소스로 셌다 · 2026-09-19): 코인 모의투자는 사용자당 계좌가 **한 행**
 * (`PaperAccountState(user_id,'crypto')` — `unified_registry._paper_crypto_broker`)
 * 이고, 주식 모의는 `_mock_cache_key(…, instance_id)` 로 인스턴스마다 갈린다.
 *
 * ★두 겹으로 못질한다★
 *  ⑴ 산식 — 마스크를 태운 집합을 집계에 넣으면 값이 한 벌만 선다.
 *  ⑵ 배선 — 규칙만 두고 **부르는 줄이 빠지는** 자리라(폰 회차가 그렇게 셌다)
 *     `UnifiedDashboard.tsx` 소스를 읽어 다섯 집계가 그 집합을 쓰는지 본다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  sharedPaperAccountDropped,
  sharedPaperAccountKeep,
  sharedPaperAccountKey,
} from './sharedPaperAccount'
import {
  instancePnlView,
  pnlWonOf,
  todayPnlAggregate,
  totalPnlAggregate,
  totalPnlPctByCurrency,
  totalPnlSyncedRows,
} from './launchOverview'
import { sumByCurrency } from './instanceBarSummary'

type PnlRow = {
  todayProfit: number
  todayProfitRate: number
  pnlSynced?: boolean
  asset: number
  assetClass?: string | null
  isMock?: boolean | null
}

/** 화면(`UnifiedDashboard` KPI `useMemo`)이 하는 것과 **같은 줄**. */
const counted = (rows: PnlRow[]) => {
  const keep = sharedPaperAccountKeep(rows, sharedPaperAccountKey, (r) => instancePnlView(r).kind === 'value')
  return { rows: rows.filter((_, i) => keep[i]), dropped: sharedPaperAccountDropped(keep) }
}

/** 코인 모의 인스턴스 한 줄 — 같은 계좌라 두 줄이 같은 금액·같은 손익을 들고 온다. */
const paperCoin = (over: Partial<PnlRow> = {}): PnlRow => ({
  todayProfit: 100_000,
  todayProfitRate: 10,
  pnlSynced: true,
  asset: 10_000_000,
  assetClass: 'crypto',
  isMock: true,
  ...over,
})

describe('★손익 타일 둘이 코인 모의 계좌를 한 번만 센다★', () => {
  it('「오늘 수익」이 인스턴스 둘이라고 두 배가 되지 않는다', () => {
    const rows = [paperCoin(), paperCoin()]
    const { rows: kept, dropped } = counted(rows)
    expect(dropped).toBe(1)
    const agg = todayPnlAggregate(kept.map((r) => ({ todayProfit: r.todayProfit, pnlSynced: r.pnlSynced, asset: r.asset })))
    expect(agg.kind).toBe('ready')
    if (agg.kind !== 'ready') return
    expect(agg.profit).toBe(100_000)
    // 종전 줄(전건 합산)은 이 자리에 20만원을 적었다 — 있지도 않은 돈이다.
    expect(agg.profit).not.toBe(200_000)
  })

  it('「총 수익률」의 금액도 한 벌이다 — 분자·분모가 같이 한 번씩 센다', () => {
    const { rows: kept } = counted([paperCoin(), paperCoin(), paperCoin()])
    const agg = totalPnlAggregate(kept)
    expect(agg.kind).toBe('ready')
    if (agg.kind !== 'ready') return
    expect(Math.round(agg.pnl)).toBe(Math.round(pnlWonOf(10_000_000, 10)))
    // 같은 계좌를 세 번 세면 금액만 세 배가 되고 %는 그대로라, 고객은 틀린 줄 모른다.
    expect(Math.round(agg.pnl)).not.toBe(Math.round(pnlWonOf(10_000_000, 10) * 3))
    expect(agg.rate).toBeCloseTo(10, 6)
  })

  it('통화별 소계(큰 줄의 금액)도 한 벌이다', () => {
    const { rows: kept } = counted([paperCoin(), paperCoin()])
    const parts = sumByCurrency(totalPnlSyncedRows(kept), (r) => pnlWonOf(r.asset || 0, r.todayProfitRate || 0))
    expect(parts).toHaveLength(1)
    expect(Math.round(parts[0].value)).toBe(Math.round(pnlWonOf(10_000_000, 10)))
  })

  it('도넛 묶음 %도 같은 집합을 본다', () => {
    const { rows: kept } = counted([paperCoin(), paperCoin()])
    expect(totalPnlPctByCurrency(kept).KRW).toBeCloseTo(10, 6)
  })

  it('★«잰 줄» 을 남긴다★ 앞줄이 손익을 못 받았으면 뒤의 받은 줄이 산다', () => {
    // 같은 계좌라도 도는 인스턴스만 스냅샷을 받는다(백엔드 동기화 루프는 running·paused).
    const rows = [
      paperCoin({ todayProfit: 0, todayProfitRate: 0, pnlSynced: false }),
      paperCoin(),
    ]
    const { rows: kept } = counted(rows)
    expect(kept).toHaveLength(1)
    expect(kept[0].todayProfit).toBe(100_000)
  })

  it('다 못 받은 회에도 한 줄은 남는다 — 「아직 받지 못했습니다」가 계좌를 통째로 잃지 않는다', () => {
    const blank = paperCoin({ todayProfit: 0, todayProfitRate: 0, pnlSynced: false })
    const { rows: kept } = counted([blank, blank])
    expect(kept).toHaveLength(1)
    expect(todayPnlAggregate(kept.map((r) => ({ todayProfit: r.todayProfit, pnlSynced: r.pnlSynced, asset: r.asset }))).kind)
      .toBe('unsynced')
  })

  it('★분모도 같이 줄었다★ 「N개 포트폴리오 기준」의 N 이 뺀 줄을 안 센다', () => {
    const rows = [paperCoin(), paperCoin(), paperCoin({ pnlSynced: false, todayProfit: 0, todayProfitRate: 0, assetClass: 'stock', isMock: false })]
    const { rows: kept } = counted(rows)
    const agg = totalPnlAggregate(kept)
    expect(agg.kind).toBe('partial')
    if (agg.kind !== 'partial') return
    expect(agg.total).toBe(2) // 인스턴스 3개 중 «합계가 세는 계좌» 는 2개다
    expect(agg.syncedCount).toBe(1)
  })
})

describe('안 뭉치는 자리 — 여기서 뭉치면 실제로 다른 돈이 사라진다', () => {
  it('실계좌 코인 둘은 각자 센다 — 거래소 계좌가 서로 다르다', () => {
    const live = paperCoin({ isMock: false })
    const { rows: kept, dropped } = counted([live, live])
    expect(dropped).toBe(0)
    expect(kept).toHaveLength(2)
  })

  it('주식 모의 둘도 각자 센다 — 인스턴스마다 계좌가 갈린다', () => {
    const mockStock = paperCoin({ assetClass: 'stock' })
    const { dropped } = counted([mockStock, mockStock])
    expect(dropped).toBe(0)
  })

  it('모의 spot·futures·us_stock·kr_futures 는 뭉치지 않는다 — 한 행으로 쥔다는 근거가 없다', () => {
    for (const ac of ['spot', 'futures', 'us_stock', 'kr_futures']) {
      const row = paperCoin({ assetClass: ac })
      expect(counted([row, row]).dropped).toBe(0)
    }
  })

  it('코인 모의가 하나뿐인 고객의 화면은 한 픽셀도 안 바뀐다', () => {
    const rows = [paperCoin(), paperCoin({ assetClass: 'stock', isMock: false })]
    const { rows: kept, dropped } = counted(rows)
    expect(dropped).toBe(0)
    expect(kept).toHaveLength(2)
  })
})

describe('배선 — 화면이 그 집합을 실제로 부르는가', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/UnifiedDashboard.tsx'), 'utf-8')
  // 줄바꿈·들여쓰기는 포매터가 언제든 바꾼다 — 그것으로 깨지는 시험은 게이트를
  // 못 믿게 만든다(`ᶜᵖⁿ-b⁵ᵃ¹ᵃ′` 와 같은 병). 공백을 한 칸으로 눌러 놓고 본다.
  const flat = src.replace(/\s+/g, ' ')

  it('다섯 집계가 전부 `countedPnlRows` 를 받는다', () => {
    expect(flat).toContain('totalPnlAggregate(countedPnlRows)')
    expect(flat).toContain('totalPnlSyncedRows(countedPnlRows)')
    expect(flat).toContain('totalPnlPctByCurrency(countedPnlRows)')
    expect(flat).toContain('todayPnlAggregate( countedPnlRows.map(')
    expect(flat).toContain('countedPnlRows .filter((r) => instancePnlView(r).kind === \'value\')')
  })

  it('종전의 전건 합산 줄이 한 줄도 안 남았다', () => {
    expect(src).not.toContain('totalPnlAggregate(pnlRows)')
    expect(src).not.toContain('totalPnlSyncedRows(pnlRows)')
    expect(src).not.toContain('totalPnlPctByCurrency(pnlRows)')
    expect(src).not.toContain('const todayProfit = instances.reduce')
  })

  it('«잰 줄» 판정은 손익의 것을 쓴다 — 평가금액 마스크를 빌려 오지 않는다', () => {
    // `assetSynced` 와 `pnlSynced` 는 서로 다른 플래그로 도착한다. 평가금액 마스크를
    // 그대로 쓰면 손익을 받은 줄이 버려지고 못 받은 줄이 남을 수 있다.
    expect(flat).toContain('sharedPaperAccountKeep( pnlRows, sharedPaperAccountKey, (r) => instancePnlView(r).kind === \'value\', )')
    expect(flat).toContain('const countedPnlRows = pnlRows.filter((_, i) => pnlKeep[i])')
  })

  it('뺀 사유 한 줄이 손익 타일에도 선다 — 안 적으면 N 이 어긋나 보인다', () => {
    const notes = src.match(/sharedPaperAccountTotalNote\(kpi\.sharedPaperPnlDropped\)/g) ?? []
    // 타일 둘 × (판정 + 본문) = 4곳
    expect(notes.length).toBe(4)
  })

  it('아래 인스턴스 표는 종전대로 둘 다 적는다 — 합계에서만 한 번 센다', () => {
    // 줄을 지우는 필터가 목록 쪽으로 새어 나가지 않았는지 본다.
    expect(src).not.toContain('instances.filter((_, i) => pnlKeep[i])')
  })
})
