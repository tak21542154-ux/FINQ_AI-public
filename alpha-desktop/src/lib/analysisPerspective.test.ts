import { describe, expect, it } from 'vitest'
import { PERSPECTIVE_OPTIONS, perspectiveParam } from './analysisPerspective'

/**
 * 분석 관점(렌즈) 목록 — 모달 드롭다운의 재료.
 *
 * ★왜 못박나★ id·label 은 백엔드 `stock_analysis_ai.PERSPECTIVES` 와 짝이다.
 * 한쪽만 바뀌면 고객이 고른 관점이 백엔드에서 **조용히 기본 종합분석으로 접힌다**
 * (모르는 값 fallback — 400 이 아니라서 화면에는 아무 일도 없던 것처럼 보인다).
 * 그래서 id 여덟 개를 여기서 다시 센다.
 */
describe('analysisPerspective — 관점(렌즈) 목록', () => {
  it('백엔드 PERSPECTIVES 와 같은 id 8개를 싣는다', () => {
    expect(PERSPECTIVE_OPTIONS.map((o) => o.id)).toEqual([
      'buffett', 'lynch', 'munger', 'livermore', 'soros', 'bogle', 'graham', 'marks',
    ])
  })

  it('라벨은 「이름 · 테마」 꼴이고 서로 겹치지 않는다', () => {
    const labels = PERSPECTIVE_OPTIONS.map((o) => o.label)
    for (const l of labels) {
      expect(l).toContain(' · ') // 관점은 인물의 주장이 아니라 렌즈 이름이다 — 그 형식
      expect(l.trim()).toBe(l)
    }
    expect(new Set(labels).size).toBe(labels.length)
  })

  it("빈값은 싣지 않는다 — '' 는 기본 종합분석이다", () => {
    expect(perspectiveParam('')).toBeUndefined()
    expect(perspectiveParam('   ')).toBeUndefined()
    expect(perspectiveParam('buffett')).toBe('buffett')
  })
})
