/**
 * paperFollowsInstance.test.ts — 모의투자(PaperTradingPanel)가 실전 주문창과
 * 같은 길로 자산군을 읽는가 (2026-11-02 토니 지시 — "인스턴스로 이동하면
 * 모의투자이던 실전이던 실전과 같이 움직여야 한다").
 *
 * 이 저장소 관례대로 — 소스 그렙으로 배선이 실제로 있는지 못박는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const PANEL = readFileSync(
  resolve(__dirname, '../components/trading/PaperTradingPanel.tsx'),
  'utf-8',
)

describe('모의투자가 인스턴스 탭을 따라 자산군을 바꾼다', () => {
  it('실전 라우터(OrderPanelRouter)와 같은 판정 함수를 부른다', () => {
    expect(PANEL).toContain("from '../../lib/paperMarketFromInstance'")
    expect(PANEL).toContain("from '../../types'")
    expect(PANEL).toContain('activeAssetClassOf(activeInstance)')
  })

  it('인스턴스가 바뀌는 자리(activeInstanceId)에만 건다 — 다른 값마다 매매 중이던 것을 잃지 않는다', () => {
    const idx = PANEL.indexOf('paperMarketFromInstance(activeAssetClassOf(activeInstance))')
    expect(idx).toBeGreaterThan(-1)
    const after = PANEL.slice(idx, idx + 400)
    expect(after).toMatch(/\[activeInstanceId\]\)/)
  })

  it('대응 상품이 없는 자산군이면(null) 자산군을 바꾸지 않는다 — 지어내지 않는다', () => {
    const idx = PANEL.indexOf('const resolved = paperMarketFromInstance')
    const block = PANEL.slice(idx, idx + 200)
    expect(block).toContain('if (resolved)')
  })
})
