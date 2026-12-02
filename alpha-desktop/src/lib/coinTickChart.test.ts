import { describe, it, expect } from 'vitest'
import { tickChartUnavailableReason } from './coinTickChart'

const base = { failure: null, tradeCount: 0, pointCount: 0, exchange: 'upbit' } as const

describe('tickChartUnavailableReason', () => {
  it('그릴 점이 있으면 아무 말도 하지 않는다', () => {
    expect(tickChartUnavailableReason({ ...base, tradeCount: 200, pointCount: 137 })).toBe('')
  })

  it('점이 하나뿐이어도 오류가 아니다 — 그건 그려진다', () => {
    expect(tickChartUnavailableReason({ ...base, tradeCount: 3, pointCount: 1 })).toBe('')
  })

  it('HTTP 실패를 「체결 없음」으로 위장하지 않는다', () => {
    const msg = tickChartUnavailableReason({ ...base, failure: { kind: 'http', status: 500 } })
    expect(msg).toContain('HTTP 500')
    expect(msg).toContain('upbit')
    expect(msg).toContain('체결이 없다는 뜻이 아닙니다')
  })

  it('네트워크 실패는 받은 사유를 그대로 싣는다', () => {
    const msg = tickChartUnavailableReason({
      ...base, failure: { kind: 'network', message: '요청 시간이 초과되었습니다' },
    })
    expect(msg).toContain('요청 시간이 초과되었습니다')
    expect(msg).not.toContain('체결이 없습니다')
  })

  it('사유 문자열이 비어 있어도 지어내지 않고 기본 문장을 쓴다', () => {
    const msg = tickChartUnavailableReason({
      ...base, failure: { kind: 'network', message: '   ' },
    })
    expect(msg).toContain('서버에 닿지 못했습니다.')
  })

  it('응답 형식을 알아볼 수 없으면 그렇다고 말한다', () => {
    const msg = tickChartUnavailableReason({ ...base, exchange: 'coinone', failure: { kind: 'shape' } })
    expect(msg).toContain('coinone')
    expect(msg).toContain('알아볼 수 없어')
  })

  it('실패가 없을 때만 「체결 0건」이라고 단정한다', () => {
    const msg = tickChartUnavailableReason({ ...base, tradeCount: 0, pointCount: 0 })
    expect(msg).toContain('최근 체결이 없습니다')
    expect(msg).toContain('upbit')
  })

  it('체결은 왔는데 좌표가 하나도 안 남으면 빈 상자 대신 사유를 낸다', () => {
    const msg = tickChartUnavailableReason({ ...base, tradeCount: 12, pointCount: 0 })
    expect(msg).toContain('12건')
    expect(msg).toContain('그리지 못했습니다')
  })

  it('거래소 토큰이 비어도 문장이 깨지지 않는다', () => {
    const msg = tickChartUnavailableReason({ ...base, exchange: '  ', tradeCount: 0 })
    expect(msg).toContain('거래소')
  })
})
