import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchAccountSummary } from './backend'
import { NOT_LOGGED_IN_ACTION_TEXT, apiErrorText } from '../lib/apiErrorText'

/**
 * `fetchAccountSummary` 가 **사유를 들고 올라오는가** (2026-09-23, 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵃ`)
 *
 * ★무엇을 못 박나★ 종전에는 `catch { return null }` 로 예외를 버려서, 커뮤니티
 * 글쓰기의 [수익률 첨부] 가 **세션이 만료된 회에도** 「수익 정보를 불러올 수
 * 없습니다」 한 줄만 말했다. 그 자리의 `catch (e)`(`apiErrorText`)는 닿지 않는
 * 갈래였다. 여기서 다시 삼키면 그 병이 그대로 돌아오므로 시험으로 막는다.
 *
 * ★문장은 여기서 짓지 않는다★ 고객이 읽을 말은 제품 한 벌(`lib/apiErrorText`)이
 * 정한다 — 이 파일은 **그 한 벌에 닿는지**만 잰다.
 */
describe('fetchAccountSummary — 실패 사유를 삼키지 않는다', () => {
  let originalFetch: typeof globalThis.fetch

  beforeEach(() => {
    originalFetch = globalThis.fetch
    localStorage.clear()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('401 세션 만료는 서버가 준 한국어 사유로 올라온다', async () => {
    globalThis.fetch = vi.fn(async () => new Response(
      JSON.stringify({ detail: '세션이 만료되었습니다. 다시 로그인해주세요.' }),
      { status: 401 },
    )) as unknown as typeof fetch

    await expect(fetchAccountSummary()).rejects.toThrow(/세션이 만료되었습니다/)

    // 화면이 읽는 말 — 내부 경로·상태코드·JSON 껍데기는 남지 않는다.
    const err = await fetchAccountSummary().catch((e) => e)
    expect(apiErrorText(err, '잠시 후 다시 시도해주세요')).toBe(
      '세션이 만료되었습니다. 다시 로그인해주세요.',
    )
  })

  it('토큰 없이 부른 403 `Not authenticated` 도 한국어로 닿는다', async () => {
    globalThis.fetch = vi.fn(async () => new Response(
      JSON.stringify({ detail: 'Not authenticated' }),
      { status: 403 },
    )) as unknown as typeof fetch

    const err = await fetchAccountSummary().catch((e) => e)
    expect(err).toBeInstanceOf(Error)
    // 제품 한 벌이 정한 문장이다 — 여기서 글자를 새로 짓지 않는다.
    expect(apiErrorText(err, '잠시 후 다시 시도해주세요')).toBe(NOT_LOGGED_IN_ACTION_TEXT)
  })

  it('서버가 2xx 로 준 값은 그대로 돌려준다', async () => {
    globalThis.fetch = vi.fn(async () => new Response(
      JSON.stringify({ total_profit: 1234, total_profit_rate: 1.5 }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as unknown as typeof fetch

    await expect(fetchAccountSummary()).resolves.toEqual({
      total_profit: 1234,
      total_profit_rate: 1.5,
    })
  })

  it('2xx 인데 본문이 `null` 인 회는 종전대로 `null` 이다(사유를 지어내지 않는다)', async () => {
    globalThis.fetch = vi.fn(async () => new Response('null', {
      status: 200, headers: { 'Content-Type': 'application/json' },
    })) as unknown as typeof fetch

    await expect(fetchAccountSummary()).resolves.toBeNull()
  })
})
