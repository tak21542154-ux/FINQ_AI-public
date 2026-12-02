import { describe, expect, it } from 'vitest'
import { orderbookFailCellText, orderbookFailText } from './orderbookFailText'
import { NETWORK_FAIL_CAUSE } from './apiErrorText'

/**
 * 호가창이 사유를 구분해서 말하는지 못박는다.
 *
 * ★핵심★ 기다려도 안 풀리는 사유(옛 서버·시장 불일치)에 '잠시 후 자동 재시도'
 * 라고 말하면 고객은 되지 않을 일을 기다린다. 그래서 `retryHelps` 를 따로 둔다.
 */
describe('orderbookFailText — 사유마다 다른 말을 한다', () => {
  it('옛 서버(404)는 기다리라고 하지 않는다', () => {
    const t = orderbookFailText({ ok: false, reason: 'not_deployed' }, 'BTC/USDT', 'binance')
    expect(t.retryHelps).toBe(false)
    expect(t.detail).toContain('서버 업데이트')
    expect(t.detail).not.toContain('자동 재시도')
  })

  it('서버 오류는 상태코드를 밝힌다', () => {
    const t = orderbookFailText({ ok: false, reason: 'server_error', status: 500 }, 'BTC/USDT', 'binance')
    expect(t.title).toContain('500')
    expect(t.retryHelps).toBe(true)
  })

  it('연결 실패는 네트워크를 보라고 한다', () => {
    const t = orderbookFailText({ ok: false, reason: 'unreachable' }, 'BTC/USDT', 'binance')
    // ★조각 ᵈʳᵛ-g⁶ᵃ¹(2026-09-20)★ 종전에는 「네트워크 연결을 확인해 주세요」였다.
    // 닿지 못한 회에 우리가 아는 것은 「요청이 서버까지 가지 못했다」 하나뿐이다 —
    // 고객 인터넷으로 단정하면 서버가 내려간 날 고객이 자기 공유기만 붙잡는다.
    expect(t.detail).not.toContain('네트워크 연결을 확인')
    expect(t.detail).toContain(NETWORK_FAIL_CAUSE)
    expect(t.retryHelps).toBe(true)
  })

  it('거래소 미수신은 백엔드가 준 사유를 그대로 전한다', () => {
    const t = orderbookFailText(
      { ok: false, reason: 'no_source', detail: '공개 호가 조회 실패: timeout' },
      'BTC/USDT', 'binance',
    )
    expect(t.title).toContain('binance')
    expect(t.detail).toContain('공개 호가 조회 실패: timeout')
    expect(t.retryHelps).toBe(true)
  })

  it('사유가 없으면 지어내지 않는다', () => {
    const t = orderbookFailText({ ok: false, reason: 'no_source' }, 'BTC/USDT', 'binance')
    expect(t.detail).toContain('비어 있습니다')
  })

  it('시장 불일치는 어느 시장 값이 왔는지 밝히고 기다리라고 하지 않는다', () => {
    const t = orderbookFailText(
      { ok: false, reason: 'market_mismatch', want: 'spot', got: 'future' },
      'BTC/USDT', 'binance',
    )
    expect(t.title).toContain('현물')
    expect(t.detail).toContain('무기한 선물')
    expect(t.retryHelps).toBe(false)
  })

  it('market_type 이 아예 없으면 없는 대로 말한다 (짐작하지 않는다)', () => {
    const t = orderbookFailText(
      { ok: false, reason: 'market_mismatch', want: 'spot', got: null },
      'BTC/USDT', 'binance',
    )
    expect(t.detail).toContain('알 수 없는 시장')
  })

  it('심볼은 항상 문구에 들어간다 — 어느 종목 이야기인지 알 수 있어야 한다', () => {
    for (const f of [
      { ok: false, reason: 'not_deployed' },
      { ok: false, reason: 'unreachable' },
      { ok: false, reason: 'server_error', status: 502 },
      { ok: false, reason: 'no_source' },
      { ok: false, reason: 'market_mismatch', want: 'future', got: 'spot' },
    ] as const) {
      expect(orderbookFailText(f, 'SOL/USDT:USDT', 'binance').title).toContain('SOL/USDT:USDT')
    }
  })
})

/**
 * 멀티호가 셀 문구 — 폭이 좁아 종목명을 뺀 판이다.
 *
 * ★핵심★ 뺀 것은 **종목명뿐**이다. 사유·설명·`retryHelps` 가 넓은 화면과 달라지면
 * 같은 고장을 두 패널이 다르게 설명하게 된다.
 */
describe('orderbookFailCellText — 좁은 셀에서도 같은 사유를 말한다', () => {
  const FAILS = [
    { ok: false, reason: 'not_deployed' },
    { ok: false, reason: 'unreachable' },
    { ok: false, reason: 'server_error', status: 502 },
    { ok: false, reason: 'no_source', detail: '공개 호가 조회 실패: timeout' },
    { ok: false, reason: 'no_source' },
    { ok: false, reason: 'market_mismatch', want: 'spot', got: 'future' },
  ] as const

  it('설명과 재시도 판단은 넓은 화면과 한 글자도 다르지 않다', () => {
    for (const f of FAILS) {
      const wide = orderbookFailText(f, 'BTC', '업비트')
      const cell = orderbookFailCellText(f, '업비트')
      expect(cell.detail).toBe(wide.detail)
      expect(cell.retryHelps).toBe(wide.retryHelps)
    }
  })

  it('제목에서 종목명만 뗀다 — 나머지는 그대로다', () => {
    for (const f of FAILS) {
      const cell = orderbookFailCellText(f, '업비트')
      expect(cell.title).not.toContain('BTC')
      expect(orderbookFailText(f, 'BTC', '업비트').title).toBe(`BTC ${cell.title}`)
    }
  })

  it('옛 서버는 좁은 셀에서도 기다리라고 하지 않는다', () => {
    const t = orderbookFailCellText({ ok: false, reason: 'not_deployed' }, '업비트')
    expect(t.retryHelps).toBe(false)
    expect(t.detail).not.toContain('자동 재시도')
  })

  it('거래소 이름은 남긴다 — 어느 거래소가 안 주는지가 사유다', () => {
    const t = orderbookFailCellText({ ok: false, reason: 'no_source' }, '빗썸')
    expect(t.title).toContain('빗썸')
  })
})
