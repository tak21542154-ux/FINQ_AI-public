// @vitest-environment node
// ↑ 이 시험은 소스 글자와 상수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 「종목을 고르라」고 시키는 자리는 **그 자리에서 실제로 고를 수 있어야** 한다.
 *
 * ★왜 이 시험이 있나 — 고객이 실제로 헤맸던 자리다★ 재무/뉴스 칸이
 * 「차트/관심종목/테마에서 종목을 선택하세요」 라고 적었는데, 차트에서는 종목을
 * 고르는 길이 **0곳**이고(그 이름의 머리글도 없다) 「관심종목」 이라는 탭도 없었다.
 * tsc 도 vitest 도 이런 것은 못 잡는다 — 타입도 맞고 화면도 정상으로 그려진다.
 * 그러니 소스에서 직접 센다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  STOCK_SEARCH_PLACEHOLDER, STOCK_PICK_GUIDE_TEXT,
  COIN_SEARCH_PLACEHOLDER, WATCHLIST_COIN_ADD_LABEL, coinPickGuideText,
} from './stockPickGuide'
import { WATCHLIST_TAB_LABEL, STRATEGY_MAIN_TAB_LABEL } from './watchlistTabGuide'

const src = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')
/** 주석을 걷은 소스 — 「그려지는 자리에 있는가」를 재려면 주석은 빼야 한다. */
const code = (rel: string) =>
  src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('★이 조각의 전제 자체★ 차트에서는 종목을 못 고른다', () => {
  it('차트 패널에는 `setSelectedStock` 이 0곳이다', () => {
    for (const rel of ['components/trading/ChartPanelRouter.tsx']) {
      expect(code(rel)).not.toContain('setSelectedStock(')
    }
  })

  it('차트·포트폴리오 패널은 레이아웃에서 «끌 수 있다» — 늘 가리키면 안 된다', () => {
    const screen = code('screens/TradingScreen.tsx')
    expect(screen).toContain('{panels.chart && (')
    expect(screen).toContain('{panels.portfolio && (')
  })

  it('검색칸은 그 게이트 **밖**에 있다 — 실시간 매매 탭이면 늘 선다', () => {
    const screen = code('screens/TradingScreen.tsx')
    // `<StockInfoBar />` 는 `panels.*` 갈래가 시작되기 전 줄에 있다.
    const bar = screen.indexOf('<StockInfoBar />')
    const firstGate = screen.indexOf('{panels.')
    expect(bar).toBeGreaterThan(0)
    expect(bar).toBeLessThan(firstGate)
  })

  it('그 검색칸에서 고르면 실제로 종목이 정해진다', () => {
    expect(code('components/trading/StockInfoBar.tsx')).toContain('setSelectedStock(')
  })
})

describe('STOCK_PICK_GUIDE_TEXT — 화면에 없는 이름을 짚지 않는다', () => {
  it('★종전에 헤매게 하던 두 이름을 더는 안 짚는다★', () => {
    expect(STOCK_PICK_GUIDE_TEXT).not.toContain('차트')
    expect(STOCK_PICK_GUIDE_TEXT).not.toContain('관심종목')
  })

  it('실재하는 자리 둘을 짚는다 — 검색칸과 [관심] 탭', () => {
    expect(STOCK_PICK_GUIDE_TEXT).toContain(`「${STOCK_SEARCH_PLACEHOLDER}」`)
    expect(STOCK_PICK_GUIDE_TEXT).toContain(`[${WATCHLIST_TAB_LABEL}]`)
    expect(STOCK_PICK_GUIDE_TEXT).toContain(`「${STRATEGY_MAIN_TAB_LABEL}」`)
  })
})

describe('이름을 두 벌로 두지 않는다 — 소스로 맞대어 잰다', () => {
  it('검색칸 글자는 `StockInfoBar` 가 그리는 그 안내글자다', () => {
    expect(code('components/trading/StockInfoBar.tsx'))
      .toContain(`: '${STOCK_SEARCH_PLACEHOLDER}'`)
  })

  it('[관심] 탭 글자는 `PortfolioPanel` 이 그리는 그 글자다', () => {
    expect(code('components/trading/PortfolioPanel.tsx'))
      .toContain(`{ id: 'watchlist', label: WATCHLIST_TAB_LABEL }`)
  })

  it('전략매매 탭 글자는 `TradingScreen` 이 그리는 그 글자와 **같다**', () => {
    expect(code('screens/TradingScreen.tsx'))
      .toContain(`{ id: 'strategy', label: '${STRATEGY_MAIN_TAB_LABEL}', icon: '⚙' }`)
  })

  it('재무/뉴스 칸은 이 한 벌을 쓴다 — 종전 인라인 문자열이 남아 있으면 깨진다', () => {
    const panel = code('components/trading/FinancePanel.tsx')
    expect(panel).toContain('STOCK_PICK_GUIDE_TEXT')
    expect(panel).not.toContain('차트/관심종목/테마에서')
  })
})

/* ── 코인 갈래(조각 ᵈʳᵛ-o¹ᵇ¹⁵ᵃ) ──────────────────────────────────────────────
   주식 갈래와 같은 물음을 코인에도 던진다 — ⑴ 그 이름이 그려지는가 ⑵ 게이트 뒤인가
   ⑶ **그 자리에서 시킨 일을 할 수 있는가**. 셋째가 코인에서는 갈린다(원화 ↔ USDT). */
describe('★코인 갈래의 전제★ 코인을 고를 수 있는 자리는 어디인가', () => {
  it('검색칸은 코인 인스턴스에서 «코인용 글자» 를 그린다', () => {
    expect(code('components/trading/StockInfoBar.tsx'))
      .toContain(`isCoin ? '${COIN_SEARCH_PLACEHOLDER}'`)
  })

  it('[관심] 탭의 코인 담기는 **업비트 원화마켓뿐**이다 — 글로벌엔 못 짚는다', () => {
    const panel = code('components/trading/PortfolioPanel.tsx')
    expect(panel).toContain(`{ id: 'crypto', label: '${WATCHLIST_COIN_ADD_LABEL}' }`)
    expect(panel).toContain('업비트 원화마켓 종목입니다')
  })

  it('담아 둔 줄을 누르면 실제로 종목이 정해진다', () => {
    expect(code('components/trading/PortfolioPanel.tsx')).toContain('setSelectedStock({ code, name')
  })

  it('「전략매매」 탭 왼쪽 표는 코인 인스턴스에서도 조건 없이 선다', () => {
    const screen = code('screens/TradingScreen.tsx')
    // 그 탭줄 표에 `isCoin` 갈래가 0곳이다(코인이라고 탭이 사라지지 않는다).
    const tabs = screen.slice(screen.indexOf('const MAIN_TABS'), screen.indexOf('export default'))
    expect(tabs).not.toContain('isCoin')
  })
})

describe('coinPickGuideText — 거기서 못 하는 자리를 짚지 않는다', () => {
  it('원화 거래소: 검색칸과 [관심] 탭 둘 다 짚는다', () => {
    const t = coinPickGuideText(false)
    expect(t).toContain(`「${COIN_SEARCH_PLACEHOLDER}」`)
    expect(t).toContain(`[${WATCHLIST_TAB_LABEL}]`)
    expect(t).toContain(`[${WATCHLIST_COIN_ADD_LABEL}]`)
    expect(t).toContain(`「${STRATEGY_MAIN_TAB_LABEL}」`)
  })

  it('★글로벌(USDT): 원화마켓만 담는 [관심] 탭을 안 짚는다★', () => {
    const t = coinPickGuideText(true)
    expect(t).toContain(`「${COIN_SEARCH_PLACEHOLDER}」`)
    expect(t).not.toContain(WATCHLIST_COIN_ADD_LABEL)
    expect(t).not.toContain(STRATEGY_MAIN_TAB_LABEL)
  })

  it('주식 갈래의 글자를 코인에 그대로 쓰지 않는다', () => {
    expect(coinPickGuideText(false)).not.toContain(STOCK_SEARCH_PLACEHOLDER)
  })

  it('시세정보 칸이 이 한 벌을 쓴다 — 사유 없는 빈 줄로 되돌아가면 깨진다', () => {
    const panel = code('components/trading/FinancePanel.tsx')
    expect(panel).toContain('coinPickGuideText(isGlobalCoin)')
    expect(panel).not.toContain("emptyBox('코인 종목을 선택하면 정보가 표시됩니다')")
  })
})
