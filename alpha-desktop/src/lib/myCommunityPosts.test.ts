import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  MY_COMMUNITY_POSTS_KEY,
  parseStoredMyPostIds,
  readMyCommunityPostIdsResult,
  mergeMyPostIdForWrite,
  removeMyPostIdForWrite,
} from './myCommunityPosts'
import { getMyCommunityPostIds, addMyCommunityPostId, removeMyCommunityPostId } from '../api/backend'

/** `localStorage` 가 «던지는» 회를 만든다(사생활 모드·용량·저장소 손상). */
function breakGetItem() {
  vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation(() => {
    throw new Error('SecurityError')
  })
}

describe('parseStoredMyPostIds — 담긴 값에서 글 번호만 꺼낸다', () => {
  it('정상 배열', () => {
    expect(parseStoredMyPostIds(JSON.stringify([11, 12]))).toEqual([11, 12])
  })

  it('키가 없거나 빈 값이면 빈 목록', () => {
    expect(parseStoredMyPostIds(null)).toEqual([])
    expect(parseStoredMyPostIds('')).toEqual([])
  })

  it('깨진 값·배열이 아닌 값은 빈 목록 — 지킬 옛 표식이 애초에 없다', () => {
    expect(parseStoredMyPostIds('{{{')).toEqual([])
    expect(parseStoredMyPostIds('{"a":1}')).toEqual([])
  })

  it('숫자가 아니거나 유한하지 않은 것은 버린다', () => {
    expect(parseStoredMyPostIds('[1,"2",null,3]')).toEqual([1, 3])
  })
})

describe('readMyCommunityPostIdsResult — 「못 읽었다」와 「적어 둔 게 없다」를 가른다', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.restoreAllMocks() })

  it('읽었는데 담긴 것이 없으면 ok:true + 빈 목록', () => {
    expect(readMyCommunityPostIdsResult()).toEqual({ ok: true, ids: [] })
  })

  it('담긴 값이 깨진 회도 ok:true — 그 위에 써도 잃는 것이 없다', () => {
    localStorage.setItem(MY_COMMUNITY_POSTS_KEY, '{{{')
    expect(readMyCommunityPostIdsResult()).toEqual({ ok: true, ids: [] })
  })

  it('★저장소가 던진 회는 ok:false★ — 빈 목록이 아니라 «모르는 목록» 이다', () => {
    breakGetItem()
    expect(readMyCommunityPostIdsResult()).toEqual({ ok: false, ids: [] })
  })
})

describe('mergeMyPostIdForWrite / removeMyPostIdForWrite — 순수 규칙', () => {
  it('옛 표식 위에 더한다', () => {
    expect(mergeMyPostIdForWrite([11, 12], 13)).toEqual([11, 12, 13])
  })

  it('이미 담겨 있으면 null — 저장소를 쓸데없이 건드리지 않는다', () => {
    expect(mergeMyPostIdForWrite([11, 12], 12)).toBeNull()
  })

  it('하나만 뺀다', () => {
    expect(removeMyPostIdForWrite([11, 12, 13], 12)).toEqual([11, 13])
  })

  it('담겨 있지 않으면 null — 빈 목록을 쓰지 않는다', () => {
    expect(removeMyPostIdForWrite([11, 12], 99)).toBeNull()
  })
})

describe('★못 읽은 회에 표식이 통째로 날아가지 않는다★ (조각 ᵈʳᵛ-h⁴ᵏ″)', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.restoreAllMocks() })

  it('글을 하나 더 써도 저장소가 [방금 쓴 글] 하나로 갈리지 않는다', () => {
    localStorage.setItem(MY_COMMUNITY_POSTS_KEY, JSON.stringify([11, 12, 13]))
    const setItem = vi.spyOn(globalThis.localStorage, 'setItem')
    breakGetItem()
    addMyCommunityPostId(77)
    expect(setItem).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    expect(getMyCommunityPostIds()).toEqual([11, 12, 13])
  })

  it('글 하나를 지워도 빈 목록이 저장되지 않는다', () => {
    localStorage.setItem(MY_COMMUNITY_POSTS_KEY, JSON.stringify([11, 12, 13]))
    const setItem = vi.spyOn(globalThis.localStorage, 'setItem')
    breakGetItem()
    removeMyCommunityPostId(12)
    expect(setItem).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    expect(getMyCommunityPostIds()).toEqual([11, 12, 13])
  })

  it('읽을 수 있는 회에는 종전 그대로 더하고 뺀다', () => {
    localStorage.setItem(MY_COMMUNITY_POSTS_KEY, JSON.stringify([11, 12]))
    addMyCommunityPostId(13)
    expect(getMyCommunityPostIds()).toEqual([11, 12, 13])
    removeMyCommunityPostId(12)
    expect(getMyCommunityPostIds()).toEqual([11, 13])
  })

  it('저장소 쓰기가 막혀도 던지지 않는다 — 글은 이미 서버에 올라갔다', () => {
    vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    expect(() => addMyCommunityPostId(5)).not.toThrow()
    expect(() => removeMyCommunityPostId(5)).not.toThrow()
  })
})
