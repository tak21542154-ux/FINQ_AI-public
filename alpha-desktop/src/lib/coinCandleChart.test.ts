import { describe, it, expect } from 'vitest'
import { candleChartUnavailableReason, candleRetryHelps, candleTimeoutMessage, EXCHANGE_CANDLE_TIMEOUT_MS } from './coinCandleChart'

describe('candleChartUnavailableReason — 서버 실패를 「캔들 없음」으로 위장하지 않는다', () => {
  it('그릴 캔들이 있으면 아무 말도 하지 않는다', () => {
    expect(candleChartUnavailableReason({
      failure: null, candleCount: 120, exchange: 'upbit',
    })).toBe('')
  })

  it('HTTP 실패는 "캔들이 없다는 뜻이 아니다" 를 명시한다', () => {
    const s = candleChartUnavailableReason({
      failure: { kind: 'http', status: 500 }, candleCount: 0, exchange: 'upbit',
    })
    expect(s).toContain('HTTP 500')
    expect(s).toContain('캔들이 없다는 뜻이 아닙니다')
  })

  it('네트워크 실패는 시장 사실이 아니라 닿지 못한 사실을 말한다', () => {
    const s = candleChartUnavailableReason({
      failure: { kind: 'network', message: 'timeout' }, candleCount: 0, exchange: 'coinone',
    })
    expect(s).toContain('coinone')
    expect(s).toContain('timeout')
    expect(s).not.toContain('캔들 없음')
  })

  it('네트워크 사유가 비면 지어내지 않고 기본 문장을 쓴다', () => {
    const s = candleChartUnavailableReason({
      failure: { kind: 'network', message: '   ' }, candleCount: 0, exchange: 'upbit',
    })
    expect(s).toContain('서버에 닿지 못했습니다')
  })

  it('형식 불일치는 응답을 알아볼 수 없다고 말한다', () => {
    expect(candleChartUnavailableReason({
      failure: { kind: 'shape' }, candleCount: 0, exchange: 'bithumb',
    })).toBe('bithumb 캔들 응답을 알아볼 수 없어 차트를 그리지 못했습니다.')
  })

  it('실패가 없고 0개일 때만 "캔들 없음" 을 말하고, 누가 0개를 줬는지 밝힌다', () => {
    expect(candleChartUnavailableReason({
      failure: null, candleCount: 0, exchange: 'upbit', timeframeLabel: '1분',
    })).toBe('캔들 없음 — upbit가 1분 캔들 0개를 회신했습니다.')
  })

  it('주기를 모르면 주기를 말하지 않는다 (없는 사실을 지어내지 않는다)', () => {
    expect(candleChartUnavailableReason({
      failure: null, candleCount: 0, exchange: 'upbit',
    })).toBe('캔들 없음 — upbit가 캔들 0개를 회신했습니다.')
  })

  it('거래소 토큰이 비어도 빈 이름을 그대로 찍지 않는다', () => {
    expect(candleChartUnavailableReason({
      failure: { kind: 'shape' }, candleCount: 0, exchange: '  ',
    })).toContain('거래소 캔들 응답')
  })
})

describe('candleTimeoutMessage — 상한은 "못 닿았다" 가 아니라 "답이 안 왔다" 이다 (㋿¹³⁸)', () => {
  it('상한 초를 그대로 말한다', () => {
    expect(candleTimeoutMessage(15_000)).toContain('15초')
  })

  it('기본값은 외부 거래소 상한이다', () => {
    expect(candleTimeoutMessage()).toBe(candleTimeoutMessage(EXCHANGE_CANDLE_TIMEOUT_MS))
  })

  it('원인을 지어내지 않는다 — "닿지 못했다" 고 말하지 않는다', () => {
    expect(candleTimeoutMessage()).not.toContain('닿지 못했')
    expect(candleTimeoutMessage()).toContain('응답이 오지 않았습니다')
  })

  it('network 갈래에 실으면 거래소 이름과 함께 한 문장이 된다', () => {
    const s = candleChartUnavailableReason({
      failure: { kind: 'network', message: candleTimeoutMessage(15_000) },
      candleCount: 0,
      exchange: 'upbit',
    })
    expect(s).toContain('upbit')
    expect(s).toContain('15초 안에 응답이 오지 않았습니다')
    // 실패를 시장 사실("캔들 없음")로 위장하지 않는다 — 기존 판정 그대로다.
    expect(s).not.toContain('캔들 없음')
  })

  it('상한은 백엔드 콜드스타트 값(20초·120초)을 빌려 오지 않는다', () => {
    expect(EXCHANGE_CANDLE_TIMEOUT_MS).toBeLessThan(20_000)
    expect(EXCHANGE_CANDLE_TIMEOUT_MS).toBeGreaterThan(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 백엔드를 거친 0개 — `zeroMeans: 'no_source'` (2026-09-26)
//
// 근거(백엔드 소스): `/api/crypto/candles/{market}` 은 거래소 조회가 실패해도
// 200+빈 목록을 준다(`crypto.py` 의 `_fetch_upbit_candles`·`_fetch_bithumb_candles`·
// `_fetch_coinone_candles` 가 예외·비200 에 `return []` · `get_candles` 에 예외 갈래 0곳).
// ─────────────────────────────────────────────────────────────────────────────
describe('candleChartUnavailableReason — 백엔드를 거친 0개는 시장 사실이 아니다', () => {
  const backend = { failure: null, candleCount: 0, exchange: 'upbit', zeroMeans: 'no_source' } as const

  it('거래소가 «0개를 회신했다» 고 옮기지 않는다', () => {
    const s = candleChartUnavailableReason(backend)
    expect(s).not.toContain('회신')
    expect(s).not.toContain('캔들 없음')
  })

  it('«없는 것이 아니라 못 받은 것일 수 있다» 와 다시 시도를 적는다', () => {
    const s = candleChartUnavailableReason({ ...backend, timeframeLabel: '1일' })
    expect(s).toContain('upbit')
    expect(s).toContain('1일')
    expect(s).toContain('받지 못한 것일 수 있습니다')
    expect(s).toContain('다시 시도')
  })

  it('주기를 모르면 주기를 말하지 않는다', () => {
    expect(candleChartUnavailableReason(backend)).not.toContain('undefined')
  })

  it('거래소를 직접 두드린 화면(기본값)의 문장은 한 글자도 안 바뀐다', () => {
    expect(candleChartUnavailableReason({ failure: null, candleCount: 0, exchange: 'bithumb', timeframeLabel: '일' }))
      .toBe('캔들 없음 — bithumb가 일 캔들 0개를 회신했습니다.')
  })

  it('캔들이 있으면 이 갈래에서도 아무 말도 하지 않는다', () => {
    expect(candleChartUnavailableReason({ ...backend, candleCount: 120 })).toBe('')
  })
})

describe('candleRetryHelps — 화면에 쓴 말과 버튼을 맞춘다', () => {
  it('백엔드를 거친 0개는 다시 눌러 볼 값이 있다', () => {
    expect(candleRetryHelps({ failure: null, candleCount: 0, exchange: 'upbit', zeroMeans: 'no_source' })).toBe(true)
  })

  it('거래소가 정말 0개를 준 회차는 눌러도 같다', () => {
    expect(candleRetryHelps({ failure: null, candleCount: 0, exchange: 'upbit' })).toBe(false)
    expect(candleRetryHelps({ failure: null, candleCount: 0, exchange: 'upbit', zeroMeans: 'absent' })).toBe(false)
  })

  it('http·network 는 종전대로 버튼을 낸다', () => {
    expect(candleRetryHelps({ failure: { kind: 'http', status: 502 }, candleCount: 0, exchange: 'upbit' })).toBe(true)
    expect(candleRetryHelps({ failure: { kind: 'network', message: 'x' }, candleCount: 0, exchange: 'upbit' })).toBe(true)
  })

  it('형식 오류는 종전대로 버튼이 없다', () => {
    expect(candleRetryHelps({ failure: { kind: 'shape' }, candleCount: 0, exchange: 'upbit', zeroMeans: 'no_source' })).toBe(false)
  })

  it('버튼을 내는 갈래는 문장도 다시 시도를 말한다(둘이 갈리지 않는다)', () => {
    for (const input of [
      { failure: null, candleCount: 0, exchange: 'upbit', zeroMeans: 'no_source' as const },
      { failure: { kind: 'http' as const, status: 500 }, candleCount: 0, exchange: 'upbit' },
    ]) {
      expect(candleRetryHelps(input)).toBe(true)
      expect(candleChartUnavailableReason(input)).toContain('다시 시도')
    }
  })

  it('캔들이 있으면 버튼을 낼 일이 없다', () => {
    expect(candleRetryHelps({ failure: null, candleCount: 120, exchange: 'upbit', zeroMeans: 'no_source' })).toBe(false)
  })
})
