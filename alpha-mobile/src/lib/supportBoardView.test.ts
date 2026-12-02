import { describe, it, expect } from 'vitest'
import { loginReturnTarget, loginReturnHref } from './loginRedirect'
import { supportOpensWrite } from './supportOpenRequest'
import { supportDeepLinkPostId } from './supportDeepLink'
import {
  supportLabel,
  supportComposeCheck,
  supportReplyCheck,
  supportReplyCountText,
  supportStaffReplyText,
  supportAnswerBadge,
  supportListView,
  supportStaleNote,
  supportVersionNote,
  supportMoreView,
  supportMergePosts,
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

  // ★말만 하고 손잡이를 안 주지 않는다★ 비로그인 자리는 「로그인하면 …」 한 문장뿐이었고
  //   화면 안에 로그인으로 가는 길이 0개였다 — 크래시 화면에서 막 들어온 고객에게는
  //   막다른 길이다. 그 손잡이가 사라지면 여기서 깨진다.
  it('★비로그인 자리는 로그인으로 «가는» 손잡이를 함께 낸다★', () => {
    const v = supportListView({ ...base, loggedIn: false })
    expect(v.action).not.toBeNull()
    expect(v.action?.route).toBe('/login')
    expect(v.action?.label).toContain('로그인')
  })

  // ★§178 — 「돌아온다」고 적으려면 «정말로 돌아와야» 한다★ 앞 회차는 로그인 화면이
  //   무조건 첫 화면으로 갔기 때문에 「가기」까지만 적었다. 지금은 돌아올 곳을 실어
  //   보내고 로그인 화면이 그 길로 돌려보낸다(`lib/loginRedirect`). 그 둘은 **함께**
  //   움직여야 한다 — 문구만 「돌아오기」로 두고 `params` 를 빼면 여기서 깨진다.
  it('★«돌아온다»고 적었으면 돌아올 곳을 실어 보낸다★', () => {
    const v = supportListView({ ...base, loggedIn: false })
    expect(v.action?.label).toContain('돌아')
    expect(v.action?.params).toEqual({ next: '/support' })
    // 실어 보내는 값은 로그인 화면이 실제로 따라가는 길이어야 한다.
    expect(loginReturnTarget(v.action?.params?.next)).toBe('/support')
  })

  // ★크래시에서 온 길은 로그인 여부로 갈리지 않는다★ (2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ)
  //   앞 회차는 **이미 로그인한** 고객에게만 글쓰기를 열어 줬다. 로그아웃 상태로 같은
  //   버튼을 누른 고객은 로그인을 마치고 «목록»에 떨어져 한 번 더 눌러야 했다.
  it('★크래시에서 왔으면 «글쓰기를 열어 달라»를 함께 실어 보낸다★', () => {
    const v = supportListView({ ...base, loggedIn: false, wantsWrite: true })
    expect(v.action?.params).toEqual({ next: '/support', write: '1' })
    // 실어 보낸 값은 로그인 화면이 실제로 넘겨주는 것이어야 한다.
    expect(loginReturnHref(v.action?.params)).toEqual({
      pathname: '/support',
      params: { write: '1' },
    })
    // 그리고 돌아온 게시판이 그것을 「글쓰기」로 읽어야 한다.
    expect(supportOpensWrite(v.action?.params?.write)).toBe(true)
  })

  // ★답변 알림에서 온 길도 로그인 여부로 갈리지 않는다★ (2026-09-24, 조각 ⓐ-3⁴ᵇ)
  //   운영자 답변 푸시는 글 번호를 싣는데, 로그인 유지 기간이 끝난 뒤 그 알림을 누르면
  //   이 손잡이가 `next` 만 실어 로그인을 마친 자리가 «목록»이었다.
  it('★답변 알림에서 왔으면 그 글 번호를 함께 실어 보낸다★', () => {
    const v = supportListView({ ...base, loggedIn: false, postId: 12 })
    expect(v.action?.params).toEqual({ next: '/support', postId: '12' })
    // 실어 보낸 값은 로그인 화면이 실제로 넘겨주는 것이어야 한다.
    expect(loginReturnHref(v.action?.params)).toEqual({
      pathname: '/support',
      params: { postId: '12' },
    })
    // 그리고 돌아온 게시판이 그것을 «그 글» 로 읽어야 한다.
    expect(supportDeepLinkPostId(v.action?.params?.postId)).toBe(12)
  })

  // 답변을 읽으러 온 고객을 빈 글쓰기 칸에 떨어뜨리지 않는다 — 번호가 먼저다.
  it('번호와 글쓰기가 같이 오면 번호만 싣는다', () => {
    const v = supportListView({ ...base, loggedIn: false, wantsWrite: true, postId: 12 })
    expect(v.action?.params).toEqual({ next: '/support', postId: '12' })
  })

  // 못 알아보는 번호로 엉뚱한 글을 열지 않는다 — 종전 그대로다.
  it('번호가 없거나 말이 안 되면 그 칸을 안 싣는다', () => {
    expect(supportListView({ ...base, loggedIn: false, postId: null }).action?.params).toEqual({
      next: '/support',
    })
    expect(supportListView({ ...base, loggedIn: false, postId: 0 }).action?.params).toEqual({
      next: '/support',
    })
    expect(supportListView({ ...base, loggedIn: false, postId: -3 }).action?.params).toEqual({
      next: '/support',
    })
  })

  // 그냥 들어온 고객에게 빈 글쓰기 칸을 열어 주지 않는다 — 종전 그대로 목록이다.
  it('크래시에서 온 것이 아니면 그 칸을 안 싣는다(종전 동작)', () => {
    expect(supportListView({ ...base, loggedIn: false }).action?.params).toEqual({
      next: '/support',
    })
    expect(
      supportListView({ ...base, loggedIn: false, wantsWrite: false }).action?.params,
    ).toEqual({ next: '/support' })
  })

  // 로그인한 뒤의 어떤 자리도 손잡이를 내밀지 않는다 — 로그인은 이미 돼 있다.
  it('로그인한 자리에는 손잡이가 붙지 않는다', () => {
    expect(supportListView({ ...base, loading: true }).action).toBeNull()
    expect(supportListView({ ...base, error: '서버에 연결하지 못했습니다' }).action).toBeNull()
    expect(supportListView({ ...base, loadedOnce: true }).action).toBeNull()
    expect(supportListView({ ...base, loadedOnce: true, count: 3 }).action).toBeNull()
    expect(supportListView({ ...base, loadedOnce: true, error: '타임아웃', count: 3 }).action).toBeNull()
    expect(supportListView({ ...base, loadedOnce: true, error: '타임아웃', count: 0 }).action).toBeNull()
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

describe('supportVersionNote — 폰만 있는 자리', () => {
  it('버전을 읽었으면 그대로 적는다', () => {
    expect(supportVersionNote('1.2.0', '안드로이드')).toContain('v1.2.0')
    expect(supportVersionNote('1.2.0', '안드로이드')).toContain('안드로이드')
  })
  it('★버전을 못 읽으면 지어내지 않고 그 사실을 적는다(§178)★', () => {
    const t = supportVersionNote(undefined, '안드로이드')
    expect(t).toContain('버전 없이 접수')
    expect(t).not.toContain('v')
  })
  it('공백만 온 버전은 읽은 것이 아니다', () => {
    expect(supportVersionNote('   ', 'iOS')).toContain('버전 없이 접수')
  })
  it('플랫폼을 모르면 괄호를 지어내지 않는다', () => {
    expect(supportVersionNote('1.2.0', '')).toContain('폰 앱 정보가')
  })
})

describe('supportMoreView — 「아래에 더 있는가」 (PC 와 같은 한 벌)', () => {
  it('다 보여 주고 있으면 아무 말도 안 하고 단추도 없다', () => {
    expect(supportMoreView({ shown: 3, total: 3, loading: false })).toEqual({ canLoadMore: false, note: null })
    expect(supportMoreView({ shown: 0, total: 0, loading: false })).toEqual({ canLoadMore: false, note: null })
  })
  it('남은 글이 있으면 몇 건 중 몇 건인지 밝히고 단추를 연다', () => {
    const v = supportMoreView({ shown: 50, total: 62, loading: false })
    expect(v.canLoadMore).toBe(true)
    expect(v.note).toBe('62건 중 50건 보는 중')
  })
  it('읽는 중에는 또 누르게 두지 않는다 — 말은 그대로 한다', () => {
    const v = supportMoreView({ shown: 50, total: 62, loading: true })
    expect(v.canLoadMore).toBe(false)
    expect(v.note).toBe('62건 중 50건 보는 중')
  })
  it('서버가 total 을 안 주면 없는 다음 장을 권하지 않는다(§178)', () => {
    expect(supportMoreView({ shown: 50, total: undefined, loading: false })).toEqual({ canLoadMore: false, note: null })
    expect(supportMoreView({ shown: 50, total: '62' as unknown, loading: false })).toEqual({ canLoadMore: false, note: null })
  })
  it('읽은 뒤 운영자가 글을 지워 total 이 줄어도 「더 있다」가 아니다', () => {
    expect(supportMoreView({ shown: 50, total: 40, loading: false })).toEqual({ canLoadMore: false, note: null })
  })
  it('PC 와 같은 말을 쓴다 — 두 앱이 같은 자리를 다르게 부르지 않는다', () => {
    expect(supportMoreView({ shown: 50, total: 62, loading: false }).note).toBe('62건 중 50건 보는 중')
  })
})

describe('supportMergePosts — 장 사이에 새 글이 끼어도 같은 글이 두 줄이 되지 않는다', () => {
  it('겹친 글은 먼저 읽은 쪽을 남긴다', () => {
    const prev = [{ id: 3, t: 'a' }, { id: 2, t: 'a' }]
    const next = [{ id: 2, t: 'b' }, { id: 1, t: 'b' }]
    expect(supportMergePosts(prev, next)).toEqual([{ id: 3, t: 'a' }, { id: 2, t: 'a' }, { id: 1, t: 'b' }])
  })
  it('id 가 숫자가 아닌 줄은 버린다 — React key 가 겹친다', () => {
    const next = [{ id: 1 }, { id: undefined as unknown as number }, null as unknown as { id: number }]
    expect(supportMergePosts([], next)).toEqual([{ id: 1 }])
  })
  it('빈 장을 이어도 읽어 둔 것이 사라지지 않는다', () => {
    expect(supportMergePosts([{ id: 9 }], [])).toEqual([{ id: 9 }])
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
  it('★PC 와 같은 말을 쓴다★ 두 앱이 같은 글을 다르게 부르면 고객이 헷갈린다', () => {
    expect(supportAnswerBadge({ staffReplyCount: 3, awaitingReply: true })!.text)
      .toBe('운영자 답변 3 · 답변 기다리는 중')
  })
})
