import { describe, it, expect } from 'vitest'
import { tabStripFit, tabStripMustExpand } from './tabStripFit'

// 실측 기준 탭 폭(InstanceTabBar 주석): 이름·수익 자릿수에 따라 다르다.
const W = 187

describe('tabStripFit', () => {
  it('다 들어가면 아무것도 감추지 않는다', () => {
    expect(tabStripFit(1000, [W, W, W])).toEqual({ visible: 3, hidden: 0 })
  })

  it('★visible + hidden 은 언제나 total★ — 세다가 탭을 잃으면 그게 이 버그다', () => {
    for (const avail of [0, 1, 100, 187, 300, 993, 1264, 5000]) {
      const widths = Array.from({ length: 8 }, () => W)
      const fit = tabStripFit(avail, widths)
      expect(fit.visible + fit.hidden).toBe(8)
    }
  })

  it('실측 폭(993px 남음 · 탭 187px · 증권사 8개) 에서 5개만 들어간다', () => {
    // 1264(창 최소폭 − px-2) − 235(대시보드 요약) − 36([+] 버튼) = 993
    expect(tabStripFit(993, Array.from({ length: 8 }, () => W)))
      .toEqual({ visible: 5, hidden: 3 })
  })

  it('탭마다 폭이 다르면 누적 폭으로 센다', () => {
    expect(tabStripFit(300, [120, 150, 90, 200])).toEqual({ visible: 2, hidden: 2 })
  })

  it('딱 맞으면 마지막 탭도 보인다(경계)', () => {
    expect(tabStripFit(270, [120, 150])).toEqual({ visible: 2, hidden: 0 })
    expect(tabStripFit(269, [120, 150])).toEqual({ visible: 1, hidden: 1 })
  })

  it('아직 폭을 못 쟀으면 전부 보인다(§178 — 없다가 생긴 것처럼 보이지 않게)', () => {
    expect(tabStripFit(0, [W, W, W])).toEqual({ visible: 3, hidden: 0 })
    expect(tabStripFit(-1, [W, W])).toEqual({ visible: 2, hidden: 0 })
    expect(tabStripFit(NaN, [W, W])).toEqual({ visible: 2, hidden: 0 })
    // 탭 하나라도 못 쟀으면(0) 감추지 않는다
    expect(tabStripFit(100, [W, 0, W])).toEqual({ visible: 3, hidden: 0 })
  })

  it('폭이 탭 하나보다 좁아도 한 개는 남긴다 — 0개면 계좌를 못 고른다', () => {
    expect(tabStripFit(10, [W, W, W])).toEqual({ visible: 1, hidden: 2 })
  })

  it('인스턴스가 없으면 0/0', () => {
    expect(tabStripFit(1000, [])).toEqual({ visible: 0, hidden: 0 })
  })
})

describe('tabStripMustExpand', () => {
  it('다 보이면 펼칠 이유가 없다', () => {
    expect(tabStripMustExpand({ visible: 8, hidden: 0 }, 7)).toBe(false)
  })

  it('보고 있는 계좌가 접힌 줄 안에 있으면 접은 채로 둔다', () => {
    expect(tabStripMustExpand({ visible: 5, hidden: 3 }, 0)).toBe(false)
    expect(tabStripMustExpand({ visible: 5, hidden: 3 }, 4)).toBe(false)
  })

  it('보고 있는 계좌가 밀려났으면 줄을 나눠 전부 보인다', () => {
    expect(tabStripMustExpand({ visible: 5, hidden: 3 }, 5)).toBe(true)
    expect(tabStripMustExpand({ visible: 5, hidden: 3 }, 7)).toBe(true)
  })

  it('활성 인스턴스를 못 찾으면(-1) 접은 상태를 바꾸지 않는다', () => {
    expect(tabStripMustExpand({ visible: 5, hidden: 3 }, -1)).toBe(false)
  })
})
