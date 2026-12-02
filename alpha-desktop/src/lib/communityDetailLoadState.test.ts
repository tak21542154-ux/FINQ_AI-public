import { describe, it, expect } from 'vitest'
import {
  communityDetailLoadView,
  detailLoadReason,
  detailRefreshFailedNote,
  keepsShowingPost,
  DETAIL_REFRESHING_NOTE,
} from './communityDetailLoadState'

describe('communityDetailLoadView', () => {
  it('첫 조회 대기 중이면 loading', () => {
    expect(communityDetailLoadView(false, null, true)).toEqual({ kind: 'loading' })
  })

  it('한 번도 못 받았고 실패했으면 unreachable — 사유를 그대로 보여 준다', () => {
    const v = communityDetailLoadView(false, new Error('/api/community/posts/7 → 500'), false)
    expect(v.kind).toBe('unreachable')
    if (v.kind === 'unreachable') {
      expect(v.note).toBe('글을 불러오지 못했습니다.')
      expect(v.reason).toContain('500')
    }
  })

  it('★핵심★ 받아 둔 글이 있는데 갱신이 실패하면 stale — 읽던 글을 지우지 않는다', () => {
    const v = communityDetailLoadView(true, new Error('Failed to fetch'), false)
    expect(v.kind).toBe('stale')
    expect(keepsShowingPost(v)).toBe(true)
    if (v.kind === 'stale') expect(v.reason).toBe('Failed to fetch')
  })

  it('★사유를 툴팁에 숨기지 않는다★ 갱신 실패 줄은 사유를 **본문 안에** 품는다', () => {
    const v = communityDetailLoadView(true, new Error('Failed to fetch'), false)
    expect(v.kind).toBe('stale')
    if (v.kind !== 'stale') return
    // 보이는 줄 하나만 읽어도 무엇이 실패했는지·왜 실패했는지가 다 있다.
    expect(v.note).toContain('Failed to fetch')
    expect(v.note).toBe('갱신하지 못했습니다(Failed to fetch) — 아래는 마지막으로 받은 내용입니다.')
    // `reason` 은 그대로 남는다 — 못 받은 갈래가 따로 그린다.
    expect(v.note).toContain(v.reason)
  })

  it('사유를 못 찾은 회에도 「알 수 없는 오류」라고 적는다 — 빈 괄호를 그리지 않는다', () => {
    const v = communityDetailLoadView(true, { code: 1 }, false)
    expect(v.kind).toBe('stale')
    if (v.kind === 'stale') {
      expect(v.note).toBe('갱신하지 못했습니다(알 수 없는 오류) — 아래는 마지막으로 받은 내용입니다.')
      expect(v.reason).toBe('알 수 없는 오류')
    }
  })

  it('«못 받은» 갈래의 문장은 한 글자도 안 바뀐다 — 그쪽은 사유를 이미 따로 그린다', () => {
    const v = communityDetailLoadView(false, new Error('Failed to fetch'), false)
    expect(v.kind).toBe('unreachable')
    if (v.kind === 'unreachable') {
      expect(v.note).toBe('글을 불러오지 못했습니다.')
      expect(v.note).not.toContain('Failed to fetch')
    }
  })

  it('WS new_comment 로 도는 조용한 재조회가 실패해도 오류 화면으로 바뀌지 않는다', () => {
    // ② WS new_comment → load() 재진입: everLoaded=true, pending=false
    const v = communityDetailLoadView(true, new Error('502'), false)
    expect(v.kind).not.toBe('unreachable')
    expect(keepsShowingPost(v)).toBe(true)
  })

  it('everLoaded 가 lastError 보다 앞선다 — 다시 시도 중(pending)이어도 stale 이다', () => {
    expect(communityDetailLoadView(true, new Error('x'), true).kind).toBe('stale')
  })

  it('받아 뒀고 마지막 조회도 성공했으면 ok — 아무 말도 덧붙이지 않는다', () => {
    const v = communityDetailLoadView(true, null, false)
    expect(v).toEqual({ kind: 'ok' })
    expect(detailRefreshFailedNote(v)).toBeNull()
    expect(keepsShowingPost(v)).toBe(true)
  })

  it('unreachable 은 글을 안 보여 준다(보여 줄 글이 없다)', () => {
    expect(keepsShowingPost(communityDetailLoadView(false, new Error('e'), false))).toBe(false)
    expect(keepsShowingPost(communityDetailLoadView(false, null, true))).toBe(false)
  })

  it('갱신 실패 동안에만 「갱신 실패」 한 줄이 붙는다', () => {
    expect(detailRefreshFailedNote(communityDetailLoadView(true, 'boom', false))).toBe('갱신 실패')
    expect(detailRefreshFailedNote(communityDetailLoadView(false, 'boom', false))).toBeNull()
  })

  it('조회가 끝났는데 실패도 아니고 받은 적도 없으면 없는 장애를 말하지 않는다', () => {
    expect(communityDetailLoadView(false, null, false)).toEqual({ kind: 'ok' })
  })

  it('사유는 지어내지 않는다 — 문자열·Error·그 밖', () => {
    expect(detailLoadReason(new Error('네트워크 끊김'))).toBe('네트워크 끊김')
    expect(detailLoadReason('타임아웃')).toBe('타임아웃')
    expect(detailLoadReason(new Error(''))).toBe('알 수 없는 오류')
    expect(detailLoadReason('')).toBe('알 수 없는 오류')
    expect(detailLoadReason({ code: 1 })).toBe('알 수 없는 오류')
    expect(detailLoadReason(undefined)).toBe('알 수 없는 오류')
  })
})

/**
 * ★[다시 시도] 를 누른 동안 띠가 사라지면 안 된다★ (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈˡ`)
 *
 * 화면(`CommunityDetailModal.tsx`)의 `load()` 는 맨 앞에서 `setError(null)` 을 한다.
 * 그래서 누르는 순간 `lastError` 가 없어지는데, 종전 판정에는 `everLoaded` 쪽에
 * `pending` 을 읽는 줄이 아예 없어 `ok` 로 떨어졌다 — 띠가 통째로 걷혔다가 최대
 * 20초 뒤에 되살아났고, 그 사이 화면은 «성공한 회» 와 구분되지 않았다(§178).
 */
describe('communityDetailLoadView — 다시 받는 중', () => {
  it('받아 둔 글이 있는데 다시 받는 중이면 refreshing 이다 (ok 로 떨어지지 않는다)', () => {
    const v = communityDetailLoadView(true, null, true)
    expect(v.kind).toBe('refreshing')
    expect(v).toEqual({ kind: 'refreshing', note: DETAIL_REFRESHING_NOTE })
  })

  it('다시 받는 동안에도 읽던 글과 입력바를 뺏지 않는다', () => {
    expect(keepsShowingPost(communityDetailLoadView(true, null, true))).toBe(true)
  })

  it('다시 받는 중을 「갱신 실패」라고 말하지 않는다', () => {
    expect(detailRefreshFailedNote(communityDetailLoadView(true, null, true))).toBeNull()
  })

  it('두 띠가 가리키는 본문이 같으므로 뒤 토막이 갈리지 않는다', () => {
    const stale = communityDetailLoadView(true, new Error('boom'), false)
    const tail = '아래는 마지막으로 받은 내용입니다.'
    expect(stale.kind === 'stale' && stale.note.endsWith(tail)).toBe(true)
    expect(DETAIL_REFRESHING_NOTE.endsWith(tail)).toBe(true)
  })

  it('조용한 재조회(WS 새 댓글)는 조용한 채로 둔다 — pending 을 안 세우면 ok 그대로다', () => {
    expect(communityDetailLoadView(true, null, false)).toEqual({ kind: 'ok' })
  })

  it('사유가 남아 있으면 사유가 먼저다 — 아는 것을 「갱신 중」으로 덮지 않는다', () => {
    expect(communityDetailLoadView(true, new Error('x'), true).kind).toBe('stale')
  })

  it('한 번도 못 받은 회는 종전대로 loading 이다 — refreshing 이 그 자리를 뺏지 않는다', () => {
    expect(communityDetailLoadView(false, null, true)).toEqual({ kind: 'loading' })
  })
})
