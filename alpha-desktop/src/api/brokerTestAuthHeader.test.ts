/**
 * `testBroker` 는 로그인해 있으면 토큰을 같이 보낸다 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᶜ).
 *
 * ★왜 시험이 필요한가★ 이 호출만 `rawFetch`(토큰을 자동으로 붙이는 한 벌)를 쓰지
 * 않는다 — 사유 문구를 직접 빚어야 해서다. 서버는 **거래소로 나가는 갈래에서만**
 * 로그인을 보고, 토큰이 없으면 거절 대신 「형식까지만」으로 답한다. 그래서 여기서
 * 토큰을 빠뜨려도 **화면에는 오류가 한 글자도 안 뜨고**, 로그인한 고객이 조용히
 * 「거래소에 안 물어본」 답을 받는다. 눈에 안 보이는 어긋남이라 시험이 못질한다.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  testBroker, setAuthToken, setRefreshToken, getAuthToken,
  LOGIN_REQUIRED_FOR_PROBE_MESSAGE,
} from './backend'

function headersOf(call: unknown[]): Record<string, string> {
  return ((call[1] as RequestInit)?.headers || {}) as Record<string, string>
}

describe('testBroker — Authorization 헤더', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ ok: true, broker: 'upbit', verified: 'format', message: '' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    setAuthToken(null)
    vi.unstubAllGlobals()
  })

  it('로그인해 있으면 Bearer 토큰을 싣는다', async () => {
    setAuthToken('tok-123')
    await testBroker({ broker_code: 'upbit', api_key: 'k'.repeat(24), api_secret: 's'.repeat(24) })
    expect(fetchMock).toHaveBeenCalled()
    expect(headersOf(fetchMock.mock.calls[0])['Authorization']).toBe('Bearer tok-123')
  })

  it('로그인 전에는 헤더를 만들어 붙이지 않는다', async () => {
    setAuthToken(null)
    await testBroker({ broker_code: 'upbit', api_key: 'k'.repeat(24), api_secret: 's'.repeat(24) })
    expect(headersOf(fetchMock.mock.calls[0])['Authorization']).toBeUndefined()
  })

  it('Content-Type 은 두 회 모두 그대로다', async () => {
    setAuthToken('tok-123')
    await testBroker({ broker_code: 'upbit', api_key: 'k'.repeat(24), api_secret: 's'.repeat(24) })
    expect(headersOf(fetchMock.mock.calls[0])['Content-Type']).toBe('application/json')
  })
})


/**
 * 세션이 만료된 회 — 서버는 **401 을 안 낸다.**
 *
 * ★근거(2026-09-24 · 소스로 셌다)★ `/api/broker/test` 는 `get_current_user_optional`
 * 이라 만료·무효 토큰을 조용히 `None` 으로 떨어뜨리고(`deps.py:39~`), 라우트는 그것을
 * 「로그인 전」으로 읽어 `ok:true · verified:'format'` 으로 답한다. 즉 고객 화면에는
 * **오류가 한 글자도 안 뜨고**, 거래소에는 아무것도 안 물어본 답이 간다 — 401 로
 * 드러나지 않아 눈에 안 보이는 어긋남이라 시험이 못질한다.
 */
describe('testBroker — 세션이 만료된 회 (서버가 401 을 안 낸다)', () => {
  const ARGS = { broker_code: 'upbit', api_key: 'k'.repeat(24), api_secret: 's'.repeat(24) }

  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status, headers: { 'Content-Type': 'application/json' },
    })
  }
  const LOGIN_REQUIRED = {
    ok: true, broker: 'upbit', verified: 'format', message: LOGIN_REQUIRED_FOR_PROBE_MESSAGE,
  }
  const PROBED = {
    ok: true, broker: 'upbit', verified: 'account',
    message: '실계좌 확인 — 거래소가 이 키로 잔고를 돌려주었습니다 (조회만 했고 주문은 내지 않았습니다).',
  }

  function urlOf(call: unknown[]): string { return String(call[0]) }
  function brokerTestCalls(mock: ReturnType<typeof vi.fn>): unknown[][] {
    return mock.mock.calls.filter((c) => urlOf(c).includes('/api/broker/test'))
  }

  afterEach(() => {
    setAuthToken(null)
    setRefreshToken(null)
    vi.unstubAllGlobals()
  })

  it('재발급에 성공하면 새 토큰으로 다시 물어, 거래소가 본 답을 돌려준다', async () => {
    let probes = 0
    const fetchMock = vi.fn(async (url: unknown) => {
      if (String(url).includes('/api/auth/refresh')) return json({ access_token: 'tok-new' })
      probes += 1
      return json(probes === 1 ? LOGIN_REQUIRED : PROBED)
    })
    vi.stubGlobal('fetch', fetchMock)
    setAuthToken('tok-old')
    setRefreshToken('ref-1')

    const res = await testBroker(ARGS)

    const calls = brokerTestCalls(fetchMock)
    expect(calls).toHaveLength(2)
    expect(headersOf(calls[0])['Authorization']).toBe('Bearer tok-old')
    expect(headersOf(calls[1])['Authorization']).toBe('Bearer tok-new')
    expect(res.verified).toBe('account')
  })

  it('refresh 토큰이 없으면 한 번만 보내고 서버 말을 그대로 돌려준다', async () => {
    const fetchMock = vi.fn(async () => json(LOGIN_REQUIRED))
    vi.stubGlobal('fetch', fetchMock)
    setAuthToken('tok-old')

    const res = await testBroker(ARGS)

    expect(brokerTestCalls(fetchMock)).toHaveLength(1)
    expect(res.message).toBe(LOGIN_REQUIRED_FOR_PROBE_MESSAGE)
  })

  it('재발급이 거절당하면 첫 응답 그대로다 — 그 회에는 그 말이 참이다', async () => {
    const fetchMock = vi.fn(async (url: unknown) => {
      if (String(url).includes('/api/auth/refresh')) return json({ detail: 'x' }, 401)
      return json(LOGIN_REQUIRED)
    })
    vi.stubGlobal('fetch', fetchMock)
    setAuthToken('tok-old')
    setRefreshToken('ref-dead')

    const res = await testBroker(ARGS)

    expect(brokerTestCalls(fetchMock)).toHaveLength(1)
    expect(res.message).toBe(LOGIN_REQUIRED_FOR_PROBE_MESSAGE)
    // 갱신 거절이면 `clearAuth()` 가 세션을 끝낸다 — 화면이 로그인으로 되돌릴 자리다.
    expect(getAuthToken()).toBeNull()
  })

  it('정말 로그인 전이면 재발급을 시도하지 않는다 — 서버 말이 맞다', async () => {
    const fetchMock = vi.fn(async () => json(LOGIN_REQUIRED))
    vi.stubGlobal('fetch', fetchMock)
    setAuthToken(null)
    setRefreshToken('ref-1')

    const res = await testBroker(ARGS)

    expect(fetchMock.mock.calls.filter((c) => urlOf(c).includes('/api/auth/refresh'))).toHaveLength(0)
    expect(brokerTestCalls(fetchMock)).toHaveLength(1)
    expect(res.message).toBe(LOGIN_REQUIRED_FOR_PROBE_MESSAGE)
  })

  it('서버가 다른 «형식까지만» 을 말한 회는 한 글자도 안 바꾼다', async () => {
    const OTHER_FORMAT = {
      ok: true, broker: 'upbit', verified: 'format',
      message: '거래소에 닿지 못해 입력 «형식»까지만 확인했습니다 — 키가 틀렸다는 뜻은 아닙니다.',
    }
    const fetchMock = vi.fn(async () => json(OTHER_FORMAT))
    vi.stubGlobal('fetch', fetchMock)
    setAuthToken('tok-old')
    setRefreshToken('ref-1')

    const res = await testBroker(ARGS)

    expect(brokerTestCalls(fetchMock)).toHaveLength(1)
    expect(res.message).toBe(OTHER_FORMAT.message)
  })
})
