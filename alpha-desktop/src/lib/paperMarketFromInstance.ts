import type { AssetClass } from '../types'
import type { PaperMarket } from '../api/backend'

/**
 * paperMarketFromInstance — 지금 선택된 인스턴스의 자산군을 모의투자 자산군으로.
 *
 * ★왜 필요한가(2026-11-02 토니 지시)★ 실전 주문창(`OrderPanelRouter.tsx`)은
 * 이미 인스턴스 자산군을 보고 알맞은 패널(주식/코인/파생)을 자동으로 고른다.
 * 그런데 모의투자 패널(`PaperTradingPanel.tsx`)은 인스턴스와 **완전히 분리된**
 * 자기만의 5자산군 탭을 갖고 있었다 — 코인 인스턴스로 옮겨가도 모의투자는
 * 직전에 보던 자산군(예: 국내주식)에 그대로 남아 "인스턴스로 이동하면 그
 * 자산군 주문만 뜨는" 실전의 동작과 어긋났다. "모의투자이던 실전이던 실전과
 * 같이 움직여줘야 한다"는 지시대로, 같은 자산군 판정 결과를 쓴다.
 *
 * ★매핑 못 하는 자산군은 null이다★ 국내 선물옵션(`kr_futures`·`kr_options`)은
 * 모의투자 5자산군(`PaperMarket`)에 대응하는 상품이 없다 — 지어내지 않고
 * null을 내어, 그 회에는 모의투자가 직전 자산군(또는 수동 탭)을 그대로 쓴다.
 */
export function paperMarketFromInstance(
  assetClass: AssetClass | string | null | undefined,
): PaperMarket | null {
  switch (assetClass) {
    case 'stock':
      return 'kr_stock'
    case 'us_stock':
      return 'us_stock'
    case 'crypto':
      return 'crypto'
    case 'spot':
      return 'spot'
    case 'futures':
      return 'futures'
    default:
      // kr_futures · kr_options · 모르는 값 · 없음(null/undefined) — 대응 상품 없음.
      return null
  }
}
