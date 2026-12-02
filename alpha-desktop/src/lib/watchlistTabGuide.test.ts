// @vitest-environment node
// ↑ 이 시험은 소스 글자와 상수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  WATCHLIST_TAB_LABEL, STRATEGY_MAIN_TAB_LABEL, WATCHLIST_EMPTY_SCAN_TEXT,
} from './watchlistTabGuide'

const src = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')
/** 주석을 걷은 소스 — 「그려지는 자리에 있는가」를 재려면 주석은 빼야 한다. */
const code = (rel: string) =>
  src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('WATCHLIST_EMPTY_SCAN_TEXT — 가리키는 자리가 화면에 **실제로 있는가**', () => {
  it('★이 조각의 알맹이★ 「포트폴리오」를 더는 가리키지 않는다', () => {
    expect(WATCHLIST_EMPTY_SCAN_TEXT).not.toContain('포트폴리오')
  })

  it('PC 에는 「포트폴리오」라는 탭·패널 머리글이 없다 — 이 조각의 전제 자체', () => {
    // `PortfolioPanel` 의 탭줄은 일곱 개뿐이고 그 위에 머리글이 0줄이다.
    const panel = code('components/trading/PortfolioPanel.tsx')
    expect(panel).not.toContain('포트폴리오')
    // 상단 메인 탭줄에도 그 이름이 없다.
    const screen = code('screens/TradingScreen.tsx')
    expect(screen.match(/label: '[^']*포트폴리오/)).toBeNull()
  })

  it('종전 문장의 결은 그대로다 — 무엇을 해야 하는지만 적는다', () => {
    expect(WATCHLIST_EMPTY_SCAN_TEXT.startsWith('관심종목이 없습니다.')).toBe(true)
    expect(WATCHLIST_EMPTY_SCAN_TEXT).toContain('종목을 담아 주세요')
    expect(WATCHLIST_EMPTY_SCAN_TEXT).not.toContain('다시 시도')
  })

  it('가리키는 두 이름이 안내 안에 그대로 선다', () => {
    expect(WATCHLIST_EMPTY_SCAN_TEXT).toContain(`「${STRATEGY_MAIN_TAB_LABEL}」`)
    expect(WATCHLIST_EMPTY_SCAN_TEXT).toContain(`[${WATCHLIST_TAB_LABEL}]`)
  })
})

describe('이름을 두 벌로 두지 않는다 — 소스로 맞대어 잰다', () => {
  it('관심 탭 글자는 `PortfolioPanel` 이 이 상수로 그린다(손으로 적은 사본 0건)', () => {
    const panel = code('components/trading/PortfolioPanel.tsx')
    expect(panel).toContain("{ id: 'watchlist', label: WATCHLIST_TAB_LABEL }")
    expect(panel).not.toContain("{ id: 'watchlist', label: '관심' }")
  })

  it('전략매매 탭 글자는 `TradingScreen` 이 그리는 그 글자와 **같다**', () => {
    // `MAIN_TABS` 는 `mainTabEntry` 시험이 글자 리터럴로 파싱하는 자리라 상수로 빼지
    // 않았다 — 대신 두 값이 갈리지 않는지를 여기서 소스로 맞대어 잰다.
    const screen = code('screens/TradingScreen.tsx')
    expect(screen).toContain(`{ id: 'strategy', label: '${STRATEGY_MAIN_TAB_LABEL}', icon: '⚙' }`)
  })

  it('그 탭에는 `PortfolioPanel` 이 **조건 없이** 선다 — 「가도 없는」 회가 없다는 근거', () => {
    const screen = code('screens/TradingScreen.tsx')
    // 실시간 매매 쪽 한 자리는 `panels.portfolio &&` 로 꺼질 수 있어 가리키지 않았다.
    expect(screen).toContain('{panels.portfolio && (')
    // 전략매매 갈래 안에는 그 게이트 없이 패널이 그대로 있다.
    const strategyBlock = screen.split("{mainTab === 'strategy' && (")[1]?.split("{mainTab === 'scheduled'")[0] ?? ''
    expect(strategyBlock).toContain('<PortfolioPanel />')
    expect(strategyBlock).not.toContain('panels.portfolio')
  })

  it('조건검색은 이 한 벌을 쓴다 — 종전 인라인 문자열이 남아 있으면 깨진다', () => {
    const panel = code('components/condition/ConditionSearchPanel.tsx')
    expect(panel).toContain('failScan(WATCHLIST_EMPTY_SCAN_TEXT, false)')
    expect(panel).not.toContain('포트폴리오 > 관심 탭')
  })
})
