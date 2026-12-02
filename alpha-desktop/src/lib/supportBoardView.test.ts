import { describe, it, expect } from 'vitest'
import {
  supportLabel,
  supportComposeCheck,
  supportReplyCheck,
  supportReplyCountText,
  supportStaffReplyText,
  supportAnswerBadge,
  supportListView,
  supportStaleNote,
  supportMoreView,
  supportMergePosts,
  SUPPORT_PAGE_SIZE,
  SUPPORT_CONTENT_MAX,
  SUPPORT_TITLE_MAX,
} from './supportBoardView'

describe('supportLabel — 서버가 문구의 주인', () => {
  it('서버가 준 문구를 그대로 쓴다', () => {
    expect(supportLabel('오류 신고', 'bug')).toBe('오류 신고')
  })
  it('서버가 안 주면 저장값 그대로 — 이름을 지어내지 않는다(§178)', () => {
    expect(supportLabel('', 'billing')).toBe('billing')
    expect(supportLabel(null, 'billing')).toBe('billing')
    expect(supportLabel(undefined, undefined)).toBe('')
  })
  it('공백만 준 것은 준 것이 아니다', () => {
    expect(supportLabel('   ', 'bug')).toBe('bug')
  })
})

describe('supportComposeCheck — 서버와 같은 규칙', () => {
  it('정상 입력은 통과', () => {
    expect(supportComposeCheck({ kind: 'bug', title: '차트가 안 뜹니다', content: '실행하면 흰 화면' }))
      .toEqual({ ok: true, reason: null })
  })
  it('모르는 유형은 막는다', () => {
    expect(supportComposeCheck({ kind: 'rant', title: '제목', content: '내용입니다' }).ok).toBe(false)
  })
  it('유형은 대소문자를 가리지 않는다(서버도 lower 로 받는다)', () => {
    expect(supportComposeCheck({ kind: 'BUG', title: '제목', content: '내용입니다' }).ok).toBe(true)
  })
  it('제목 1자는 서버가 400 을 준다 — 보내기 전에 막는다', () => {
    const r = supportComposeCheck({ kind: 'bug', title: 'ㅇ', content: '내용입니다' })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('제목')
  })
  it('공백만 적은 제목은 빈 제목이다', () => {
    expect(supportComposeCheck({ kind: 'bug', title: '   ', content: '내용입니다' }).ok).toBe(false)
  })
  it('내용 4자는 막는다(서버 CONTENT_MIN=5)', () => {
    const r = supportComposeCheck({ kind: 'suggestion', title: '건의합니다', content: '1234' })
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('내용')
  })
  it('상한을 넘으면 잘라 보내지 않고 알려 준다', () => {
    expect(supportComposeCheck({ kind: 'bug', title: 'ㄱ'.repeat(SUPPORT_TITLE_MAX + 1), content: '내용입니다' }).ok).toBe(false)
    expect(supportComposeCheck({ kind: 'bug', title: '제목', content: 'ㄱ'.repeat(SUPPORT_CONTENT_MAX + 1) }).ok).toBe(false)
  })
})

describe('supportReplyCheck', () => {
  it('빈 답글은 막는다', () => {
    expect(supportReplyCheck('  ').ok).toBe(false)
  })
  it('한 글자도 서버가 받는다(REPLY_MIN=1)', () => {
    expect(supportReplyCheck('넵').ok).toBe(true)
  })
})

describe('supportReplyCountText — 「답변」이라고 말하지 않는다(§178)', () => {
  it('0개면 아무 말도 하지 않는다', () => {
    expect(supportReplyCountText(0)).toBeNull()
    expect(supportReplyCountText(undefined)).toBeNull()
  })
  it('내가 덧붙인 것도 섞여 있으므로 「답글」이라고만 한다', () => {
    expect(supportReplyCountText(2)).toBe('답글 2')
    expect(supportReplyCountText(2)).not.toContain('답변')
  })
  it('숫자가 아니면 세지 않는다', () => {
    expect(supportReplyCountText('3' as unknown)).toBeNull()
    expect(supportReplyCountText(NaN)).toBeNull()
  })
})

describe('supportListView', () => {
  const base = { loggedIn: true, loadedOnce: false, loading: false, error: null, count: 0 }
  it('비로그인은 로그인 안내', () => {
    expect(supportListView({ ...base, loggedIn: false }).kind).toBe('need-login')
  })
  it('첫 로딩', () => {
    expect(supportListView({ ...base, loading: true }).kind).toBe('loading')
  })
  it('첫 로딩 실패는 사유를 그대로 낸다', () => {
    const v = supportListView({ ...base, error: '서버에 연결하지 못했습니다' })
    expect(v.kind).toBe('error')
    expect(v.note).toBe('서버에 연결하지 못했습니다')
  })
  it('글이 없으면 빈 상태', () => {
    expect(supportListView({ ...base, loadedOnce: true }).kind).toBe('empty')
  })
  it('★새로고침이 실패해도 읽어 둔 목록을 지우지 않는다★', () => {
    const v = supportListView({ ...base, loadedOnce: true, error: '타임아웃', count: 3 })
    expect(v.kind).toBe('list')
  })
  it('읽어 둔 것이 없는데 새로고침도 실패하면 빈 상태로 둔다', () => {
    expect(supportListView({ ...base, loadedOnce: true, error: '타임아웃', count: 0 }).kind).toBe('empty')
  })
})

describe('supportStaleNote', () => {
  it('첫 로딩 실패에는 붙지 않는다(그 자리는 error 가 말한다)', () => {
    expect(supportStaleNote({ loadedOnce: false, error: '타임아웃' })).toBeNull()
  })
  it('읽은 뒤 실패하면 마지막 값임을 밝힌다', () => {
    expect(supportStaleNote({ loadedOnce: true, error: '타임아웃' })).toContain('마지막으로 읽은')
  })
  it('실패가 없으면 아무 말도 안 한다', () => {
    expect(supportStaleNote({ loadedOnce: true, error: null })).toBeNull()
  })
})

describe('supportStaffReplyText — 「답이 왔는가」를 말하는 유일한 값', () => {
  it('운영자 답변이 있으면 그 수를 말한다', () => {
    expect(supportStaffReplyText(1)).toBe('운영자 답변 1')
    expect(supportStaffReplyText(3)).toBe('운영자 답변 3')
  })
  it('아직 답이 없으면 「답변 없음」이라 적지 않는다 — 기다리는 것이 기본 상태다', () => {
    expect(supportStaffReplyText(0)).toBeNull()
  })
  it('★서버가 이 값을 안 주면 아무 말도 하지 않는다(§178)★ 0 으로 읽으면 답이 와 있는 글을 안 왔다고 말하게 된다', () => {
    expect(supportStaffReplyText(undefined)).toBeNull()
    expect(supportStaffReplyText(null)).toBeNull()
    expect(supportStaffReplyText('1' as unknown)).toBeNull()
    expect(supportStaffReplyText(NaN)).toBeNull()
  })
  it('합계(reply_count)와 갈린다 — 내가 두 번 덧붙인 글은 답이 온 것이 아니다', () => {
    expect(supportReplyCountText(2)).toBe('답글 2')
    expect(supportStaffReplyText(0)).toBeNull()
  })
})

describe('supportAnswerBadge — 「답이 갔는가」와 「지금 누구 차례인가」를 갈라 말한다', () => {
  it('운영자 답변이 마지막이면 답이 온 글이다', () => {
    const b = supportAnswerBadge({ staffReplyCount: 1, awaitingReply: false })
    expect(b).not.toBeNull()
    expect(b!.tone).toBe('answered')
    expect(b!.text).toBe('운영자 답변 1')
  })
  it('★답을 받고 다시 물은 글은 초록이 아니다★ 답변 수만 보면 답이 온 것처럼 보이던 자리', () => {
    const b = supportAnswerBadge({ staffReplyCount: 1, awaitingReply: true })
    expect(b).not.toBeNull()
    expect(b!.tone).toBe('reasked')
    expect(b!.text).toBe('운영자 답변 1 · 답변 기다리는 중')
    expect(b!.title).toContain('아직 답이 오지 않았습니다')
  })
  it('아직 답이 한 번도 안 온 글에는 아무 배지도 달지 않는다 — 기다리는 것이 기본 상태다', () => {
    expect(supportAnswerBadge({ staffReplyCount: 0, awaitingReply: true })).toBeNull()
  })
  it('★서버가 awaiting_reply 를 안 주면 판정하지 않고 예전 그대로다(§178)★', () => {
    for (const v of [undefined, null, 'true', 1]) {
      const b = supportAnswerBadge({ staffReplyCount: 2, awaitingReply: v as unknown })
      expect(b).not.toBeNull()
      expect(b!.tone).toBe('answered')
      expect(b!.text).toBe('운영자 답변 2')
      expect(b!.title).toBe('')
    }
  })
  it('★답변 수를 안 주는 서버면 awaiting 이 무엇이든 아무 말도 하지 않는다★', () => {
    expect(supportAnswerBadge({ staffReplyCount: undefined, awaitingReply: true })).toBeNull()
    expect(supportAnswerBadge({ staffReplyCount: NaN, awaitingReply: false })).toBeNull()
  })
})

// ── 「아래에 더 있는가」 (ⓑ — PC 가 말없이 50건에서 끊던 자리) ────────────────
describe('supportMoreView', () => {
  it('★더 있으면 몇 건 중 몇 건인지 말한다★', () => {
    const v = supportMoreView({ shown: 50, total: 63, loading: false })
    expect(v.canLoadMore).toBe(true)
    expect(v.note).toBe('63건 중 50건 보는 중')
  })

  it('★다 보고 있으면 잠잠하다 — 머리글이 이미 건수를 말한다★', () => {
    expect(supportMoreView({ shown: 12, total: 12, loading: false })).toEqual({
      canLoadMore: false, note: null,
    })
  })

  it('★읽은 뒤 글이 줄어 shown 이 total 보다 커도 「더 있다」가 아니다★', () => {
    expect(supportMoreView({ shown: 50, total: 48, loading: false }).canLoadMore).toBe(false)
  })

  it('★total 을 숫자로 못 읽으면 아무 말도 하지 않는다(§178 — 옛 서버)★', () => {
    for (const total of [undefined, null, NaN, '63', {}]) {
      expect(supportMoreView({ shown: 50, total, loading: false })).toEqual({
        canLoadMore: false, note: null,
      })
    }
  })

  it('★빈 목록에는 「더 보기」를 그리지 않는다★', () => {
    expect(supportMoreView({ shown: 0, total: 0, loading: false }).note).toBeNull()
    // 목록이 비었는데 total 만 있는 흔들린 상태에서도 단추를 권하지 않는다.
    expect(supportMoreView({ shown: 0, total: 9, loading: false }).canLoadMore).toBe(false)
  })

  it('★불러오는 중에는 두 번 누를 수 없다 — 말은 그대로 남는다★', () => {
    const v = supportMoreView({ shown: 50, total: 63, loading: true })
    expect(v.canLoadMore).toBe(false)
    expect(v.note).toBe('63건 중 50건 보는 중')
  })

  it('한 장의 크기는 서버 PAGE_SIZE_MAX 와 같은 값이다', () => {
    expect(SUPPORT_PAGE_SIZE).toBe(50)
  })
})

describe('supportMergePosts', () => {
  it('★장 사이에 새 글이 끼어 같은 글이 두 번 와도 한 줄이다★', () => {
    // 최신순이라 새 글 하나가 들어오면 1장 끝의 #7 이 2장 머리에 다시 나온다.
    const merged = supportMergePosts([{ id: 9 }, { id: 8 }, { id: 7 }], [{ id: 7 }, { id: 6 }])
    expect(merged.map((p) => p.id)).toEqual([9, 8, 7, 6])
  })

  it('★먼저 읽은 쪽을 남긴다 — 보고 있던 줄이 갑자기 바뀌지 않는다★', () => {
    const merged = supportMergePosts(
      [{ id: 1, title: '먼저' }],
      [{ id: 1, title: '나중' }],
    )
    expect(merged).toEqual([{ id: 1, title: '먼저' }])
  })

  it('★id 가 숫자가 아닌 줄은 세지 않는다 — key 가 겹쳐 React 가 줄을 섞는다★', () => {
    const merged = supportMergePosts<{ id: number }>(
      [{ id: 1 }],
      [{ id: undefined as unknown as number }, null as unknown as { id: number }, { id: 2 }],
    )
    expect(merged.map((p) => p.id)).toEqual([1, 2])
  })

  it('빈 장을 이어도 읽어 둔 것이 그대로다', () => {
    expect(supportMergePosts([{ id: 3 }], [])).toEqual([{ id: 3 }])
    expect(supportMergePosts([], [{ id: 3 }])).toEqual([{ id: 3 }])
  })
})
