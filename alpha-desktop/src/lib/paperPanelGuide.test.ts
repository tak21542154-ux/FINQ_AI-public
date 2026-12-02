// @vitest-environment node
// ↑ 이 시험은 소스 글자와 상수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  PAPER_PANEL_NAME, TRADING_MAIN_TAB_LABEL, SETTINGS_BUTTON_NAME,
  LAYOUT_ENTRY_NAME, ORDER_PANEL_SWITCH_NAME, PAPER_MODE_SWITCH_NAME,
  paperPanelShown, paperBuyGuideText,
} from './paperPanelGuide'

const src = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')
/** 주석을 걷은 소스 — 「그려지는 자리에 있는가」를 재려면 주석은 빼야 한다. */
const code = (rel: string) =>
  src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const ON = { orderPanel: true, paperTrading: true }
const OFF = { orderPanel: true, paperTrading: false }
const BOTH_OFF = { orderPanel: false, paperTrading: false }

describe('paperPanelShown — 두 스위치가 «다» 켜져야 선다', () => {
  it('둘 다 켜진 회에만 참이다', () => {
    expect(paperPanelShown(ON)).toBe(true)
    expect(paperPanelShown(OFF)).toBe(false)
    expect(paperPanelShown({ orderPanel: false, paperTrading: true })).toBe(false)
    expect(paperPanelShown(BOTH_OFF)).toBe(false)
  })

  it('★이 조각의 전제 자체★ 주문판은 그 두 게이트 안에서만 그려진다', () => {
    const screen = code('screens/TradingScreen.tsx')
    expect(screen).toContain('{panels.orderPanel && (')
    expect(screen).toContain('{panels.paperTrading ? <PaperTradingPanel /> : <OrderPanelRouter />}')
  })

  it('★모의투자 모드는 기본이 «꺼짐» 이다 — 그래서 늘 가리키면 안 된다★', () => {
    const store = code('store/useLayoutStore.ts')
    expect(store).toMatch(/DEFAULT_PANELS[\s\S]*?paperTrading: false/)
  })
})

describe('paperBuyGuideText — «설 때» 와 «안 설 때» 를 가른다', () => {
  it('서 있는 회에는 그 이름과 탭만 짚는다(켜라는 말을 하지 않는다)', () => {
    const t = paperBuyGuideText(ON)
    expect(t).toContain(`「${TRADING_MAIN_TAB_LABEL}」 탭`)
    expect(t).toContain(`「${PAPER_PANEL_NAME}」`)
    expect(t).not.toContain(PAPER_MODE_SWITCH_NAME)
    expect(t).not.toContain(SETTINGS_BUTTON_NAME)
  })

  it('★이 조각의 알맹이★ 꺼진 회에는 «꺼져 있다» 와 «켜는 자리» 를 말한다', () => {
    const t = paperBuyGuideText(OFF)
    expect(t).toContain('꺼져 있습니다')
    expect(t).toContain(`[${SETTINGS_BUTTON_NAME}]`)
    expect(t).toContain(`[${LAYOUT_ENTRY_NAME}]`)
    expect(t).toContain(`「${PAPER_MODE_SWITCH_NAME}」`)
  })

  it('주문 열까지 꺼 둔 회에는 켤 스위치를 «둘 다» 적는다', () => {
    const t = paperBuyGuideText(BOTH_OFF)
    expect(t).toContain(`「${ORDER_PANEL_SWITCH_NAME}」`)
    expect(t).toContain(`「${PAPER_MODE_SWITCH_NAME}」`)
    // 주문 열이 켜져 있는 회에 없는 스위치를 켜라고 하지 않는다.
    expect(paperBuyGuideText(OFF)).not.toContain(`「${ORDER_PANEL_SWITCH_NAME}」`)
  })

  it('어느 회에도 증권사 계좌라는 다른 길이 남아 있다', () => {
    for (const p of [ON, OFF, BOTH_OFF]) {
      expect(paperBuyGuideText(p)).toContain('증권사 계좌를 연결')
    }
  })
})

describe('이름을 두 벌로 두지 않는다 — 소스로 맞대어 잰다', () => {
  it('「모의투자」 머리글은 `PaperTradingPanel` 이 그리는 그 글자다', () => {
    expect(code('components/trading/PaperTradingPanel.tsx'))
      .toContain(`>${PAPER_PANEL_NAME}</span>`)
  })

  it('실시간 매매 탭 글자는 `TradingScreen` 이 그리는 그 글자와 **같다**', () => {
    // `MAIN_TABS` 는 `mainTabEntry` 시험이 글자 리터럴로 파싱하는 자리라 상수로 빼지
    // 않았다 — 대신 두 값이 갈리지 않는지를 여기서 소스로 맞대어 잰다.
    expect(code('screens/TradingScreen.tsx'))
      .toContain(`{ id: 'trading', label: '${TRADING_MAIN_TAB_LABEL}', icon: '📈' }`)
  })

  it('설정 버튼·레이아웃 진입 글자는 실제로 그려지는 그것이다', () => {
    expect(code('components/TitleBar.tsx')).toContain(SETTINGS_BUTTON_NAME)
    expect(code('components/settings/AccessibilitySettings.tsx')).toContain(LAYOUT_ENTRY_NAME)
  })

  it('두 스위치 이름은 `LayoutModal` 의 `PANEL_LABELS` 머리말과 같다', () => {
    const modal = code('components/modals/LayoutModal.tsx')
    expect(modal).toContain(`orderPanel: '${ORDER_PANEL_SWITCH_NAME}`)
    expect(modal).toContain(`paperTrading: '${PAPER_MODE_SWITCH_NAME}`)
  })

  it('조건검색은 이 한 벌을 쓴다 — 종전 인라인 문자열이 남아 있으면 깨진다', () => {
    const panel = code('components/condition/ConditionSearchPanel.tsx')
    expect(panel).toContain('paperBuyGuideText(panels)')
    expect(panel).not.toContain('모의투자에서 매수하거나')
  })
})
