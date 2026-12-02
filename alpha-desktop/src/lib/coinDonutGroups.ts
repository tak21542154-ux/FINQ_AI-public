/**
 * 코인별 도넛의 **조각(비중·금액) 자체**를 통화별로 가른다 (조각 ㋿¹¹⁰ — BACKLOG 의 ㋿¹⁰⁹′).
 *
 * ★고치기 전에 있던 것★ `UnifiedDashboard` 의 코인별 도넛(`coinDonut`)은 `isCoinAsset`
 *   = `crypto`(원화마켓)·`spot`·`futures`(달러) 인스턴스의 보유를 **자산군을 안 보고**
 *   심볼별로 더했다. 조각 값 `h.eval_krw` 는 이름과 달리 바이낸스에서는 `qty * eval_price`
 *   (USDT)다(`alpha-backend/app/api/routes/instances.py:745`). 그래서 업비트(원) +
 *   바이낸스(USDT)를 같이 쓰는 고객의 「보유 자산 (코인별 비중)」은
 *   링·범례 `pct` 도, 중앙 「총 평가금액」도 원과 달러를 1:1 로 더한 수였다.
 *   조각 ㋿¹⁰⁹ 가 중앙 **손익률(%)** 만 막았고 조각 값은 그대로 남아 있었다(§178).
 *
 * ★환율로 합치지 않는다★ 실환율을 못 구하는 시간이 있고(㋿¹⁰²~㋿¹⁰⁷ 이 백엔드에서
 *   확인한 그대로 — 폴백 상수 1,350 이 나온다) 그 값으로 비중을 그리면 **틀린 비중을
 *   틀린 줄 모르고** 보게 된다. 자산군 도넛(`assetDonutGroups`, 조각 ㋿¹⁰⁸)이 정한 것과
 *   **같은 방식**으로 통화별 도넛을 하나씩 낸다 — 한 통화 안에서의 비중은 환율 없이 참이다.
 *
 * ★통화가 하나인 고객은 한 픽셀도 바뀌지 않는다★ 그때 이 함수는 종전 `coinDonut` 과
 *   같은 심볼 합산·같은 정렬·같은 `pct`·같은 색(팔레트 순서)의 묶음 하나를 돌려준다.
 *
 * ★판정을 새로 만들지 않는다★ 통화는 「총 평가금액」 타일·자산군 도넛이 쓰는
 *   `scheduledCurrency`(`sumByCurrency` 와 같은 벌) 그대로다.
 */
import { scheduledCurrency } from '../api/backend'
import type { AssetClass } from '../types'
import type { GenericSlice } from '../components/trading/AssetAllocationChart'

/** 보유 한 건 — 어느 인스턴스(=어느 통화)의 것인지까지 함께 넘긴다. */
export type CoinDonutRow = {
  /** 보유가 달린 인스턴스의 자산군. 통화 판정에만 쓴다. */
  assetClass: AssetClass
  /** 코인 심볼(`CryptoHolding.currency` — 'BTC' 같은 티커다). */
  symbol: string
  /** 평가금액. **인스턴스 정산 통화 그대로**다(필드 이름이 `eval_krw` 라도). */
  value: number
  /** 평가손익. 매수가 미상이면 0 — 종전 `holdingPnl` 규약 그대로다. */
  pnl: number
}

export type CoinDonutGroup = {
  currency: 'KRW' | 'USD'
  slices: GenericSlice[]
  /** 이 통화 소계. 통화가 하나면 종전 `coinDonut.total` 과 같다. */
  total: number
}

/** 통화 순서는 「총 평가금액」 타일(`sumByCurrency`)·자산군 도넛과 같다 — 원화 먼저. */
const ORDER = ['KRW', 'USD'] as const

/**
 * @param rows    보유 전건. 평가금액이 0 이하인 건은 종전과 같이 뺀다(도넛 조각이 안 생긴다).
 * @param palette 조각 색. 통화 안에서 큰 순서대로 순환한다 — 종전과 같은 규칙이다.
 * @returns 통화별 묶음. 그릴 것이 없으면 빈 배열.
 */
export function coinDonutGroups(rows: CoinDonutRow[], palette: string[]): CoinDonutGroup[] {
  const out: CoinDonutGroup[] = []
  for (const currency of ORDER) {
    const bySym = new Map<string, { value: number; pnl: number }>()
    for (const r of rows) {
      if (!Number.isFinite(r.value) || r.value <= 0) continue
      if (scheduledCurrency(r.assetClass) !== currency) continue
      const prev = bySym.get(r.symbol) ?? { value: 0, pnl: 0 }
      prev.value += r.value
      prev.pnl += Number.isFinite(r.pnl) ? r.pnl : 0
      bySym.set(r.symbol, prev)
    }
    const total = Array.from(bySym.values()).reduce((a, x) => a + x.value, 0)
    if (total <= 0) continue
    out.push({
      currency,
      total,
      slices: Array.from(bySym.entries())
        .sort((a, b) => b[1].value - a[1].value)
        .map(([sym, v], i) => ({
          key: sym,
          label: sym,
          color: palette[i % palette.length],
          value: v.value,
          pct: (v.value / total) * 100,
          pnl: v.pnl,
        })),
    })
  }
  return out
}

/**
 * '보유 코인 상세' 표를 통화별로 갈라 적었을 때 표 아래 **한 번만** 적는 사유 (조각 ㋿¹¹¹).
 *
 * ★왜 필요한가★ 갈라 그리면 같은 심볼이 표에 **두 번** 나온다(업비트 BTC 행 + 바이낸스
 *   BTC 행). 이유를 안 적으면 고객은 중복으로 읽고 어느 쪽이 맞는지 의심한다.
 * ★도넛 각주(`DONUT_SPLIT_NOTE`)와 문장을 나눈 이유★ 그쪽은 **비중(%)** 을 나눈 사유고
 *   이 표에는 비중 열이 없다. 같은 말을 두 자리에 붙이면 한쪽이 화면에 없는 것을 설명한다.
 * 묶음이 하나면 상위가 `null` 을 넘겨 각주 자체를 안 그린다 — 없는 각주를 만들지 않는다.
 */
export const COIN_TABLE_SPLIT_NOTE =
  '통화가 달라 계좌를 통화별로 나눠 적었습니다 — 같은 코인이 통화마다 한 행씩 나옵니다. 환율로 합치지 않습니다.'
