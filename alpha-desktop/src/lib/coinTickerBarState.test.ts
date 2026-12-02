import { describe, it, expect } from 'vitest'
import { coinTickerBarState, coinTickerBarFailText } from './coinTickerBarState'
import type { CoinTicker } from '../api/backend'
import { NETWORK_FAIL_CAUSE } from './apiErrorText'

const T: CoinTicker[] = [
  { symbol: 'BTC', name: '비트코인', price: 110_997_000, change24h: 1.24, volume24h: 1 },
]

describe('coinTickerBarState — 없는 것과 못 받은 것을 구별한다', () => {
  it('첫 응답 전(null)은 실패가 아니라 loading 이다', () => {
    expect(coinTickerBarState(null, '업비트')).toEqual({ kind: 'loading' })
  })

  it('시세를 받으면 그대로 그린다', () => {
    const s = coinTickerBarState({ ok: true, tickers: T }, '업비트')
    expect(s.kind).toBe('ok')
    expect(s.kind === 'ok' && s.tickers).toEqual(T)
  })

  it('실패는 바를 지우는 대신 사유를 낸다 — kind 가 fail 이다', () => {
    for (const r of [
      { ok: false, reason: 'unreachable' },
      { ok: false, reason: 'server_error', status: 500 },
      { ok: false, reason: 'no_source' },
      { ok: false, reason: 'not_deployed' },
    ] as const) {
      const s = coinTickerBarState(r, '업비트')
      expect(s.kind).toBe('fail')
      expect(s.kind === 'fail' && s.text.title.length).toBeGreaterThan(0)
      expect(s.kind === 'fail' && s.text.detail.length).toBeGreaterThan(0)
    }
  })
})

describe('coinTickerBarFailText — 사유마다 다른 조치를 말한다', () => {
  it('연결 실패는 네트워크를 보라고 하고, 재시도로 풀린다고 말한다', () => {
    const t = coinTickerBarFailText({ ok: false, reason: 'unreachable' }, '업비트')
    // ★조각 ᵈʳᵛ-g⁶ᵃ¹(2026-09-20)★ 종전에는 「네트워크 연결을 확인해 주세요」였다.
    // 닿지 못한 회에 우리가 아는 것은 「요청이 서버까지 가지 못했다」 하나뿐이다 —
    // 고객 인터넷으로 단정하면 서버가 내려간 날 고객이 자기 공유기만 붙잡는다.
    expect(t.detail).not.toContain('네트워크 연결을 확인')
    expect(t.detail).toContain(NETWORK_FAIL_CAUSE)
    expect(t.retryHelps).toBe(true)
  })

  it('서버 오류는 HTTP 상태를 그대로 적는다 — 지어내지 않는다', () => {
    const t = coinTickerBarFailText({ ok: false, reason: 'server_error', status: 502 }, '업비트')
    expect(t.title).toContain('502')
    expect(t.retryHelps).toBe(true)
  })

  it('거래소 시세 없음은 코인이 없다는 뜻이 아니다', () => {
    const t = coinTickerBarFailText({ ok: false, reason: 'no_source' }, '업비트')
    expect(t.title).toContain('받지 못했습니다')
    expect(t.retryHelps).toBe(true)
  })

  it('서버가 경로를 모르면 기다리면 된다고 말하지 않는다', () => {
    const t = coinTickerBarFailText({ ok: false, reason: 'not_deployed' }, '업비트')
    expect(t.retryHelps).toBe(false)
    expect(t.detail).not.toContain('자동 재시도')
  })
})

// ★어느 거래소를 탓는가(BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹′)★
// 이 바는 더 이상 언제나 업비트가 아니다 — 활성 계좌의 거래소를 물고,
// 백엔드도 빗썸·코인원 어댑터로 갈라 읽는다. 그 갈래가 실패해도 똑같이
// 빈 리스트(`no_source`)가 오므로, 문구가 고객이 쓰지도 않는 거래소를
// 탓으면 그 고객은 엄한 곳의 공지를 보러 간다.
describe('coinTickerBarFailText — 자기가 쓰지도 않는 거래소를 탓지 않는다', () => {
  it('빗썸 고객에게는 빗썸을 말한다 — 「업비트」는 한 글자도 안 나온다', () => {
    const t = coinTickerBarFailText({ ok: false, reason: 'no_source' }, '빗썸')
    expect(t.title).toContain('빗썸')
    expect(`${t.title} ${t.detail}`).not.toContain('업비트')
  })

  it('코인원도 같다', () => {
    const t = coinTickerBarFailText({ ok: false, reason: 'no_source' }, '코인원')
    expect(t.title).toContain('코인원')
    expect(`${t.title} ${t.detail}`).not.toContain('업비트')
  })

  it('업비트 고객에게는 종전대로 업비트라고 말한다', () => {
    const t = coinTickerBarFailText({ ok: false, reason: 'no_source' }, '업비트')
    expect(t.title).toContain('업비트')
  })

  // 거래소 이름은 **제목에만** 싣는다 — 호가(`orderbookFailText`)와 같은 꼴이다.
  // 사유 줄은 어느 거래소에서나 같은 말이므로 지목하지 않는다.
  it('사유 줄은 거래소를 지목하지 않는다', () => {
    for (const ex of ['업비트', '빗썸', '코인원']) {
      const t = coinTickerBarFailText({ ok: false, reason: 'no_source' }, ex)
      expect(t.detail).not.toContain(ex)
      expect(t.detail).toContain('거래소 공개 시세')
    }
  })

  // 서버가 안 닿는 것은 **거래소 탓이 아니다** — 그 갈래는 이름을 안 싣는다.
  it('우리 서버 갈래는 거래소를 탓하지 않는다', () => {
    for (const r of [
      { ok: false, reason: 'unreachable' },
      { ok: false, reason: 'server_error', status: 500 },
      { ok: false, reason: 'not_deployed' },
    ] as const) {
      const t = coinTickerBarFailText(r, '빗썸')
      expect(`${t.title} ${t.detail}`).not.toContain('빗썸')
    }
  })
})
