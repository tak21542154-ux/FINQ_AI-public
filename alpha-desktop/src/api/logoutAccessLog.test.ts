/**
 * [로그아웃] 을 누른 회가 **서버 접속 기록**에 한 줄 남는가 (조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ¹).
 *
 * ★여기서 못박는 것★ 앞 조각(ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ)이 백엔드 `POST /api/auth/logout` 을 세웠고
 * 「내 기록 › 접속」 두 기기가 「로그아웃」이라는 이름표까지 갖췄는데, **PC 는 그 길을
 * 부르는 자리가 0건**이었다(`git grep 'auth/logout' alpha-desktop` → 0건). 그래서
 * 데스크톱으로만 매매하는 고객에게는 그 줄이 한 줄도 안 떴다. 아래 시험이 그 0건을
 * 되돌아오지 못하게 막는다.
 *
 * ★§178 — 「누른 회」만 적는다★ `clearAuth()` 를 부르는 자리는 셋인데(refresh 거절 ·
 * [로그아웃] · 회원 탈퇴) 고객이 누른 것은 둘째뿐이다. 나머지 둘에서 「로그아웃」을
 * 적으면 고객이 «내가 눌렀다»고 읽는다 — 그 두 갈래의 **0건**도 같이 못박는다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearAuth, recordLogout, setAuthToken, setRefreshToken } from './backend'

let originalFetch: typeof globalThis.fetch

/** 호출된 로그아웃 기록 요청만 골라낸다. */
function logoutCalls(f: ReturnType<typeof vi.fn>) {
  return f.mock.calls.filter((c) => String(c[0]).includes('/api/auth/logout'))
}

function okFetch() {
  return vi.fn(() => Promise.resolve(new Response('{"ok":true}', { status: 200 })))
}

beforeEach(() => {
  originalFetch = globalThis.fetch
  localStorage.clear()
})

afterEach(() => {
  globalThis.fetch = originalFetch
  setAuthToken(null)
  setRefreshToken(null)
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('recordLogout', () => {
  it('토큰을 싣고 POST /api/auth/logout 을 부른다', async () => {
    const f = okFetch()
    globalThis.fetch = f as unknown as typeof fetch
    setAuthToken('tok-abc')

    await expect(recordLogout()).resolves.toBe(true)

    const calls = logoutCalls(f)
    expect(calls).toHaveLength(1)
    const init = calls[0][1] as RequestInit
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer tok-abc')
  })

  it('★들고 있는 세션이 없으면 아예 안 부른다★ 서버는 토큰으로만 누구인지 안다', async () => {
    const f = okFetch()
    globalThis.fetch = f as unknown as typeof fetch
    setAuthToken(null)

    await expect(recordLogout()).resolves.toBe(false)
    expect(logoutCalls(f)).toHaveLength(0)
  })

  it('★절대 던지지 않는다★ 네트워크가 끊겨도 false 만 낸다', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch
    setAuthToken('tok-abc')

    await expect(recordLogout()).resolves.toBe(false)
  })

  it('★구버전 서버(404)여도 던지지 않는다★', async () => {
    globalThis.fetch = vi.fn(() => Promise.resolve(new Response('', { status: 404 }))) as unknown as typeof fetch
    setAuthToken('tok-abc')

    await expect(recordLogout()).resolves.toBe(false)
  })
})

describe("clearAuth('logout') — 고객이 누른 회", () => {
  it('★토큰을 버리기 전에 기록한다★ 지운 뒤 부르면 주인 없는 요청이 된다', async () => {
    const f = okFetch()
    globalThis.fetch = f as unknown as typeof fetch
    setAuthToken('tok-abc')
    setRefreshToken('ref-abc')

    clearAuth('logout')

    const calls = logoutCalls(f)
    expect(calls, 'PC 로그아웃이 기록을 부르지 않는다').toHaveLength(1)
    expect((calls[0][1] as RequestInit).headers as Record<string, string>)
      .toMatchObject({ Authorization: 'Bearer tok-abc' })
    // 그러고 나서 토큰은 종전과 똑같이 버려진다.
    expect(localStorage.getItem('alpha_token')).toBeNull()
    expect(localStorage.getItem('alpha_refresh')).toBeNull()
  })

  it('기록이 실패해도 로그아웃은 그대로 끝난다 — 안 잡힌 거부를 남기지 않는다', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch
    setAuthToken('tok-abc')

    expect(() => clearAuth('logout')).not.toThrow()
    expect(localStorage.getItem('alpha_token')).toBeNull()
    // 마이크로태스크를 비워, 위 거부가 안 잡힌 채 남아 있으면 여기서 터지게 한다.
    await Promise.resolve()
    await Promise.resolve()
  })

  it('★로그인하지 않은 채 불려도 요청이 0건이다★', () => {
    const f = okFetch()
    globalThis.fetch = f as unknown as typeof fetch
    setAuthToken(null)

    clearAuth('logout')
    expect(logoutCalls(f)).toHaveLength(0)
  })
})

describe('★§178★ 고객이 누르지 않은 회는 「로그아웃」을 적지 않는다', () => {
  it("'expired'(refresh 거절)에서는 0건 — 누른 적이 없는 회다", () => {
    const f = okFetch()
    globalThis.fetch = f as unknown as typeof fetch
    setAuthToken('tok-abc')

    clearAuth('expired')
    expect(logoutCalls(f), '만료가 「로그아웃」으로 적힌다').toHaveLength(0)
  })

  it("사유를 안 넘기면(기본값 'expired') 0건", () => {
    const f = okFetch()
    globalThis.fetch = f as unknown as typeof fetch
    setAuthToken('tok-abc')

    clearAuth()
    expect(logoutCalls(f)).toHaveLength(0)
  })

  it("'account_deleted'(회원 탈퇴)에서는 0건 — 계정 자체가 사라진 회다", () => {
    const f = okFetch()
    globalThis.fetch = f as unknown as typeof fetch
    setAuthToken('tok-abc')

    clearAuth('account_deleted')
    expect(logoutCalls(f)).toHaveLength(0)
  })
})
