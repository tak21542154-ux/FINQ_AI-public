/**
 * paperInfoRelocated.test.ts — 모의투자 안내 3종이 주문창 밖(타이틀바)으로
 * 실제로 옮겨졌는가 (2026-11-02 토니 지시).
 *
 * 이 저장소 관례대로 — 판정만 두면 초록불이 나는 종류의 "배선이 실제로
 * 있는가"를 소스 그렙으로 못박는다(`notificationsStaleSource.test.ts` 류).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const PANEL = readFileSync(
  resolve(__dirname, '../components/trading/PaperTradingPanel.tsx'),
  'utf-8',
)
const TITLEBAR = readFileSync(resolve(__dirname, '../components/TitleBar.tsx'), 'utf-8')
const MODAL = readFileSync(
  resolve(__dirname, '../components/trading/PaperInfoModal.tsx'),
  'utf-8',
)

describe('주문창(PaperTradingPanel) 안에는 더 이상 없다', () => {
  it('세 컴포넌트를 더 이상 불러오지 않는다', () => {
    expect(PANEL).not.toContain("from './PaperDisclosures'")
    expect(PANEL).not.toContain("from './PaperMarketCompare'")
    expect(PANEL).not.toContain("from './PaperGoLive'")
  })

  it('세 컴포넌트를 더 이상 그리지 않는다', () => {
    expect(PANEL).not.toMatch(/<PaperDisclosures\b/)
    expect(PANEL).not.toMatch(/<PaperMarketCompare\b/)
    expect(PANEL).not.toMatch(/<PaperGoLive\b/)
  })
})

describe('타이틀바에 작은 버튼 셋으로 옮겨졌다', () => {
  it('라이선스 배지가 있는 왼쪽 자리에 버튼 셋이 있다', () => {
    expect(TITLEBAR).toContain('실전과 다른 점')
    expect(TITLEBAR).toContain('자산군별 비교')
    expect(TITLEBAR).toContain('실전 전환')
  })

  it('버튼이 각각의 모달을 연다', () => {
    expect(TITLEBAR).toContain('setShowPaperDiffers(true)')
    expect(TITLEBAR).toContain('setShowPaperCompare(true)')
    expect(TITLEBAR).toContain('setShowPaperGoLive(true)')
    expect(TITLEBAR).toContain('<PaperDiffersModal')
    expect(TITLEBAR).toContain('<PaperCompareModal')
    expect(TITLEBAR).toContain('<PaperGoLiveModal')
  })

  it('로그인 전(screen !== main)에는 뜨지 않는다 — 로그인 화면에 주문 안내가 설 자리는 없다', () => {
    const idx = TITLEBAR.indexOf('실전과 다른 점')
    const before = TITLEBAR.slice(Math.max(0, idx - 500), idx)
    expect(before).toContain("screen === 'main'")
  })
})

describe('내용은 그대로 옮겨졌다 — 지어낸 창이 아니다', () => {
  it('세 모달이 실제 컴포넌트를 그대로 쓴다(내용 재구현 아님)', () => {
    expect(MODAL).toContain('import PaperDisclosures from \'./PaperDisclosures\'')
    expect(MODAL).toContain('import PaperMarketCompare from \'./PaperMarketCompare\'')
    expect(MODAL).toContain('import PaperGoLive from \'./PaperGoLive\'')
  })

  it('버튼을 눌러 연 창은 곧바로 펼쳐져 있다 — 접힌 아코디언을 또 펼치라고 하지 않는다', () => {
    expect(MODAL).toContain('<PaperDisclosures market={market} defaultOpen />')
    expect(MODAL).toContain('<PaperMarketCompare defaultOpen />')
    expect(MODAL).toContain('<PaperGoLive defaultOpen />')
  })
})
