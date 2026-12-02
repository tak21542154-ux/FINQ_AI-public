import { describe, it, expect } from 'vitest'
import {
  sniperCumulativePnl,
  sniperCumulativePnlSub,
  sniperCumulativePnlTile,
} from './sniperCumulativePnl'

describe('sniperCumulativePnl — 재시작을 넘어 사는 누적 손익(폰)', () => {
  it('서버가 «쟀다» 고 하면 장부 합을 쓴다', () => {
    expect(sniperCumulativePnl(-120.5, true, 0)).toEqual({ value: -120.5, source: 'recorded' })
    expect(sniperCumulativePnl(0, true, 12)).toEqual({ value: 0, source: 'recorded' })
  })

  it('못 쟀다고 하면 장부 값을 안 쓰고 이번 가동분으로 내려간다', () => {
    expect(sniperCumulativePnl(null, false, 12)).toEqual({ value: 12, source: 'session' })
    expect(sniperCumulativePnl(5, false, 12)).toEqual({ value: 12, source: 'session' })
    expect(sniperCumulativePnl(undefined, undefined, -3)).toEqual({ value: -3, source: 'session' })
  })

  it('★둘 다 없으면 0 으로 채우지 않는다(§178)★', () => {
    expect(sniperCumulativePnl(undefined, undefined, undefined)).toBeNull()
    expect(sniperCumulativePnl(null, true, null)).toBeNull()
    expect(sniperCumulativePnl(NaN, true, undefined)).toBeNull()
    expect(sniperCumulativePnl(Infinity, true, undefined)).toBeNull()
    expect(sniperCumulativePnl('10', true, undefined)).toBeNull()
  })

  it('«쟀다» 는 참 하나만 인정한다 — 문자열·1 은 아니다', () => {
    expect(sniperCumulativePnl(7, 'true', 2)).toEqual({ value: 2, source: 'session' })
    expect(sniperCumulativePnl(7, 1, 2)).toEqual({ value: 2, source: 'session' })
  })
})

describe('sniperCumulativePnlSub', () => {
  it('이번 가동분은 «이번 가동» 이라고 밝힌다', () => {
    expect(sniperCumulativePnlSub({ value: 1, source: 'session' }, 'USDT')).toBe('USDT · 이번 가동')
    expect(sniperCumulativePnlSub({ value: 1, source: 'session' }, null)).toBe('이번 가동')
    expect(sniperCumulativePnlSub({ value: 1, source: 'session' }, '  ')).toBe('이번 가동')
  })

  it('장부 합은 통화를 적고, 통화를 모르면 무엇의 합인지 적는다', () => {
    expect(sniperCumulativePnlSub({ value: 1, source: 'recorded' }, 'USDT')).toBe('USDT')
    expect(sniperCumulativePnlSub({ value: 1, source: 'recorded' }, undefined)).toBe('전체 청산분')
  })
})

describe('sniperCumulativePnlTile — 폰 2×2 격자의 「누적」 칸', () => {
  it('★못 잰 회에 +0.00 을 적지 않는다★ 자리는 지키고 사유를 적는다', () => {
    const t = sniperCumulativePnlTile(null, 'USDT')
    expect(t.value).toBe('—')
    expect(t.value).not.toContain('0.00')
    expect(t.sub).toBe('못 읽음')
    expect(t.tone).toBeNull()
  })

  it('잰 값은 종전 그대로 부호와 함께 적는다', () => {
    expect(sniperCumulativePnlTile({ value: 12.3, source: 'recorded' }, 'USDT'))
      .toEqual({ value: '+12.30', sub: 'USDT', tone: 'profit' })
    expect(sniperCumulativePnlTile({ value: -4, source: 'recorded' }, 'USDT'))
      .toEqual({ value: '-4.00', sub: 'USDT', tone: 'loss' })
  })

  it('★잰 0 은 그대로 0 이라 적는다★ — 안 잰 0 과 다르다', () => {
    expect(sniperCumulativePnlTile({ value: 0, source: 'recorded' }, 'USDT'))
      .toEqual({ value: '+0.00', sub: 'USDT', tone: 'profit' })
  })

  it('이번 가동분은 밑줄이 그렇다고 말한다', () => {
    expect(sniperCumulativePnlTile({ value: 0, source: 'session' }, 'USDT').sub)
      .toBe('USDT · 이번 가동')
  })

  it('★PC 와 한 벌인지 — 화면을 거치는 값이 같은 문자열이 된다★', () => {
    // 스냅샷만 있고 장부를 못 잰 회(폰이 늘 +0.00 을 찍던 바로 그 회)
    const pnl = sniperCumulativePnl(null, false, 0)
    expect(sniperCumulativePnlTile(pnl, 'USDT'))
      .toEqual({ value: '+0.00', sub: 'USDT · 이번 가동', tone: 'profit' })
  })
})
