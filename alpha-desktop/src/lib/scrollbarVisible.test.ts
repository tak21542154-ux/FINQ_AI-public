// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * 스크롤바가 «보이는» 상태로 남아 있는지 못박는다 (조각 ˢᵇᵃʳ).
 *
 * 왜 소스를 읽나: 이건 CSS 한 벌이라 함수로 감쌀 것이 없다. jsdom 은 레이아웃이
 * 없어 실제 스크롤바를 재지 못한다(실측은 `_press_sbar.cjs` 가 실앱으로 했다).
 * 그래서 되돌아가는 것만 막는다 — 종전 값(4px · navy 트랙 · navy 썸)으로 돌아오면
 * 「더 아래에 있다」를 말하는 표시가 다시 사라진다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const css = readFileSync(join(__dirname, '../index.css'), 'utf8')

describe('스크롤바는 보여야 한다', () => {
  it('폭이 8px 이상이다 — 4px 은 마우스로 집을 수 없다', () => {
    const m = css.match(/::-webkit-scrollbar\s*\{\s*width:\s*(\d+)px/)
    expect(m).not.toBeNull()
    expect(Number(m![1])).toBeGreaterThanOrEqual(8)
  })

  it('썸이 패널 배경·테두리와 같은 navy 계열이 아니다', () => {
    // `.panel` 은 bg-navy-900 + border-navy-700 이다(index.css @layer components).
    // 썸이 navy-700 이면 테두리와 같은 색이라 사실상 안 보인다 — 그게 종전 상태였다.
    const m = css.match(/::-webkit-scrollbar-thumb\s*\{[\s\S]*?@apply ([^;]+);/)
    expect(m).not.toBeNull()
    expect(m![1]).not.toMatch(/bg-navy-/)
  })

  it('`no-scrollbar` 가 실제로 정의돼 있다', () => {
    // 정의가 없으면 이 이름을 붙인 가로줄에 10px 스크롤바가 «새로» 생긴다.
    expect(css).toMatch(/\.no-scrollbar::-webkit-scrollbar\s*\{/)
  })
})
