import { describe, it, expect } from 'vitest'
import { resolveFillIsMock, fillAccountTag } from './fillAccountTag'

describe('resolveFillIsMock', () => {
  it('서버가 실어 준 값을 그대로 쓴다', () => {
    expect(resolveFillIsMock(true, 4, [])).toBe(true)
    expect(resolveFillIsMock(false, 3, [])).toBe(false)
  })

  it('구 백엔드(값 없음)면 스토어의 같은 계좌로 대신 가른다', () => {
    const rows = [{ backendId: 3, isMock: false }, { backendId: 4, isMock: true }]
    expect(resolveFillIsMock(undefined, 4, rows)).toBe(true)
    expect(resolveFillIsMock(undefined, 3, rows)).toBe(false)
  })

  it('★모르면 실계좌로 단정하지 않는다(§178)★', () => {
    expect(resolveFillIsMock(undefined, 99, [{ backendId: 3, isMock: false }])).toBeNull()
    expect(resolveFillIsMock(null, 3, undefined)).toBeNull()
    expect(resolveFillIsMock(undefined, undefined, [])).toBeNull()
  })

  it('스토어 줄에 isMock 이 없으면 그것도 모르는 것이다', () => {
    expect(resolveFillIsMock(undefined, 3, [{ backendId: 3 }])).toBeNull()
  })
})

describe('fillAccountTag', () => {
  it('모의계좌는 거래내역과 같은 글자를 쓴다', () => {
    expect(fillAccountTag(true).label).toBe('모의')
    expect(fillAccountTag(true).live).toBe(false)
  })

  it('실계좌는 돈이 움직였다고 적는다', () => {
    const t = fillAccountTag(false)
    expect(t.label).toBe('실계좌')
    expect(t.live).toBe(true)
    expect(t.title).toContain('실제 자금')
  })

  it('★모르면 아무 배지도 그리지 않는다★', () => {
    expect(fillAccountTag(null).label).toBeNull()
    expect(fillAccountTag(undefined).title).toBeNull()
    expect(fillAccountTag(undefined).live).toBe(false)
  })

  it('모의 배지가 실계좌라고 넓혀 말하지 않는다', () => {
    expect(fillAccountTag(true).title).toContain('실제 돈은 나가지 않았습니다')
  })
})
