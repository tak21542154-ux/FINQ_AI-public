/**
 * 자산 배분 도넛의 **조각 비중(%)** 을 통화별로 가른다 (조각 ㋿¹⁰⁸ — BACKLOG 의 ㋿¹⁰⁰′).
 *
 * ★고치기 전에 있던 것★ `UnifiedDashboard` 의 자산군 도넛은
 *   `pct = value / total * 100` 이었고 그 `total` 은 자산군을 가리지 않고 더한 합이다.
 *   `effAsset` 이 내는 값은 **계좌 정산 통화 그대로**라(미국주식 USD · 글로벌 현물/선물
 *   USDT · 국내주식·코인 원화마켓 KRW) 키움 1,000만원 + 바이낸스 선물 $10,000 을 쓰는
 *   고객에게 링이 「국내주식 99.9%」로 그려졌다 — 실제로는 달러 쪽이 더 큰 돈이다.
 *   조각 ㋿¹⁰⁰ 이 도넛 **중앙 금액**만 갈랐고 링·범례는 그대로 남아 있었다(§178).
 *
 * ★환율로 합치지 않는다★ 실환율을 못 구하는 시간이 있고(㋿¹⁰²~㋿¹⁰⁷ 이 백엔드에서
 *   확인한 그대로 — 폴백 상수 1,350 이 나온다) 그 값으로 비중을 그리면 **틀린 비중을
 *   틀린 줄 모르고** 보게 된다. 대신 **통화별로 갈라 도넛을 하나씩** 낸다 — 한 통화
 *   안에서의 비중은 환율 없이도 참이다.
 *
 * ★통화가 하나인 고객은 한 픽셀도 바뀌지 않는다★ 그때 이 함수는 종전과 같은 조각·같은
 *   `pct`(= 그 통화 합이 곧 전체 합이다) 하나짜리 묶음을 돌려준다.
 *
 * 통화 판정은 새로 만들지 않는다 — 「총 평가금액」 타일·도넛 중앙이 쓰는
 * `scheduledCurrency`(`sumByCurrency` 와 같은 벌) 를 그대로 부른다.
 */
import { scheduledCurrency } from '../api/backend'
import type { AssetClass } from '../types'

export type AssetDonutRow = { assetClass: AssetClass; value: number; pnl: number }

export type AssetDonutGroupSlice = {
  ac: AssetClass
  value: number
  pnl: number
  /** 비중 % — **같은 통화 안에서만** 계산한다. */
  pct: number
}

export type AssetDonutGroup = {
  currency: 'KRW' | 'USD'
  slices: AssetDonutGroupSlice[]
  /** 이 통화 소계. 통화가 하나면 종전 `total` 과 같다. */
  total: number
}

/** 통화 순서는 「총 평가금액」 타일(`sumByCurrency`)과 같다 — 원화 먼저. */
const ORDER = ['KRW', 'USD'] as const

/**
 * @param rows 도넛에 **실제로 그려진 행**(평가금액 > 0). 자산군이 같은 행은 합친다.
 * @returns 통화별 묶음. 그릴 것이 없으면 빈 배열.
 */
export function assetDonutGroups(rows: AssetDonutRow[]): AssetDonutGroup[] {
  const out: AssetDonutGroup[] = []
  for (const currency of ORDER) {
    const inCur = rows.filter(
      (r) => Number.isFinite(r.value) && r.value > 0 && scheduledCurrency(r.assetClass) === currency,
    )
    if (inCur.length === 0) continue
    const totals = new Map<AssetClass, { value: number; pnl: number }>()
    for (const r of inCur) {
      const prev = totals.get(r.assetClass) ?? { value: 0, pnl: 0 }
      prev.value += r.value
      prev.pnl += Number.isFinite(r.pnl) ? r.pnl : 0
      totals.set(r.assetClass, prev)
    }
    const total = Array.from(totals.values()).reduce((a, x) => a + x.value, 0)
    if (total <= 0) continue
    out.push({
      currency,
      total,
      slices: Array.from(totals.entries())
        .map(([ac, v]) => ({ ac, value: v.value, pnl: v.pnl, pct: (v.value / total) * 100 }))
        .sort((a, b) => b.value - a.value),
    })
  }
  return out
}

/**
 * 통화가 둘 이상이라 도넛을 갈라 그렸을 때 **한 번만** 적는 사유.
 * ★어휘는 이미 있는 것을 쓴다★ 「통화가 달라 …합치지 않습니다」는 「총 평가금액」 타일과
 *  도넛 중앙(`assetDonutTotal.DONUT_TOTAL_MIXED_NOTE`)이 쓰는 그 말이다.
 */
export const DONUT_SPLIT_NOTE =
  '통화가 달라 비중을 통화별로 나눠 그렸습니다 — 환율로 합치지 않습니다.'

/** 도넛 머리말 뒤에 붙일 통화 이름. 통화가 하나면 붙이지 않는다(화면이 안 바뀐다). */
export const CURRENCY_LABELS: Record<'KRW' | 'USD', string> = {
  KRW: '원화',
  USD: '달러',
}
