import { describe, expect, it } from 'vitest'
import { coinQuoteFailText } from './coinQuoteFailText'
import { orderbookFailCellText } from './orderbookFailText'

/**
 * 시세 빈상태 문구 — ★기다려도 안 풀리는 갈래에 '잠시 후' 라고 말하지 않는다★
 * 그리고 같은 원인에는 호가창과 **같은 판단**(`retryHelps`)을 내야 한다.
 */

describe('coinQuoteFailText', () => {
  it('옛 빌드(404)는 기다려도 안 된다고 말한다', () => {
    const t = coinQuoteFailText({ ok: false, reason: 'not_deployed' }, 'Binance')
    expect(t.retryHelps).toBe(false)
    expect(t.detail).toContain('서버 업데이트가 필요합니다')
    expect(t.detail).not.toContain('잠시 후')
  })

  it('다른 시장 값이 오면 그리지 않는 이유를 말한다', () => {
    const t = coinQuoteFailText(
      { ok: false, reason: 'market_mismatch', want: 'spot', got: 'future' }, 'Binance',
    )
    expect(t.title).toContain('현물')
    expect(t.detail).toContain('무기한 선물')
    expect(t.retryHelps).toBe(false)
  })

  it('서버 오류는 상태코드를 그대로 적고 재시도가 도움이 된다고 말한다', () => {
    const t = coinQuoteFailText({ ok: false, reason: 'server_error', status: 500 }, 'Binance')
    expect(t.title).toContain('500')
    expect(t.retryHelps).toBe(true)
  })

  it('백엔드가 준 사유가 있으면 그대로 싣는다 — 우리가 지어내지 않는다', () => {
    const t = coinQuoteFailText(
      { ok: false, reason: 'no_source', detail: '코인 시세 연결 안 됨 (업비트)' }, '업비트',
    )
    expect(t.detail).toContain('코인 시세 연결 안 됨 (업비트)')
  })

  it('사유가 없으면 그 자리를 비워 두고 거래소만 밝힌다', () => {
    const t = coinQuoteFailText({ ok: false, reason: 'no_source' }, 'OKX')
    expect(t.title).toContain('OKX')
    expect(t.detail).toContain('거래소 공개 시세가 비어 있습니다')
  })

  it('같은 원인이면 호가창과 같은 판단이다 — 한 화면이 두 말을 하지 않는다', () => {
    const cases = [
      { ok: false, reason: 'not_deployed' },
      { ok: false, reason: 'unreachable' },
      { ok: false, reason: 'server_error', status: 503 },
      { ok: false, reason: 'no_source' },
      { ok: false, reason: 'market_mismatch', want: 'spot', got: 'future' },
    ] as const
    for (const c of cases) {
      expect(coinQuoteFailText(c, 'Binance').retryHelps)
        .toBe(orderbookFailCellText(c, 'Binance').retryHelps)
    }
  })
})
