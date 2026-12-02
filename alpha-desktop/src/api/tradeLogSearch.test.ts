import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchMyTradeLogs, setAuthToken, TRADE_LOG_SEARCH_MAX } from './backend'

/**
 * 매매 로그를 **종목 이름으로** 좁히는 칸이 서버까지 닿는지 못박는다.
 *
 * ★왜 필요한가★ 「내 기록 › 매매 로그」의 종목 칸은 오래도록 `symbol`(종목코드
 * **완전일치**)로 나갔다. 고객이 아는 것은 「삼성전자」이지 `005930` 이 아니라서,
 * 쳐 넣으면 한 건도 안 걸리고 화면은 「기록이 0건」처럼 보였다 — 못 찾은 것을
 * '없다' 로 말하던 자리다(§178). 서버에는 코드·이름 **부분일치** 칸(`search`)이
 * 이미 있었고, 이 파일은 PC 가 그 칸으로 나가는지를 쿼리 문자열로 확인한다.
 * 손에 든 1페이지를 프론트에서 거르는 방식으로 되돌아가면 이 테스트가 깨진다.
 */

let originalFetch: typeof globalThis.fetch
let lastUrl = ''

function captureFetch() {
  return vi.fn((url: string) => {
    lastUrl = String(url)
    return Promise.resolve(new Response(
      '{"count":0,"total":0,"limit":50,"offset":0,"items":[]}',
      { status: 200, headers: { 'content-type': 'application/json' } },
    ))
  })
}

function q(): URLSearchParams {
  return new URLSearchParams(lastUrl.slice(lastUrl.indexOf('?') + 1))
}

beforeEach(() => {
  originalFetch = globalThis.fetch
  globalThis.fetch = captureFetch() as unknown as typeof globalThis.fetch
  lastUrl = ''
  setAuthToken('test-token')
})

afterEach(() => {
  globalThis.fetch = originalFetch
  setAuthToken(null)
})

describe('fetchMyTradeLogs — 종목 검색은 서버가 좁힌다', () => {
  it('종목명을 그대로 `search` 로 보낸다 (코드 완전일치 칸이 아니다)', async () => {
    await fetchMyTradeLogs({ days: 30, search: '삼성전자' })
    expect(q().get('search')).toBe('삼성전자')
    expect(q().get('symbol')).toBeNull()
  })

  it('종목코드로도 같은 칸을 쓴다 — 부분일치라 코드도 걸린다', async () => {
    await fetchMyTradeLogs({ search: '005930' })
    expect(q().get('search')).toBe('005930')
  })

  it('앞뒤 공백은 서버에 보내기 전에 턴다', async () => {
    await fetchMyTradeLogs({ search: '  삼성전자 \n' })
    expect(q().get('search')).toBe('삼성전자')
  })

  it('빈 값·공백뿐이면 칸 자체를 보내지 않는다 (전체 목록으로 돌아온다)', async () => {
    await fetchMyTradeLogs({ search: '   ' })
    expect(q().has('search')).toBe(false)
    await fetchMyTradeLogs({ search: '' })
    expect(q().has('search')).toBe(false)
  })

  it('서버 상한(40자)을 넘겨 보내지 않는다 — 넘기면 422 로 조회 자체가 죽는다', async () => {
    await fetchMyTradeLogs({ search: 'ㄱ'.repeat(60) })
    expect(q().get('search')!.length).toBe(TRADE_LOG_SEARCH_MAX)
  })

  it('`symbol`(코드 완전일치)의 뜻은 그대로다 — 다른 호출부가 쓴다', async () => {
    await fetchMyTradeLogs({ symbol: '005930' })
    expect(q().get('symbol')).toBe('005930')
    expect(q().has('search')).toBe(false)
  })

  it('페이지를 넘겨도 검색어를 놓치지 않는다 — [더 보기] 뒤가 전체 목록이 되면 안 된다', async () => {
    await fetchMyTradeLogs({ search: '삼성전자', offset: 50, limit: 50 })
    expect(q().get('search')).toBe('삼성전자')
    expect(q().get('offset')).toBe('50')
  })

  // ── 자산군 칸(조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²²) ─────────────────────────────────────
  it('자산군을 `asset_class` 로 보낸다 — 좁히는 일은 서버가 한다', async () => {
    await fetchMyTradeLogs({ days: 30, asset_class: 'spot' })
    expect(q().get('asset_class')).toBe('spot')
  })

  it('국내 선물옵션도 그대로 나간다 — 라우트가 일곱을 받는다', async () => {
    await fetchMyTradeLogs({ asset_class: 'kr_options' })
    expect(q().get('asset_class')).toBe('kr_options')
  })

  it('자산군을 안 걸면 칸을 아예 안 보낸다 (전체)', async () => {
    await fetchMyTradeLogs({ days: 30 })
    expect(q().has('asset_class')).toBe(false)
  })

  it('페이지를 넘겨도 자산군을 놓치지 않는다 — [더 보기] 뒤가 전체가 되면 안 된다', async () => {
    await fetchMyTradeLogs({ asset_class: 'futures', offset: 50, limit: 50 })
    expect(q().get('asset_class')).toBe('futures')
    expect(q().get('offset')).toBe('50')
  })

  it('미로그인이면 아예 호출하지 않는다 (빈 결과)', async () => {
    setAuthToken(null)
    const resp = await fetchMyTradeLogs({ search: '삼성전자' })
    expect(resp.items).toEqual([])
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })
})
