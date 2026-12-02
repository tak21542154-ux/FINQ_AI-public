import { describe, it, expect } from 'vitest'
import { globalCandleUnavailable, CandlesUnavailable } from './globalCandleReason'

// 이 파일이 지키는 것 한 줄: **캔들이 없다고 말해도 되는 경우는 딱 하나다** —
// 두드린 곳이 전부 정상 응답으로 0개를 준 때. 나머지는 전부 조회 실패다.
describe('globalCandleUnavailable — 실패를 시장 사실로 위장하지 않는다', () => {
  it('HTTP 오류는 "캔들이 없다는 뜻이 아니다" 라고 못박는다', () => {
    const v = globalCandleUnavailable({
      failure: { exchange: 'binance', reason: { kind: 'http', status: 500 } },
      triedLabel: '바이낸스·OKX',
    })
    expect(v.failed).toBe(true)
    expect(v.text).toContain('HTTP 500')
    expect(v.text).toContain('캔들이 없다는 뜻이 아닙니다')
    expect(v.text).not.toContain('캔들 없음 —')
  })

  it('네트워크 끊김은 서버가 준 사유를 그대로 싣는다', () => {
    const v = globalCandleUnavailable({
      failure: { exchange: 'okx', reason: { kind: 'network', message: '요청 시간 초과' } },
      triedLabel: 'OKX',
    })
    expect(v.failed).toBe(true)
    expect(v.text).toContain('요청 시간 초과')
  })

  it('사유가 빈 문자열이면 지어내지 않고 기본 문장으로 말한다', () => {
    const v = globalCandleUnavailable({
      failure: { exchange: 'okx', reason: { kind: 'network', message: '   ' } },
      triedLabel: 'OKX',
    })
    expect(v.text).toContain('서버에 닿지 못했습니다.')
  })

  it('source:"none"(백엔드가 공개데이터를 못 얻음)도 실패다 — 운영에서 실제로 나던 자리', () => {
    const v = globalCandleUnavailable({
      failure: { exchange: 'binance', reason: { kind: 'no_source' } },
      triedLabel: '바이낸스·바이비트·OKX',
    })
    expect(v.failed).toBe(true)
    expect(v.text).toContain('공개 시세를 받지 못했습니다')
    expect(v.text).toContain('캔들이 없다는 뜻이 아닙니다')
  })

  it('요청한 시장과 다른 응답도 실패다 — 캔들이 없는 것이 아니다', () => {
    const v = globalCandleUnavailable({
      failure: { exchange: 'bybit', reason: { kind: 'market_mismatch' } },
      triedLabel: '바이비트',
    })
    expect(v.failed).toBe(true)
    expect(v.text).toContain('캔들이 없다는 뜻이 아닙니다')
  })

  it('형식 불일치는 알아볼 수 없다고 말한다', () => {
    const v = globalCandleUnavailable({
      failure: { exchange: 'okx', reason: { kind: 'shape' } },
      triedLabel: 'OKX',
    })
    expect(v.failed).toBe(true)
    expect(v.text).toContain('알아볼 수 없어')
  })

  it('전부 정상 응답인데 0건일 때만 "캔들 없음" 이라고 말하고, 실패라고 하지 않는다', () => {
    const v = globalCandleUnavailable({ failure: null, triedLabel: '바이낸스·바이비트·OKX' })
    expect(v.failed).toBe(false)
    expect(v.text).toContain('캔들 없음')
    expect(v.text).toContain('바이낸스·바이비트·OKX')
    // 다시 눌러도 같은 화면이다 — 권하지 않는다.
    expect(v.text).not.toContain('다시 시도')
  })

  it('두드린 곳 표기가 비어도 빈칸을 그대로 내보내지 않는다', () => {
    expect(globalCandleUnavailable({ failure: null, triedLabel: '  ' }).text).toContain('거래소')
  })
})

describe('CandlesUnavailable — 갈래가 throw 를 건너 살아남는다', () => {
  it('Error 로 잡히면서도 failed 를 들고 있다', () => {
    const e = new CandlesUnavailable('이 기간에 캔들이 없습니다.', false)
    expect(e).toBeInstanceOf(Error)
    expect(e.message).toBe('이 기간에 캔들이 없습니다.')
    expect(e.failed).toBe(false)
  })

  it('실패 갈래도 같은 자리로 간다', () => {
    expect(new CandlesUnavailable('조회 실패', true).failed).toBe(true)
  })
})
