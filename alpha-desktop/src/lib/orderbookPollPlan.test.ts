import { describe, it, expect } from 'vitest'
import {
  ORDERBOOK_RETRY_PAUSE_MS, orderbookRetryPauseMs, orderbookPollPaused,
  orderbookCellPauseUntilMs, orderbookRetryPauseNote,
} from './orderbookPollPlan'
import { orderbookFailCellText } from './orderbookFailText'
import { stockOrderbookFailCellText } from './stockOrderbookFailText'

describe('orderbookRetryPauseMs', () => {
  it('기다리면 풀리는 사유는 평소 주기 그대로다 (0)', () => {
    expect(orderbookRetryPauseMs({ retryHelps: true })).toBe(0)
  })

  it('기다려도 안 풀리는 사유는 쉰다', () => {
    expect(orderbookRetryPauseMs({ retryHelps: false })).toBe(ORDERBOOK_RETRY_PAUSE_MS)
  })

  // ★문구와 같은 한 벌인지 못 박는다★ 여기가 갈리면 화면은 '기다려도 안 된다'
  // 인데 뒤에서는 계속 치는, 지금 고치는 바로 그 어긋남이 되돌아온다.
  it('주식: auth·not_deployed 는 쉬고 나머지는 계속 친다', () => {
    expect(orderbookRetryPauseMs(stockOrderbookFailCellText({ ok: false, reason: 'auth' })))
      .toBe(ORDERBOOK_RETRY_PAUSE_MS)
    expect(orderbookRetryPauseMs(stockOrderbookFailCellText({ ok: false, reason: 'not_deployed' })))
      .toBe(ORDERBOOK_RETRY_PAUSE_MS)
    expect(orderbookRetryPauseMs(stockOrderbookFailCellText({ ok: false, reason: 'server_error', status: 500 })))
      .toBe(0)
    expect(orderbookRetryPauseMs(stockOrderbookFailCellText({ ok: false, reason: 'unreachable' })))
      .toBe(0)
    expect(orderbookRetryPauseMs(stockOrderbookFailCellText({ ok: false, reason: 'no_source' })))
      .toBe(0)
  })

  it('코인: not_deployed·market_mismatch 는 쉬고 나머지는 계속 친다', () => {
    expect(orderbookRetryPauseMs(orderbookFailCellText({ ok: false, reason: 'not_deployed' }, 'binance')))
      .toBe(ORDERBOOK_RETRY_PAUSE_MS)
    expect(orderbookRetryPauseMs(orderbookFailCellText(
      { ok: false, reason: 'market_mismatch', want: 'future', got: 'spot' }, 'binance')))
      .toBe(ORDERBOOK_RETRY_PAUSE_MS)
    expect(orderbookRetryPauseMs(orderbookFailCellText({ ok: false, reason: 'server_error', status: 502 }, 'binance')))
      .toBe(0)
    expect(orderbookRetryPauseMs(orderbookFailCellText({ ok: false, reason: 'unreachable' }, 'binance')))
      .toBe(0)
    expect(orderbookRetryPauseMs(orderbookFailCellText({ ok: false, reason: 'no_source' }, 'binance')))
      .toBe(0)
  })
})

describe('orderbookPollPaused', () => {
  it('한 번도 실패하지 않았으면(0) 막지 않는다', () => {
    expect(orderbookPollPaused(0, 1_000_000)).toBe(false)
  })

  it('쉬는 동안에는 막고, 지나면 다시 친다', () => {
    const now = 1_000_000
    expect(orderbookPollPaused(now + ORDERBOOK_RETRY_PAUSE_MS, now)).toBe(true)
    expect(orderbookPollPaused(now + ORDERBOOK_RETRY_PAUSE_MS, now + ORDERBOOK_RETRY_PAUSE_MS)).toBe(false)
    expect(orderbookPollPaused(now + ORDERBOOK_RETRY_PAUSE_MS, now + ORDERBOOK_RETRY_PAUSE_MS + 1)).toBe(false)
  })
})

describe('orderbookCellPauseUntilMs — 멀티호가 셀', () => {
  const now = 1_700_000_000_000

  it('실패한 적 없는 셀은 쉬지 않는다', () => {
    expect(orderbookCellPauseUntilMs({ state: 'ok' }, now)).toBe(0)
    expect(orderbookCellPauseUntilMs({ state: 'loading' }, now)).toBe(0)
  })

  it('기다리면 풀리는 사유는 평소 주기 그대로다', () => {
    const fail = orderbookFailCellText({ ok: false, reason: 'server_error', status: 500 }, '업비트')
    expect(fail.retryHelps).toBe(true)
    expect(orderbookCellPauseUntilMs({ state: 'error', fail }, now)).toBe(0)
  })

  it('기다려도 안 풀리는 사유는 5분 뒤로 미룬다 (코인)', () => {
    const fail = orderbookFailCellText({ ok: false, reason: 'not_deployed' }, '업비트')
    expect(fail.retryHelps).toBe(false)
    expect(orderbookCellPauseUntilMs({ state: 'error', fail }, now))
      .toBe(now + ORDERBOOK_RETRY_PAUSE_MS)
  })

  it('로그인 만료(주식 auth)도 5분 뒤로 미룬다 — 재로그인은 저절로 복구된다', () => {
    const fail = stockOrderbookFailCellText({ ok: false, reason: 'auth' })
    expect(fail.retryHelps).toBe(false)
    expect(orderbookCellPauseUntilMs({ state: 'error', fail }, now))
      .toBe(now + ORDERBOOK_RETRY_PAUSE_MS)
  })

  it('★현재가가 살아 있는 셀(empty)은 쉬지 않는다★ 호가만 실패하고 시세는 다른 라우트다', () => {
    const fail = orderbookFailCellText({ ok: false, reason: 'not_deployed' }, 'OKX')
    expect(orderbookCellPauseUntilMs({ state: 'empty', fail }, now)).toBe(0)
  })

  it('사유가 없으면 쉬지 않는다 — 지어내지 않는다', () => {
    expect(orderbookCellPauseUntilMs({ state: 'error' }, now)).toBe(0)
  })
})

describe('orderbookRetryPauseNote', () => {
  it('쉬지 않는 사유에는 아무 말도 붙이지 않는다 — 안 쉬는데 쉰다고 하면 거짓이다', () => {
    expect(orderbookRetryPauseNote({ retryHelps: true })).toBeNull()
  })

  // ★상수에서 뽑는지 못 박는다★ 문구에 '5분' 을 손으로 적어 두면 상수를 바꿨을 때
  // 화면만 옛말을 한다 — 이 파일이 애초에 막으려던 '말과 행동이 다른' 어긋남이다.
  it('쉬는 사유에는 주기를 말한다 — 숫자는 ORDERBOOK_RETRY_PAUSE_MS 에서 온다', () => {
    const note = orderbookRetryPauseNote({ retryHelps: false })
    expect(note).toBe(`화면이 보이는 동안 ${ORDERBOOK_RETRY_PAUSE_MS / 60_000}분마다 다시 확인합니다.`)
  })

  // 폴링은 `visibleInterval` 로 걸려 있어 창이 가려지면 정말로 멈춘다.
  // 그냥 '5분마다' 라고만 적으면 가려진 동안에도 도는 것처럼 읽힌다(§178).
  it('가려진 동안에는 안 돈다는 사실을 문구가 담는다', () => {
    expect(orderbookRetryPauseNote({ retryHelps: false })).toContain('화면이 보이는 동안')
  })

  it('★문구와 폴링 판단이 같은 갈래인지★ 쉬는 사유일 때만 말이 붙는다', () => {
    for (const reason of ['auth', 'not_deployed', 'server_error', 'unreachable', 'no_source'] as const) {
      const text = stockOrderbookFailCellText(
        reason === 'server_error' ? { ok: false, reason, status: 500 } : { ok: false, reason },
      )
      const paused = orderbookRetryPauseMs(text) > 0
      expect(orderbookRetryPauseNote(text) !== null).toBe(paused)
    }
  })
})
