import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchAIScan } from './backend'
import { aiScanFailHint } from '../lib/aiScanLoadState'

/**
 * `fetchAIScan` 이 **사유를 들고 올라오는가** (2026-09-23, 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵇ`)
 *
 * ★무엇을 못 박나★ 종전에는 `if (!res.ok) return null` 로 **본문도 안 읽고** 접어서,
 * 매매화면 「AI 포착종목」 스트립이 백엔드가 503 으로 사유를 보낸 회에도
 * 「백엔드에 연결하지 못했습니다. 연결을 확인해주세요.」라고만 말했다. 서버는
 * 답했는데 못 닿았다고 말한 것이고, 고객은 자기 인터넷을 붙잡았다(§178).
 * 여기서 다시 삼키면 그 병이 그대로 돌아오므로 시험으로 막는다.
 *
 * ★`null` 계약은 그대로다★ 부르는 화면의 빈 상태가 그 값에 걸려 있다 —
 * 이 시험은 «사유가 함께 올라오는가» 만 잰다.
 */
describe('fetchAIScan — 실패 사유를 삼키지 않는다', () => {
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

  it('★503 스캐너 사유가 `onError` 로 올라오고, 화면 문장이 그 말이 된다★', async () => {
    globalThis.fetch = vi.fn(async () => new Response(
      JSON.stringify({ detail: '신호 스캐너 데이터 연결 안 됨' }),
      { status: 503 },
    )) as unknown as typeof fetch

    let seen: unknown = null
    await expect(fetchAIScan((e) => { seen = e })).resolves.toBeNull()
    expect(seen).toBeInstanceOf(Error)
    expect(aiScanFailHint(seen)).toBe('신호 스캐너 데이터 연결 안 됨')
  })

  it('`onError` 없이 불러도 종전과 같이 조용히 `null` 이다', async () => {
    globalThis.fetch = vi.fn(async () => new Response('', { status: 500 })) as unknown as typeof fetch
    await expect(fetchAIScan()).resolves.toBeNull()
  })

  it('서버가 2xx 로 준 스캔 결과는 그대로 돌려준다', async () => {
    globalThis.fetch = vi.fn(async () => new Response(
      JSON.stringify({ generated_at: 'x', universe: { coin: 1, stock: 2 }, total: 0, buy_count: 0, watch_count: 0, items: [] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as unknown as typeof fetch

    const r = await fetchAIScan()
    expect(r?.items).toEqual([])
  })

  it('서버에 닿지도 못한 회도 `onError` 를 타되, 화면 문장은 종전 그대로다', async () => {
    globalThis.fetch = vi.fn(async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch

    let seen: unknown = null
    await expect(fetchAIScan((e) => { seen = e })).resolves.toBeNull()
    expect(aiScanFailHint(seen)).toContain('연결을 확인해주세요')
  })
})
