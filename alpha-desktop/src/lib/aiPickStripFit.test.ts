import { describe, it, expect } from 'vitest'
import { aiPickStripFit, AI_PICK_CARD_MIN_PX, AI_PICK_GAP_PX, AI_PICK_BASE_REM_PX } from './aiPickStripFit'

describe('aiPickStripFit', () => {
  it('후보가 없으면 아무것도 없다', () => {
    expect(aiPickStripFit(600, 0)).toEqual({ visible: 0, hidden: 0 })
  })

  it('★아직 못 쟀으면 감추지 않는다★ — 측정 전 한 프레임에 후보가 사라졌다 나타나면 안 된다', () => {
    expect(aiPickStripFit(0, 10)).toEqual({ visible: 10, hidden: 0 })
    expect(aiPickStripFit(-1, 10)).toEqual({ visible: 10, hidden: 0 })
    expect(aiPickStripFit(Number.NaN, 10)).toEqual({ visible: 10, hidden: 0 })
  })

  it('다 들어가면 토글을 띄우지 않는다 (hidden=0)', () => {
    // 3장 = 168*3 + 6*2 = 516px
    expect(aiPickStripFit(516, 3)).toEqual({ visible: 3, hidden: 0 })
  })

  it('1px 모자라면 다 들어간 것이 아니다', () => {
    const r = aiPickStripFit(515, 3)
    expect(r.hidden).toBeGreaterThan(0)
    expect(r.visible + r.hidden).toBe(3)
  })

  it('실측 — 주식 인스턴스(카드 줄 ≈403px)에서 10 후보 중 2장만 들어갔었다', () => {
    // 종전에는 나머지 8장이 4px 스크롤바 뒤에 있었다. 이제 개수를 밝힌다.
    const r = aiPickStripFit(403, 10)
    expect(r.visible).toBe(1)      // 토글 80px 을 빼면 한 장
    expect(r.hidden).toBe(9)
    expect(aiPickStripFit(403, 2)).toEqual({ visible: 2, hidden: 0 })
  })

  it('실측 — 코인 인스턴스(카드 줄 ≈1028px)', () => {
    const r = aiPickStripFit(1028, 10)
    expect(r.visible).toBe(5)
    expect(r.hidden).toBe(5)
  })

  it('아무리 좁아도 최소 한 장은 그린다 — 빈 줄에 토글만 남기지 않는다', () => {
    const r = aiPickStripFit(40, 4)
    expect(r.visible).toBe(1)
    expect(r.hidden).toBe(3)
  })

  it('접었을 때 visible+hidden 은 언제나 total 이다 — 후보를 잃지 않는다', () => {
    for (const w of [0, 40, 120, 200, 403, 700, 1028, 4000]) {
      for (const n of [1, 2, 5, 10]) {
        const r = aiPickStripFit(w, n)
        expect(r.visible + r.hidden).toBe(n)
        expect(r.visible).toBeGreaterThanOrEqual(1)
      }
    }
  })

  it('가려지는 것이 있으면 visible 은 total 보다 반드시 작다', () => {
    // 341px = 168*2+6 에서 1px 모자란 폭
    const r = aiPickStripFit(341, 2)
    expect(r.visible).toBe(1)
    expect(r.hidden).toBe(1)
  })

  it('상수는 컴포넌트의 min-w-[10.5rem] · gap-1.5 의 100% 배율 값과 같다', () => {
    expect(AI_PICK_CARD_MIN_PX).toBe(168)
    expect(AI_PICK_GAP_PX).toBe(6)
    expect(AI_PICK_BASE_REM_PX).toBe(16)
  })

  // ★조각 ㋸⁗³ⁱ — 큰 글씨 모드★ 카드 폭이 rem 이라 배율을 따라 커진다.
  // 세는 쪽이 168px 로 남아 있으면 들어가지도 않는 장수를 그려 줄이 늘어난다.
  it('큰 글씨 모드에서는 같은 폭에 더 적게 들어간다', () => {
    // 코인 인스턴스 실측 폭 1028px. 100% 에서 5장이던 것이
    // 145%(root 23.2px)에서는 카드 한 장이 243.6px 라 4장이 한계다.
    expect(aiPickStripFit(1028, 10, 16).visible).toBe(5)
    const big = aiPickStripFit(1028, 10, 23.2)
    expect(big.visible).toBeLessThan(5)
    expect(big.visible + big.hidden).toBe(10)
  })

  it('remPx 를 안 주거나 못 쟀으면 옛 동작 그대로다 — 픽셀 단위로 같다', () => {
    for (const w of [0, 40, 403, 700, 1028, 4000]) {
      for (const n of [1, 2, 5, 10]) {
        const base = aiPickStripFit(w, n)
        expect(aiPickStripFit(w, n, 16)).toEqual(base)
        expect(aiPickStripFit(w, n, 0)).toEqual(base)
        expect(aiPickStripFit(w, n, Number.NaN)).toEqual(base)
      }
    }
  })

  it('어떤 배율에서도 후보를 잃지 않고 최소 한 장은 그린다', () => {
    for (const rem of [16, 18.4, 20.8, 23.2]) {
      for (const w of [0, 40, 120, 403, 1028, 4000]) {
        for (const n of [1, 2, 5, 10]) {
          const r = aiPickStripFit(w, n, rem)
          expect(r.visible + r.hidden).toBe(n)
          expect(r.visible).toBeGreaterThanOrEqual(1)
        }
      }
    }
  })
})
