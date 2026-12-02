// @vitest-environment node
// ↑ 이 시험의 전이 폐포에 DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 자산군 도넛이 «한 계좌를 한 번» 그리는가 — BACKLOG `ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹ᵝ¹`.
 *
 * 앞 회차들(`37d6c137b`·`c20e5393e`)이 닫은 것은 KPI **타일 셋**이다. 바로 아래
 * 자산 배분 도넛은 여전히 `instances` 전건을 돌아 `effAsset` 을 인스턴스마다 더했다 —
 * 코인 모의 인스턴스가 둘인 고객은 그 조각이 두 배로 부풀고, 비중을 나누는 `total`
 * 도 같이 커져 **다른 자산군의 조각이 실제보다 작아 보였다.** 한 화면 안에서 타일은
 * 한 번 세고 그 옆 도넛은 두 번 셌다(§178).
 *
 * 전제(백엔드 소스로 셌다 · 2026-09-19): 코인 모의투자는 사용자당 계좌가 **한 행**
 * (`PaperAccountState(user_id,'crypto')` — `unified_registry._paper_crypto_broker`)
 * 이고, 주식 모의는 `_mock_cache_key(…, instance_id)` 로 인스턴스마다 갈린다.
 *
 * ★두 겹으로 못질한다★
 *  ⑴ 산식 — 마스크를 태운 집합으로 조각·비중·통화별 묶음을 내면 값이 한 벌만 선다.
 *  ⑵ 배선 — 규칙만 두고 **부르는 줄이 빠지는** 자리라 `UnifiedDashboard.tsx` 소스를
 *     읽어 도넛의 세 재료가 그 집합을 쓰는지 본다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  sharedPaperAccountDropped,
  sharedPaperAccountKeep,
  sharedPaperAccountKey,
  sharedPaperAccountTotalNote,
} from './sharedPaperAccount'
import { assetMeasured } from './instanceBarSummary'
import { assetDonutGroups } from './assetDonutGroups'
import type { AssetClass } from '../types'

type DonutRow = {
  assetClass: AssetClass
  isMock?: boolean | null
  totalAsset: number
  assetSynced?: boolean
  pnlSynced?: boolean
  coinConnected?: boolean
  rate: number
}

/** 코인 모의 인스턴스 한 줄 — 같은 계좌라 두 줄이 **같은 평가금액**을 들고 온다. */
const paperCoin = (over: Partial<DonutRow> = {}): DonutRow => ({
  assetClass: 'crypto' as AssetClass,
  isMock: true,
  totalAsset: 10_000_000,
  assetSynced: true,
  rate: 10,
  ...over,
})

/** 원화 실계좌 한 줄 — 부풀린 분모에 밀려 조각이 작아 보이던 쪽이다. */
const realStock = (over: Partial<DonutRow> = {}): DonutRow => ({
  assetClass: 'stock' as AssetClass,
  isMock: false,
  totalAsset: 10_000_000,
  assetSynced: true,
  rate: 0,
  ...over,
})

/** 화면(`UnifiedDashboard` 의 `acDonut` `useMemo`)이 하는 것과 **같은 줄**. */
function drawDonut(rows: DonutRow[]) {
  const keep = sharedPaperAccountKeep(rows, sharedPaperAccountKey, assetMeasured)
  const counted = rows.filter((_, i) => keep[i])
  const totals = new Map<AssetClass, number>()
  for (const r of counted) {
    if (r.totalAsset <= 0) continue
    totals.set(r.assetClass, (totals.get(r.assetClass) ?? 0) + r.totalAsset)
  }
  const total = Array.from(totals.values()).reduce((a, x) => a + x, 0)
  const slices = Array.from(totals.entries()).map(([ac, value]) => ({
    ac,
    value,
    pct: total > 0 ? (value / total) * 100 : 0,
  }))
  const groups = assetDonutGroups(
    counted
      .filter((r) => r.totalAsset > 0)
      .map((r) => ({ assetClass: r.assetClass, value: r.totalAsset, pnl: 0 })),
  )
  return { slices, total, groups, dropped: sharedPaperAccountDropped(keep) }
}

describe('★자산군 도넛이 코인 모의 계좌를 한 번만 센다★', () => {
  it('조각 금액이 인스턴스 둘이라고 두 배가 되지 않는다', () => {
    const d = drawDonut([paperCoin(), paperCoin()])
    expect(d.dropped).toBe(1)
    expect(d.slices).toHaveLength(1)
    expect(d.slices[0].value).toBe(10_000_000)
    // 종전 줄(전건 합산)은 이 자리에 2,000만원을 그렸다 — 있지도 않은 돈이다.
    expect(d.slices[0].value).not.toBe(20_000_000)
    expect(d.total).toBe(10_000_000)
  })

  it('다른 자산군의 조각이 부풀린 분모에 밀려 작아 보이지 않는다', () => {
    // 연습 1,000만 + 국내주식 1,000만 → 반반이어야 한다.
    const d = drawDonut([paperCoin(), paperCoin(), realStock()])
    const stock = d.slices.find((s) => s.ac === ('stock' as AssetClass))
    expect(stock).toBeDefined()
    expect(stock!.pct).toBeCloseTo(50, 6)
    // 종전에는 연습분이 2,000만으로 서서 국내주식이 33.3% 로 그려졌다.
    expect(stock!.pct).not.toBeCloseTo(33.333, 2)
  })

  it('통화별 묶음(`assetDonutGroups`)도 같은 한 벌을 받는다 — 링과 범례가 안 갈린다', () => {
    const d = drawDonut([paperCoin(), paperCoin(), realStock()])
    const krw = d.groups.find((g) => g.currency === 'KRW')
    expect(krw).toBeDefined()
    expect(krw!.total).toBe(20_000_000)
    expect(krw!.slices.find((s) => s.ac === ('crypto' as AssetClass))!.value).toBe(10_000_000)
  })

  it('«잰 줄» 을 남긴다 — 멎어서 0 인 줄이 잰 줄을 밀어내지 않는다', () => {
    // 같은 계좌라도 도는 인스턴스만 스냅샷을 받는다(백엔드 동기화 루프는 running·paused 만 돈다).
    const stopped = paperCoin({ totalAsset: 0, assetSynced: false, pnlSynced: false, coinConnected: false })
    const d = drawDonut([stopped, paperCoin()])
    expect(d.dropped).toBe(1)
    expect(d.total).toBe(10_000_000)
  })

  it('모의 spot·futures·us_stock·kr_futures 는 뭉치지 않는다 — 한 행으로 쥔다는 근거가 없다', () => {
    for (const ac of ['spot', 'futures', 'us_stock', 'kr_futures']) {
      const row = paperCoin({ assetClass: ac as AssetClass })
      expect(drawDonut([row, { ...row }]).dropped).toBe(0)
    }
  })

  it('코인 모의가 하나뿐인 고객의 도넛은 한 픽셀도 안 바뀐다', () => {
    const d = drawDonut([paperCoin(), realStock()])
    expect(d.dropped).toBe(0)
    expect(sharedPaperAccountTotalNote(d.dropped)).toBeNull()
    expect(d.total).toBe(20_000_000)
  })
})

describe('배선 — 도넛이 그 집합을 실제로 부르는가', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/UnifiedDashboard.tsx'), 'utf-8')
  // 줄바꿈·들여쓰기는 포매터가 언제든 바꾼다 — 그것으로 깨지는 시험은 게이트를
  // 못 믿게 만든다(`ᶜᵖⁿ-b⁵ᵃ¹ᵃ′` 와 같은 병). 공백을 한 칸으로 눌러 놓고 본다.
  const flat = src.replace(/\s+/g, ' ')

  it('조각·소계·묶음 셋이 전부 `countedDonutRows` 를 받는다', () => {
    expect(flat).toContain('const countedDonutRows = donutRows.filter((_, i) => donutKeep[i])')
    expect(flat).toContain('for (const r of countedDonutRows) {')
    expect(flat).toContain('assetDonutGroups( countedDonutRows .filter((r) => r.totalAsset > 0)')
  })

  it('종전의 전건 합산 줄이 한 줄도 안 남았다', () => {
    // `instances` 를 그대로 `assetDonutGroups` 에 넘기던 줄.
    expect(flat).not.toContain('assetDonutGroups( instances')
    // 조각을 만들던 `for (const inst of instances)` + `effAsset(inst)` 짝.
    expect(flat).not.toContain('for (const inst of instances) { const ac = inst.assetClass ?? brokerAssetClass(inst.brokerType) const value = effAsset(inst)')
  })

  it('마스크는 KPI 타일과 같은 한 벌이고 «잰 줄» 판정은 평가금액의 것을 쓴다', () => {
    // 도넛이 그리는 것은 손익이 아니라 평가금액이다 — `assetMeasured` 그대로다.
    expect(flat).toContain('sharedPaperAccountKeep(donutRows, sharedPaperAccountKey, assetMeasured)')
  })

  it('뺀 사유 한 줄이 도넛 각주에도 선다 — 안 적으면 조각이 빠진 것으로 읽힌다', () => {
    expect(flat).toContain('i === 0 ? sharedPaperAccountTotalNote(acDonut.sharedPaperDropped) : null')
  })

  it('아래 인스턴스 표는 종전대로 둘 다 적는다 — 도넛에서만 한 번 센다', () => {
    expect(src).not.toContain('instances.filter((_, i) => donutKeep[i])')
  })
})
