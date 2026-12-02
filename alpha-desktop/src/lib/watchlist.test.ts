import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  WATCHLIST_KEY, WATCHLIST_NAMES_KEY,
  loadWatchlist, loadWatchlistResult, saveWatchlist,
  loadWatchlistNames, loadWatchlistNamesResult, rememberWatchlistName,
} from './watchlist'

const SEED = ['035420', '051910', '207940']

/** `localStorage` 가 «던지는» 회를 만든다(사생활 모드·용량·저장소 손상). */
function breakRead() {
  vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation(() => {
    throw new Error('SecurityError: access denied')
  })
}

describe('관심종목 저장소 — 「못 읽었다」와 「읽었는데 담긴 것이 없다」를 가른다', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.restoreAllMocks() })

  it('한 번도 담은 적이 없으면 씨앗을 주고, 그것은 저장해도 되는 목록이다', () => {
    expect(loadWatchlistResult()).toEqual({ ok: true, codes: SEED })
  })

  it('담긴 목록을 그대로 읽는다', () => {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(['005930', 'KRW-BTC']))
    expect(loadWatchlistResult()).toEqual({ ok: true, codes: ['005930', 'KRW-BTC'] })
  })

  it('담긴 값이 깨졌으면 ok:true — 지킬 옛 목록이 애초에 없다', () => {
    localStorage.setItem(WATCHLIST_KEY, '{{{')
    expect(loadWatchlistResult()).toEqual({ ok: true, codes: [] })
    localStorage.setItem(WATCHLIST_KEY, '{"a":1}')
    expect(loadWatchlistResult()).toEqual({ ok: true, codes: [] })
  })

  it('★못 읽은 회는 ok:false 다 — 빈 목록과 같은 것이 아니다★', () => {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(['005930']))
    breakRead()
    const r = loadWatchlistResult()
    expect(r.ok).toBe(false)
    expect(r.codes).toEqual([])
  })

  it('loadWatchlist 는 종전과 같은 값을 돌려준다(부르는 화면 셋은 안 바뀐다)', () => {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(['005930']))
    expect(loadWatchlist()).toEqual(['005930'])
    localStorage.removeItem(WATCHLIST_KEY)
    expect(loadWatchlist()).toEqual(SEED)
  })

  it('저장이 막혀도 던지지 않고, 같은 창의 다른 패널에는 신호를 쏜다', () => {
    vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    const heard: unknown[] = []
    const onChange = (e: Event) => heard.push((e as CustomEvent).detail)
    window.addEventListener('alpha:watchlist-changed', onChange)
    expect(() => saveWatchlist(['005930'])).not.toThrow()
    window.removeEventListener('alpha:watchlist-changed', onChange)
    expect(heard).toEqual([{ codes: ['005930'] }])
  })
})

describe('종목명 기억 — 못 읽은 회에는 아예 쓰지 않는다', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.restoreAllMocks() })

  it('담긴 이름 지도를 읽고, 없으면 빈 지도다', () => {
    expect(loadWatchlistNamesResult()).toEqual({ ok: true, names: {} })
    localStorage.setItem(WATCHLIST_NAMES_KEY, JSON.stringify({ 'KRW-XRP': '리플' }))
    expect(loadWatchlistNames()).toEqual({ 'KRW-XRP': '리플' })
  })

  it('읽을 수 있으면 옛 이름을 지키며 새 이름을 더한다', () => {
    localStorage.setItem(WATCHLIST_NAMES_KEY, JSON.stringify({ 'KRW-XRP': '리플' }))
    rememberWatchlistName('KRW-BTC', '비트코인')
    expect(loadWatchlistNames()).toEqual({ 'KRW-XRP': '리플', 'KRW-BTC': '비트코인' })
  })

  it('★못 읽은 회에는 저장소를 건드리지 않는다 — 여태 외운 이름이 살아남는다★', () => {
    localStorage.setItem(WATCHLIST_NAMES_KEY, JSON.stringify({ 'KRW-XRP': '리플' }))
    breakRead()
    const setItem = vi.spyOn(globalThis.localStorage, 'setItem')
    rememberWatchlistName('KRW-BTC', '비트코인')
    expect(setItem).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    expect(loadWatchlistNames()).toEqual({ 'KRW-XRP': '리플' })
  })

  it('담긴 값이 깨진 회는 그대로 쓴다 — 잃을 옛 이름이 없다', () => {
    localStorage.setItem(WATCHLIST_NAMES_KEY, '{{{')
    rememberWatchlistName('KRW-BTC', '비트코인')
    expect(loadWatchlistNames()).toEqual({ 'KRW-BTC': '비트코인' })
  })
})
