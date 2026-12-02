/**
 * 서버 재시작 중 토큰 재발급이 502 를 받아도 로그아웃하지 않는다 (2026-11-06).
 *
 * ★근거★ 배포·재시작 동안 nginx 는 몇 초간 502 를 준다. `tryRefreshToken` 이 `!res.ok`
 * 면 무조건 `clearAuth()` 를 불러, 그 몇 초에 재발급이 겹친 고객은 강제 로그아웃됐다
 * (외부 점검 지적 「PC 프로그램은 재시작 중 강제 로그아웃」). 폰(`client.ts`)은 이미
 * 4xx 만 거절로 본다 — 같은 규칙으로 맞춘다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAuthToken, getRefreshToken, isRefreshRejected, setAuthToken, setRefreshToken, tryRefreshToken } from './backend'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  setAuthToken(null)
  setRefreshToken(null)
  vi.unstubAllGlobals()
})

describe('tryRefreshToken — 서버 사정과 토큰 거절을 가른다', () => {
  it.each([502, 503, 504, 500, 429, 408])('%i 이면 세션을 지키고 false', async (status) => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ detail: 'x' }, status)))
    setAuthToken('tok-old')
    setRefreshToken('ref-1')
    expect(await tryRefreshToken()).toBe(false)
    expect(getRefreshToken()).toBe('ref-1')
    expect(getAuthToken()).toBe('tok-old')
  })

  it.each([401, 403, 400, 422])('%i(거절) 이면 종전대로 세션을 닫는다', async (status) => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ detail: '무효' }, status)))
    setAuthToken('tok-old')
    setRefreshToken('ref-1')
    expect(await tryRefreshToken()).toBe(false)
    expect(getRefreshToken()).toBeNull()
    expect(getAuthToken()).toBeNull()
  })

  it('성공이면 새 토큰을 저장한다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ access_token: 'tok-new', refresh_token: 'ref-2' })))
    setRefreshToken('ref-1')
    expect(await tryRefreshToken()).toBe(true)
    expect(getAuthToken()).toBe('tok-new')
    expect(getRefreshToken()).toBe('ref-2')
  })

  it('판정 표', () => {
    expect(isRefreshRejected(401)).toBe(true)
    expect(isRefreshRejected(502)).toBe(false)
    expect(isRefreshRejected(429)).toBe(false)
  })
})
