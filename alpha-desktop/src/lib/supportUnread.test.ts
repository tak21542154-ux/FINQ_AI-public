import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  SUPPORT_SEEN_KEY,
  supportUnreadCount,
  supportUnreadBadgeText,
  supportUnreadTitle,
  staffReplySeenValue,
  withSeen,
  pruneSeen,
  readSupportSeen,
  readSupportSeenResult,
  writeSupportSeen,
  markSupportPostSeen,
} from './supportUnread'

describe('supportUnreadCount — 내가 본 뒤에 늘어난 운영자 답변만 센다', () => {
  it('답변이 있고 한 번도 안 열어 본 글은 샌다', () => {
    expect(supportUnreadCount([{ id: 1, staff_reply_count: 1 }], {})).toBe(1)
  })

  it('본 만큼 그대로면 세지 않는다', () => {
    expect(supportUnreadCount([{ id: 1, staff_reply_count: 2 }], { '1': 2 })).toBe(0)
  })

  it('본 뒤에 하나 더 달리면 다시 센다', () => {
    expect(supportUnreadCount([{ id: 1, staff_reply_count: 3 }], { '1': 2 })).toBe(1)
  })

  it('운영자 답변이 0 이면 세지 않는다 — 답을 기다리는 것이 기본 상태다', () => {
    expect(supportUnreadCount([{ id: 1, staff_reply_count: 0 }], {})).toBe(0)
  })

  it('★§178★ 서버가 staff_reply_count 를 안 주면 그 글은 아예 세지 않는다', () => {
    expect(supportUnreadCount([{ id: 1 }], {})).toBe(0)
    expect(supportUnreadCount([{ id: 1, staff_reply_count: NaN }], {})).toBe(0)
    expect(
      supportUnreadCount([{ id: 1, staff_reply_count: '2' as unknown as number }], {}),
    ).toBe(0)
  })

  it('여러 글을 각각 판정한다', () => {
    const posts = [
      { id: 1, staff_reply_count: 1 },   // 새것
      { id: 2, staff_reply_count: 1 },   // 봤음
      { id: 3, staff_reply_count: 0 },   // 답 없음
      { id: 4 },                          // 모름
      { id: 5, staff_reply_count: 4 },   // 봤지만 늘었음
    ]
    expect(supportUnreadCount(posts, { '2': 1, '5': 2 })).toBe(2)
  })

  it('목록·지도가 없어도 던지지 않는다', () => {
    expect(supportUnreadCount(null, null)).toBe(0)
    expect(supportUnreadCount(undefined, undefined)).toBe(0)
    expect(supportUnreadCount([{ id: 1, staff_reply_count: 1 }], null)).toBe(1)
  })
})

describe('supportUnreadBadgeText — 0 을 그리지 않는다', () => {
  it('0 이나 음수는 배지를 만들지 않는다', () => {
    expect(supportUnreadBadgeText(0)).toBeNull()
    expect(supportUnreadBadgeText(-1)).toBeNull()
  })
  it('숫자가 아니면 아무것도 그리지 않는다', () => {
    expect(supportUnreadBadgeText(undefined)).toBeNull()
    expect(supportUnreadBadgeText(NaN)).toBeNull()
  })
  it('99 를 넘으면 99+', () => {
    expect(supportUnreadBadgeText(99)).toBe('99')
    expect(supportUnreadBadgeText(100)).toBe('99+')
  })
})

describe('supportUnreadTitle — 넓혀 말하지 않는다', () => {
  it('배지가 없으면 종전 문구 그대로', () => {
    expect(supportUnreadTitle(0, '오류신고·건의')).toBe('오류신고·건의')
  })
  it('있으면 답변이 새로 달렸다고만 말한다(처리됨이라 하지 않는다)', () => {
    const t = supportUnreadTitle(2, '오류신고·건의')
    expect(t).toContain('운영자 답변이 새로 달린 글 2개')
    expect(t).toContain('오류신고·건의')
    expect(t).not.toContain('처리')
    expect(t).not.toContain('완료')
  })
})

describe('staffReplySeenValue — 화면에 실제로 그려진 것만 센다', () => {
  it('답글 목록이 오면 운영자 것만 센다', () => {
    expect(
      staffReplySeenValue({ replies: [{ is_staff: true }, { is_staff: false }, { is_staff: true }] }),
    ).toBe(2)
  })
  it('빈 답글 목록은 0 이다(읽었는데 답이 없던 것도 사실이다)', () => {
    expect(staffReplySeenValue({ replies: [] })).toBe(0)
  })
  it('목록이 없으면 서버가 센 값을 쓴다', () => {
    expect(staffReplySeenValue({ staff_reply_count: 3 })).toBe(3)
  })
  it('★못 읽었으면 읽은 것으로 적지 않는다★ 둘 다 없으면 null', () => {
    expect(staffReplySeenValue({})).toBeNull()
    expect(staffReplySeenValue(null)).toBeNull()
  })
})

describe('withSeen / pruneSeen', () => {
  it('값이 null 이면 지도를 바꾸지 않는다', () => {
    expect(withSeen({ '1': 1 }, 2, null)).toEqual({ '1': 1 })
  })
  it('원본을 바꾸지 않는다', () => {
    const src = { '1': 1 }
    const out = withSeen(src, 2, 3)
    expect(src).toEqual({ '1': 1 })
    expect(out).toEqual({ '1': 1, '2': 3 })
  })
  it('목록에 없는 글은 버린다', () => {
    expect(pruneSeen({ '1': 1, '2': 2, '3': 3 }, [1, 3])).toEqual({ '1': 1, '3': 3 })
  })
  it('숫자가 아닌 값은 지도에 남기지 않는다', () => {
    expect(pruneSeen({ '1': 'x' as unknown as number }, [1])).toEqual({})
  })
})

describe('localStorage 왕복', () => {
  beforeEach(() => { localStorage.clear() })

  it('쓴 것을 그대로 읽는다', () => {
    writeSupportSeen({ '7': 2 })
    expect(readSupportSeen()).toEqual({ '7': 2 })
  })

  it('망가진 값이면 빈 지도 — 배지가 한 번 더 켜질 뿐 답을 놓치지 않는다', () => {
    localStorage.setItem(SUPPORT_SEEN_KEY, '{not json')
    expect(readSupportSeen()).toEqual({})
    localStorage.setItem(SUPPORT_SEEN_KEY, '[1,2]')
    expect(readSupportSeen()).toEqual({})
  })

  it('markSupportPostSeen 뒤에는 그 글이 안 세어진다', () => {
    const posts = [{ id: 9, staff_reply_count: 1 }]
    expect(supportUnreadCount(posts, readSupportSeen())).toBe(1)
    markSupportPostSeen(9, staffReplySeenValue({ replies: [{ is_staff: true }] }))
    expect(supportUnreadCount(posts, readSupportSeen())).toBe(0)
  })

  it('null 을 적으면 아무것도 저장하지 않는다', () => {
    markSupportPostSeen(9, null)
    expect(localStorage.getItem(SUPPORT_SEEN_KEY)).toBeNull()
  })
})

// ★못 읽은 회에 «그 위에 쓰지 않는다»★ (조각 ᵈʳᵛ-h⁴ᵏ — 폰 `supportUnread` 와 같은 가름)
//
// 저장소가 던지는 PC(사생활 모드·용량 초과·저장소 손상)에서 종전에는 읽기가 `{}` 를
// 돌려주고 **그 빈 지도가 그대로 저장돼**, 여태 읽어 둔 답변이 전부 「새로 달린 글」로
// 되살아났다. 그리는 쪽은 종전대로 빈 지도로 족하다(한 번 더 켜질 뿐) — 쓰는 쪽만 막는다.
describe('읽기가 던진 회 — 지도를 덮어쓰지 않는다', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.restoreAllMocks() })

  const throwOnRead = () => {
    vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError: access denied')
    })
  }

  it('못 읽은 것과 「담긴 것이 없다」를 가른다', () => {
    expect(readSupportSeenResult()).toEqual({ ok: true, map: {} })
    writeSupportSeen({ '7': 2 })
    expect(readSupportSeenResult()).toEqual({ ok: true, map: { '7': 2 } })
    throwOnRead()
    expect(readSupportSeenResult().ok).toBe(false)
  })

  it('깨진 값은 «읽은 것»이다 — 지킬 옛 표식이 없으므로 그대로 쓴다', () => {
    localStorage.setItem(SUPPORT_SEEN_KEY, '{not json')
    expect(readSupportSeenResult()).toEqual({ ok: true, map: {} })
    localStorage.setItem(SUPPORT_SEEN_KEY, '[1,2]')
    expect(readSupportSeenResult()).toEqual({ ok: true, map: {} })
  })

  it('그리는 쪽은 종전 그대로 — 못 읽으면 빈 지도다(배지가 한 번 더 켜진다)', () => {
    throwOnRead()
    expect(readSupportSeen()).toEqual({})
  })

  it('★markSupportPostSeen 은 못 읽은 회에 저장소를 갈아치우지 않는다★', () => {
    writeSupportSeen({ '1': 3, '2': 1 })
    const before = localStorage.getItem(SUPPORT_SEEN_KEY)
    throwOnRead()
    markSupportPostSeen(9, 1)
    vi.restoreAllMocks()
    // 여태 쌓은 읽음 표시가 그대로 남아 있다(방금 연 글 하나만 못 적었다).
    expect(localStorage.getItem(SUPPORT_SEEN_KEY)).toBe(before)
    expect(readSupportSeen()).toEqual({ '1': 3, '2': 1 })
  })

  it('읽기가 멀쩡하면 종전대로 적는다', () => {
    writeSupportSeen({ '1': 3 })
    markSupportPostSeen(9, 1)
    expect(readSupportSeen()).toEqual({ '1': 3, '9': 1 })
  })
})
