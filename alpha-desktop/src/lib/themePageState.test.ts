import { describe, it, expect } from 'vitest'
import { themeNextDisabled, themeEmptyState } from './themePageState'

describe('themeNextDisabled', () => {
  it('테마가 있으면 다음 페이지로 갈 수 있다', () => {
    expect(themeNextDisabled(20)).toBe(false)
  })
  it('지금 페이지가 비었으면 그 뒤도 비었다 — 더 못 간다', () => {
    expect(themeNextDisabled(0)).toBe(true)
  })
})

describe('themeEmptyState', () => {
  it('검색어가 있으면 페이지 문제로 읽히지 않는다', () => {
    expect(themeEmptyState(3, 20, '반도체')).toEqual({
      title: '검색 결과 없음', hint: null, backTo: null,
    })
  })

  it('마지막 페이지를 지나면 몇 페이지인지 말하고 돌아갈 곳을 준다', () => {
    const s = themeEmptyState(9, 0, '')
    expect(s.title).toBe('9페이지에는 테마가 없습니다')
    expect(s.backTo).toBe(8)
  })

  it('원인을 단정하지 않는다 — 지나친 것과 못 불러온 것을 둘 다 적는다', () => {
    expect(themeEmptyState(9, 0, '').hint).toBe('마지막 페이지를 지났거나 목록을 불러오지 못했습니다')
  })

  it('1페이지가 비면 되돌릴 곳이 없다 — 종전 문구 그대로', () => {
    expect(themeEmptyState(1, 0, '')).toEqual({
      title: '표시할 테마가 없습니다', hint: null, backTo: null,
    })
  })

  it('검색어가 공백뿐이면 검색으로 치지 않는다', () => {
    expect(themeEmptyState(4, 0, '   ').backTo).toBe(3)
  })
})
