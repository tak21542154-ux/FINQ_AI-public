import type { PaperMarket } from '../api/backend'

/**
 * paperFollowCode — 모의투자 주문창이 주문할 종목 = **메인 화면에서 고른 종목** 하나뿐.
 *
 * ★왜 (2026-11-14 토니)★ 주문창 안에 종목 검색칸·종목 목록·호가창이 또 있어서
 * 메인 화면과 **다른 종목**이 주문창에 뜰 수 있었다. "주문창이기 때문에 다른 종목이
 * 뜨는건 안 된다" — 주문창은 자기 종목을 고르지 않는다.
 *
 * 메인 종목 코드를 그 자산군의 모의 코드 꼴로 맞춘다. 꼴이 맞지 않으면(예: 코인 탭인데
 * 메인이 국내주식 코드) 빈 문자열 — 다른 종목을 지어내 주문하지 않는다(§178).
 *   kr_stock  `005930`
 *   crypto    `KRW-BTC`
 *   us_stock  `AAPL` · `BRK.B`
 *   spot/futures `BTC/USDT` (메인이 `BTCUSDT`·`BTC-USDT` 로 주어도 같은 종목)
 */
export function paperFollowCode(market: PaperMarket, mainCode: string | null | undefined): string {
  const c = (mainCode ?? '').trim().toUpperCase()
  if (!c) return ''
  switch (market) {
    case 'kr_stock':
      return /^[0-9A-Z]{6}$/.test(c) && /\d/.test(c) ? c : ''
    case 'crypto':
      return /^KRW-[0-9A-Z]+$/.test(c) ? c : ''
    case 'us_stock':
      return /^[A-Z]{1,6}([.-][A-Z])?$/.test(c) ? c : ''
    case 'spot':
    case 'futures': {
      const m = /^([0-9A-Z]+?)[/-]?USDT$/.exec(c)
      return m && m[1] ? `${m[1]}/USDT` : ''
    }
    default:
      return ''
  }
}
