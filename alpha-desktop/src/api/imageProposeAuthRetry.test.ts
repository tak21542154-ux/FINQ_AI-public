/**
 * `postImagePropose` 는 multipart 라 `authedFetch` 를 못 거친다 — 그래서 401 재발급·
 * 재시도를 이 함수 안에 직접 둬야 한다(`sendImagePropose` + `tryRefreshToken`).
 *
 * ★근거(BACKLOG ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵇ¹ ⑴)★ 세션이 만료된 채(60분 넘게 켜 둔 앱) 운영자가
 * 이미지 전략제안을 올리면 401 로 멎었다 — `sendBrokerTest`/`testBroker` 가 이미 둔
 * 「재발급 한 번, 재시도 한 번」이 이 경로에만 없었다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 요청 본문이 FormData 가 아니면 깨뜨린다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { postImagePropose, setAuthToken, setRefreshToken, getAuthToken } from './backend'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json' },
  })
}

function headersOf(call: unknown[]): Record<string, string> {
  return ((call[1] as RequestInit)?.headers || {}) as Record<string, string>
}

function urlOf(call: unknown[]): string { return String(call[0]) }
function proposeCalls(mock: ReturnType<typeof vi.fn>): unknown[][] {
  return mock.mock.calls.filter((c) => urlOf(c).includes('/api/ai/image-propose'))
}

afterEach(() => {
  setAuthToken(null)
  setRefreshToken(null)
  vi.unstubAllGlobals()
})

describe('postImagePropose — 401 재발급·재시도', () => {
  it('401 이면 재발급해 같은 FormData 를 새 토큰으로 다시 보낸다', async () => {
    let probes = 0
    const fetchMock = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).includes('/api/auth/refresh')) return json({ access_token: 'tok-new' })
      if (!(init?.body instanceof FormData)) {
        throw new Error('image-propose 요청이 FormData 가 아니다 — 잰 척하지 않는다')
      }
      probes += 1
      return probes === 1 ? json({ detail: '만료' }, 401) : json({ ok: true, matched_count: 1 })
    })
    vi.stubGlobal('fetch', fetchMock)
    setAuthToken('tok-old')
    setRefreshToken('ref-1')

    const res = await postImagePropose(null, { symbols: '삼성전자' })

    const calls = proposeCalls(fetchMock)
    expect(calls).toHaveLength(2)
    expect(headersOf(calls[0])['Authorization']).toBe('Bearer tok-old')
    expect(headersOf(calls[1])['Authorization']).toBe('Bearer tok-new')
    expect(res.ok).toBe(true)
  })

  it('refresh 토큰이 없으면 한 번만 보내고 401 오류를 그대로 던진다', async () => {
    const fetchMock = vi.fn(async () => json({ detail: '만료됨' }, 401))
    vi.stubGlobal('fetch', fetchMock)
    setAuthToken('tok-old')

    await expect(postImagePropose(null, { symbols: '삼성전자' })).rejects.toThrow('만료됨')
    expect(proposeCalls(fetchMock)).toHaveLength(1)
  })

  it('재발급이 거절당하면 첫 401 오류를 그대로 던진다 — 세션이 끝난다', async () => {
    const fetchMock = vi.fn(async (url: unknown) => {
      if (String(url).includes('/api/auth/refresh')) return json({ detail: 'x' }, 401)
      return json({ detail: '만료됨' }, 401)
    })
    vi.stubGlobal('fetch', fetchMock)
    setAuthToken('tok-old')
    setRefreshToken('ref-dead')

    await expect(postImagePropose(null, { symbols: '삼성전자' })).rejects.toThrow('만료됨')
    expect(proposeCalls(fetchMock)).toHaveLength(1)
    expect(getAuthToken()).toBeNull()
  })

  it('200 이면 재발급을 시도하지 않는다', async () => {
    const fetchMock = vi.fn(async () => json({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)
    setAuthToken('tok-old')
    setRefreshToken('ref-1')

    await postImagePropose(null, { symbols: '삼성전자' })

    expect(fetchMock.mock.calls.filter((c) => urlOf(c).includes('/api/auth/refresh'))).toHaveLength(0)
    expect(proposeCalls(fetchMock)).toHaveLength(1)
  })
})
