/**
 * assetClassLabel — 화면에 적을 **자산군 이름 한 벌** (순수 · PC)
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ⁶)★ 추측 0건, PC 소스와 백엔드로 셌다.
 *
 * 폰은 조각 15·16(`590a72739`·`d2105acc1`)에서 자산군 이름을 한 벌로 모았는데
 * **PC 전략마켓만 그대로 남아 있었다** — 그것도 한 칸은 다른 시장을 가리켰다:
 *
 *   · `MarketplacePanel.tsx:46 futures: '해외선물'`
 *     이 코드베이스의 `futures` 는 **코인 선물**이다. 백엔드
 *     `app/adapters/unified_registry.py:94`(`CCXT_BROKERS = {tapbit, bybit, okx,
 *     binance, binance_futures}`) · `:310`(`if ac == "futures": … CCXTAdapter`)
 *     가 CCXT 거래소로 보낸다. CME 같은 해외선물을 태우는 어댑터는 **없다.**
 *     즉 전략마켓 배지가 코인 선물 전략을 「해외선물」이라 부르고 있었다.
 *   · `us_stock: '미국주식'` — PC 의 다수 화면은 「해외주식」이다(자산군 표 셋 ·
 *     조건검색 배지 · 담은종목 배지 · 등록확인 · 모의계좌 메타). 아직 「미국주식」인
 *     곳이 둘 남아 있다(`components/analysis/InvestmentDashboard.tsx:35` 토글 ·
 *     `lib/manualOrderConfirm.ts:130`) — 이 회차의 범위 밖이라 손대지 않았다.
 *   · `crypto`/`spot` 을 「코인」 하나로 뭉쳐 국내 거래소 전략과 해외 현물 전략이
 *     배지로 구분되지 않았다.
 *
 * ★이름을 지어내지 않았다 — 이미 PC 에 있는 다수 표기를 옮겼다★
 * PC 안에 7개 자산군을 다 적은 표가 셋 있고(`Record<AssetClass, string>` 이라
 * tsc 가 빠진 칸을 막는다) 값은 `crypto` 한 칸만 갈렸다:
 *   · `components/modals/DailyLaunchModal.tsx:44`      crypto '코인(KR)'
 *   · `components/trading/AssetAllocationChart.tsx:28` crypto '코인(KR)'
 *   · `components/trading/UnifiedDashboard.tsx:63`     crypto '코인 KR'
 * 나머지 여섯 칸은 글자까지 같다(국내주식·해외주식·코인 현물·코인 선물·
 * 국내 선물·국내 옵션). `crypto` 는 **폰과 같은 말**이 되도록 `코인 KR` 을 골랐다
 * (`alpha-mobile/src/lib/assetClassLabel.ts` · PC 메인 대시보드도 이 표기다) —
 * 같은 계좌를 PC 와 폰이 다르게 부르면 안 된다.
 *
 * ★2026-09-26 (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ ⑴) — 그 세 표를 이 한 벌로 갈아끼웠다★
 * 위에 적힌 대로 `crypto` 한 칸이 갈려 있어, **같은 업비트 계좌**가 아침 시작 창과
 * 자산배분 도넛에서는 「코인(KR)」, 메인 대시보드 표와 폰에서는 「코인 KR」로 불렸다.
 * 이제 네 자리가 이 표 하나를 부른다 ::
 *   · `components/modals/DailyLaunchModal.tsx`      (계좌 배지)
 *   · `components/trading/AssetAllocationChart.tsx` (도넛 범례)
 *   · `components/trading/UnifiedDashboard.tsx`     (계좌 표 · AI 조언 페이로드)
 *   · `components/marketplace/MarketplacePanel.tsx` (전략마켓 배지 — 종전부터)
 * ★tsc 의 「빠진 칸」 그물은 사라지지 않고 **여기로 옮겨 왔다**★ 이 표가
 * `Record<AssetClass, string>` 이라, 자산군이 늘면 세 화면이 아니라 이 한 줄에서
 * 먼저 막힌다. 느슨한 조회(조건식 `universe` 등 표 밖의 값)는 아래
 * `assetClassLabelOrNull` 한 곳에서만 넓힌다.
 *
 * ★모르는 값은 지어내지 않는다(§178)★ 표에 없으면 서버가 준 값을 그대로 적는다.
 * '기타'·'주식' 으로 뭉개면 고객이 무엇을 보고 있는지 알 수 없게 된다.
 */

import type { AssetClass } from '../types'

/**
 * 화면에 적을 자산군 이름 — PC 한 벌.
 *
 * ★`Record<AssetClass, …>` 로 못박는다★ 자산군이 늘면 여기서 tsc 가 먼저 막는다.
 * (종전 `Record<string, …>` 는 빠진 칸을 조용히 통과시켜 배지에 영문 코드가
 *  그대로 찍히는 길을 열어 뒀다 — 그 그물을 세 화면에서 여기로 모았다.)
 */
export const ASSET_CLASS_NAMES: Record<AssetClass, string> = {
  stock: '국내주식',
  us_stock: '해외주식',
  crypto: '코인 KR',
  spot: '코인 현물',
  futures: '코인 선물',
  kr_futures: '국내 선물',
  kr_options: '국내 옵션',
}

/** 아는 이름이면 그것, 모르면 `null`. '이 자산군' 같은 대체어가 필요한 자리용. */
export function assetClassLabelOrNull(ac: string | null | undefined): string | null {
  const id = (ac ?? '').trim()
  if (!id) return null
  // 표는 7칸으로 못박혀 있고, 여기 오는 값은 서버 문자열이다 — 표 밖의 값은 `null`.
  return (ASSET_CLASS_NAMES as Record<string, string>)[id.toLowerCase()] ?? null
}

/**
 * 화면에 적을 자산군 이름. 모르면 **지어내지 않고** 내부 코드를 그대로 적는다.
 * 값이 아예 없으면 빈 문자열이다(없는 칸을 '-' 로 채우지 않는다).
 */
export function assetClassLabel(ac: string | null | undefined): string {
  const id = (ac ?? '').trim()
  if (!id) return ''
  return assetClassLabelOrNull(id) ?? id
}

/**
 * 전략마켓에만 있는 값 — 자산군 코드가 아니라 **조건식의 대상(universe)** 이다.
 * (`MarketplaceConditionPayload.universe` = 'stock' | 'coin' | 'all')
 * 'stock' 은 위 자산군 표에도 있어 그쪽 이름을 쓴다. 여기 둘은 표에 없는 것만이다.
 */
const CONDITION_UNIVERSE_NAMES: Record<string, string> = {
  coin: '코인',        // 특정 거래소가 아니라 '코인 전반' — crypto/spot/futures 와 다른 층위다
  all: '주식+코인',
}

/**
 * 자산군 표기 — 전략(`asset_class` 7종)과 조건식(`universe`) 값을 모두 수용.
 *
 * 배지 자리라 값이 아예 없으면 `-` 다(빈 알약이 뜨지 않게 — 종전 그대로).
 * 폰 `alpha-mobile/src/lib/marketplace.ts:marketAssetLabel` 과 같은 규칙이다.
 */
export function marketAssetLabel(ac?: string | null): string {
  const id = (ac ?? '').trim()
  if (!id) return '-'
  const key = id.toLowerCase()
  // 모르면 지어내지 않고 서버가 준 값을 그대로 적는다(§178).
  return assetClassLabelOrNull(key) ?? CONDITION_UNIVERSE_NAMES[key] ?? id
}
