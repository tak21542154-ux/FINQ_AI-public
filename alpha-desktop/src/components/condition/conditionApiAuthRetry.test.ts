/**
 * 조건검색 호출도 **401 이면 토큰을 재발급해 한 번 더 보낸다** (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′²¹¹ᵃ)
 *
 * ★왜 시험이 필요한가★ 이 어긋남은 **화면에 아무 표시 없이** 산다. 액세스 토큰이
 * 살아 있는 동안은 두 길이 똑같이 동작하고, 60분이 지난 뒤에야 이 파일만 멎는다.
 * 그때 고객이 보는 것은 「조건검색을 실행하지 못했습니다 (401)」 한 줄이고, 옆
 * 패널은 멀쩡하니 원인이 세션이라는 단서가 화면 어디에도 없다.
 *
 * ★`clearAuth` 갈래는 여기서 안 잰다★ refresh 가 서버에 거절당한 회에 세션을 닫는
 * 것은 `backend.ts` 의 `tryRefreshToken` 이고, 그 자리는 이 파일이 생기기 전부터
 * 있었다 — 규칙을 두 벌로 두지 않으려고 이 시험은 «다시 보내는가» 만 못질한다.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { listConditions } from './conditionApi'
import { setAuthToken, setRefreshToken } from '../../api/backend'

function authOf(call: unknown[]): string | undefined {
  return ((call[1] as RequestInit)?.headers as Record<string, string>)?.['Authorization']
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('condFetch — 401 재발급', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    setAuthToken('old-access')
    setRefreshToken('refresh-1')
  })

  afterEach(() => {
    setAuthToken(null)
    setRefreshToken(null)
    vi.unstubAllGlobals()
  })

  it('401 을 받으면 refresh 로 새 토큰을 받아 **새 토큰으로** 다시 보낸다', async () => {
    fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/api/auth/refresh')) {
        return jsonRes({ access_token: 'new-access', refresh_token: 'refresh-2' })
      }
      // 첫 회만 401, 두 번째(재발급 뒤)는 정상.
      const calls = fetchMock.mock.calls.filter((c) => !String(c[0]).includes('/api/auth/refresh'))
      if (calls.length <= 1) return new Response('Not authenticated', { status: 401 })
      return jsonRes({ items: [] })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(listConditions()).resolves.toEqual({ items: [] })

    const condCalls = fetchMock.mock.calls.filter((c) => String(c[0]).includes('/api/condition'))
    expect(condCalls).toHaveLength(2)
    expect(authOf(condCalls[0])).toBe('Bearer old-access')
    // ★재발급 «뒤» 의 토큰으로 보내야 값이 있다 — 같은 토큰으로 다시 보내면 또 401 이다.
    expect(authOf(condCalls[1])).toBe('Bearer new-access')
  })

  it('재발급이 거절되면 다시 보내지 않고, 받은 401 을 종전 꼴 그대로 던진다', async () => {
    fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/api/auth/refresh')) {
        return new Response('{"detail":"만료"}', { status: 401 })
      }
      return new Response('Not authenticated', { status: 401 })
    })
    vi.stubGlobal('fetch', fetchMock)

    // `lib/apiErrorText:24` 가 읽는 `<코드>: <본문>` 형식 — 한 글자도 안 바뀐다.
    await expect(listConditions()).rejects.toThrow('401: Not authenticated')
    const condCalls = fetchMock.mock.calls.filter((c) => String(c[0]).includes('/api/condition'))
    expect(condCalls).toHaveLength(1)
  })

  it('refresh 토큰이 없으면 재발급을 시도하지 않는다', async () => {
    setRefreshToken(null)
    fetchMock = vi.fn(async () => new Response('Not authenticated', { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(listConditions()).rejects.toThrow('401: Not authenticated')
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/api/auth/refresh'))).toBe(false)
  })

  it('200 인 회에는 한 번만 보낸다 — 종전과 같다', async () => {
    fetchMock = vi.fn(async () => jsonRes({ items: [] }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(listConditions()).resolves.toEqual({ items: [] })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(authOf(fetchMock.mock.calls[0])).toBe('Bearer old-access')
    expect(
      ((fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>)['Content-Type'],
    ).toBe('application/json')
  })
})
