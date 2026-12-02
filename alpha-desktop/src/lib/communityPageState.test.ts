import { describe, it, expect } from 'vitest'
import {
  mergeCommunityPosts,
  communityMoreView,
  COMMUNITY_PAGE_SIZE,
} from './communityPageState'

const p = (id: number, like = 0) => ({ id, like_count: like })

describe('mergeCommunityPosts — 조용한 갱신이 읽던 페이지를 덮으면 안 된다', () => {
  it('2페이지를 이어붙인다 — 1페이지가 사라지지 않는다', () => {
    const page1 = [p(40), p(39)]
    const page2 = [p(38), p(37)]
    expect(mergeCommunityPosts(page1, page2).map((x) => x.id)).toEqual([40, 39, 38, 37])
  })

  it('★30초 폴링이 1페이지만 다시 줘도 [더 보기] 로 읽은 뒷 페이지가 남는다★', () => {
    // PC 는 폴링·포커스 복귀·visibilitychange·WS 이벤트가 전부 1페이지를 다시 읽는다.
    const loaded = [p(40), p(39), p(38), p(37)] // 2페이지까지 읽어 둔 상태
    const refreshed = [p(41), p(40), p(39)] // 새 글 41 이 생겨 1페이지만 다시 읽었다
    expect(mergeCommunityPosts(loaded, refreshed).map((x) => x.id)).toEqual([41, 40, 39, 38, 37])
  })

  it('같은 id 는 새로 받은 것이 이긴다 — 좋아요 수가 최신이 된다', () => {
    const merged = mergeCommunityPosts([p(10, 3)], [p(10, 7)])
    expect(merged).toHaveLength(1)
    expect(merged[0].like_count).toBe(7)
  })

  it('offset 페이징이 겹쳐 준 글을 두 번 그리지 않는다', () => {
    // 읽는 도중 새 글이 하나 생기면 2페이지가 1페이지의 마지막 글을 다시 준다
    const merged = mergeCommunityPosts([p(40), p(39)], [p(39), p(38)])
    expect(merged.map((x) => x.id)).toEqual([40, 39, 38])
  })

  it('한쪽이 비어도 다른 쪽을 그대로 돌려준다', () => {
    expect(mergeCommunityPosts([], [p(1)]).map((x) => x.id)).toEqual([1])
    expect(mergeCommunityPosts([p(1)], []).map((x) => x.id)).toEqual([1])
    expect(mergeCommunityPosts([], [])).toEqual([])
  })

  it('원본 배열을 건드리지 않는다', () => {
    const prev = [p(2)]
    mergeCommunityPosts(prev, [p(1)])
    expect(prev.map((x) => x.id)).toEqual([2])
  })
})

describe('communityMoreView — 20개가 전부인 척하지 않는다 (§178)', () => {
  const base = { shown: 20, total: 57, lastPageCount: 20, loadingMore: false, error: null }

  it('그릴 카드가 없으면 아무것도 안 붙인다 — 본문이 이미 말한다', () => {
    const v = communityMoreView({ ...base, shown: 0, total: 0, lastPageCount: 0 })
    expect(v.stage).toBe('hidden')
    expect(v.label).toBeNull()
  })

  it('전체 개수를 밝힌다 — 고객이 더 있다는 것을 안다', () => {
    const v = communityMoreView(base)
    expect(v.stage).toBe('more')
    expect(v.label).toBe('더 보기 (전체 57개 중 20개)')
    expect(v.note).toBeNull()
  })

  it('다 읽으면 끝이라고 말한다', () => {
    const v = communityMoreView({ ...base, shown: 57, lastPageCount: 17 })
    expect(v.stage).toBe('end')
    expect(v.label).toBe('전체 57개를 모두 보고 있습니다')
  })

  it('불러오는 중에는 다시 못 누르게 한다', () => {
    const v = communityMoreView({ ...base, loadingMore: true })
    expect(v.stage).toBe('loading')
  })

  it('★다음 페이지가 막혀도 읽던 목록을 지우지 않고 사유만 붙인다★', () => {
    const v = communityMoreView({ ...base, error: new Error('API Error: 503 — 서버 점검 중') })
    expect(v.stage).toBe('failed')
    expect(v.label).toBe('다시 시도')
    expect(v.note).toContain('서버 점검 중')
  })

  it('사유가 없는 값이 와도 없는 장애를 지어내지 않는다', () => {
    const v = communityMoreView({ ...base, error: {} })
    expect(v.stage).toBe('failed')
    expect(v.note).toContain('알 수 없는 오류')
  })

  it('실패는 로딩보다 나중이다 — 재시도 중에는 옛 사유를 다시 띄우지 않는다', () => {
    const v = communityMoreView({ ...base, loadingMore: true, error: new Error('x') })
    expect(v.stage).toBe('loading')
  })

  it('서버가 total 을 안 주면 개수를 지어내지 않는다', () => {
    const v = communityMoreView({ ...base, total: null })
    expect(v.stage).toBe('more')
    expect(v.label).toBe('더 보기')
  })

  it('total 이 없고 마지막 페이지가 덜 찼으면 끝이다', () => {
    const v = communityMoreView({ ...base, total: null, shown: 13, lastPageCount: 13 })
    expect(v.stage).toBe('end')
    expect(v.label).toBe('13개를 모두 보고 있습니다')
  })

  it('빈 페이지를 받으면 아무 일도 안 하는 버튼을 남기지 않는다', () => {
    // total 은 더 있다는데 실제로 0건이 왔다 — 버튼을 남기면 눌러도 그대로다
    const v = communityMoreView({ ...base, total: 57, shown: 20, lastPageCount: 0 })
    expect(v.stage).toBe('end')
    expect(v.label).toBe('20개를 모두 보고 있습니다')
  })

  it('페이지 크기는 백엔드 기본값과 같다', () => {
    expect(COMMUNITY_PAGE_SIZE).toBe(20)
  })
})

describe('폰과 같은 말을 한다 — 같은 계정이 기기마다 다른 말을 들으면 안 된다', () => {
  // 폰 `alpha-mobile/src/lib/communityPageState.ts` 의 조각 ㉞ 문구와 같은 한 벌.
  // 사유 줄만 PC 어휘(`listLoadReason`)라 여기서는 label 만 대조한다.
  it('라벨 문장이 폰과 글자까지 같다', () => {
    expect(communityMoreView({ shown: 20, total: 57, lastPageCount: 20, loadingMore: false, error: null }).label)
      .toBe('더 보기 (전체 57개 중 20개)')
    expect(communityMoreView({ shown: 57, total: 57, lastPageCount: 17, loadingMore: false, error: null }).label)
      .toBe('전체 57개를 모두 보고 있습니다')
    expect(communityMoreView({ shown: 20, total: null, lastPageCount: 20, loadingMore: false, error: null }).label)
      .toBe('더 보기')
    expect(communityMoreView({ shown: 20, total: 57, lastPageCount: 20, loadingMore: true, error: null }).label)
      .toBe('불러오는 중…')
    expect(communityMoreView({ shown: 20, total: 57, lastPageCount: 20, loadingMore: false, error: new Error('x') }).label)
      .toBe('다시 시도')
  })
})
