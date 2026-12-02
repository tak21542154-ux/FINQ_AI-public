import { describe, it, expect } from 'vitest'
import { sniperCumulativePnl, sniperCumulativePnlSub, sniperCumulativePnlTile } from './sniperCumulativePnl'

describe('sniperCumulativePnl — 재시작을 넘어 사는 누적 손익', () => {
  it('서버가 «쟀다» 고 하면 DB 합을 쓴다', () => {
    expect(sniperCumulativePnl(-120.5, true, 0)).toEqual({ value: -120.5, source: 'recorded' })
  })

  it('★재시작으로 0 이 된 이번 가동 값보다 DB 합이 이긴다★', () => {
    // 이 한 줄이 이번 고침의 전부다 — 봇이 갓 떠서 0 이어도 고객이 낸 손익을 적는다.
    expect(sniperCumulativePnl(-88.25, true, 0)).toEqual({ value: -88.25, source: 'recorded' })
  })

  it('잰 0 은 0 으로 적는다', () => {
    expect(sniperCumulativePnl(0, true, 12)).toEqual({ value: 0, source: 'recorded' })
  })

  it('못 쟀다고 하면 그 값을 쓰지 않고 이번 가동분으로 물러난다', () => {
    expect(sniperCumulativePnl(null, false, 12)).toEqual({ value: 12, source: 'session' })
    expect(sniperCumulativePnl(5, false, 12)).toEqual({ value: 12, source: 'session' })
  })

  it('옛 백엔드라 칸이 아예 없으면 이번 가동분으로 물러난다', () => {
    expect(sniperCumulativePnl(undefined, undefined, -3)).toEqual({ value: -3, source: 'session' })
  })

  it('둘 다 없으면 null — 0 으로 채우지 않는다(§178)', () => {
    expect(sniperCumulativePnl(undefined, undefined, undefined)).toBeNull()
    expect(sniperCumulativePnl(null, true, null)).toBeNull()
  })

  it('숫자가 아닌 것은 값이 아니다', () => {
    expect(sniperCumulativePnl('10', true, undefined)).toBeNull()
    expect(sniperCumulativePnl(NaN, true, undefined)).toBeNull()
    expect(sniperCumulativePnl(Infinity, true, undefined)).toBeNull()
    expect(sniperCumulativePnl(undefined, undefined, NaN)).toBeNull()
  })

  it('measured 가 true 가 아닌 값이면 «쟀다» 로 읽지 않는다', () => {
    expect(sniperCumulativePnl(7, 'true', 2)).toEqual({ value: 2, source: 'session' })
    expect(sniperCumulativePnl(7, 1, 2)).toEqual({ value: 2, source: 'session' })
  })
})

describe('sniperCumulativePnlSub — 아래 한 줄', () => {
  it('이번 가동분은 그렇다고 적는다', () => {
    expect(sniperCumulativePnlSub({ value: 1, source: 'session' }, 'USDT')).toBe('USDT · 이번 가동')
    expect(sniperCumulativePnlSub({ value: 1, source: 'session' }, null)).toBe('이번 가동')
    expect(sniperCumulativePnlSub({ value: 1, source: 'session' }, '  ')).toBe('이번 가동')
  })

  it('DB 합이면 견적 통화를 적는다', () => {
    expect(sniperCumulativePnlSub({ value: 1, source: 'recorded' }, 'USDT')).toBe('USDT')
    expect(sniperCumulativePnlSub({ value: 1, source: 'recorded' }, null)).toBe('전체 청산분')
  })
})

describe('sniperCumulativePnlTile — 못 잰 회에도 자리를 지킨다(ˢⁿᵖ-e¹ᵃ¹)', () => {
  it('★못 쟀으면 «—» 다 — 0 으로도, 숨김으로도 때우지 않는다★', () => {
    expect(sniperCumulativePnlTile(null, 'USDT')).toEqual({ value: '—', sub: '못 읽음', tone: null })
  })

  it('못 잰 칸에는 색을 칠하지 않는다 — «본전» 으로 읽히면 안 된다', () => {
    expect(sniperCumulativePnlTile(null, null).tone).toBeNull()
  })

  it('잰 0 은 그대로 「+0.00」 이라 적는다 — 안 잰 0 과 다르다(§178)', () => {
    expect(sniperCumulativePnlTile({ value: 0, source: 'recorded' }, 'USDT'))
      .toEqual({ value: '+0.00', sub: 'USDT', tone: 'profit' })
  })

  it('손실은 부호와 색을 함께 적는다', () => {
    expect(sniperCumulativePnlTile({ value: -120.456, source: 'recorded' }, 'USDT'))
      .toEqual({ value: '-120.46', sub: 'USDT', tone: 'loss' })
  })

  it('이번 가동분은 누적인 척하지 않는다', () => {
    expect(sniperCumulativePnlTile({ value: 3.5, source: 'session' }, 'USDT'))
      .toEqual({ value: '+3.50', sub: 'USDT · 이번 가동', tone: 'profit' })
  })
})
