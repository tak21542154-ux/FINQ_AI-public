import { describe, it, expect } from 'vitest'
import {
  filterNotifications,
  notificationBadge,
  notificationKind,
  notificationCountScope,
  notificationKindCounts,
  notificationListView,
  notificationPartialNote,
  notificationQueryKey,
  notificationStaleDecision,
  notificationStaleNote,
  notificationTime,
  NOTIFICATION_STALE_TAIL,
  notificationTruncatedNote,
  nextNotificationLimit,
  type NotificationItem,
} from './notificationsView'

function item(over: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: 'msg_1',
    type: 'system',
    title: '장전 브리핑',
    message: '오늘 시장 요약',
    timestamp: '2026-09-06T00:00:00+00:00',
    ...over,
  }
}

describe('notificationKind', () => {
  it('서버가 주는 5가지를 그대로 받는다', () => {
    expect(notificationKind('execution')).toBe('execution')
    expect(notificationKind('target')).toBe('target')
    expect(notificationKind('stop_loss')).toBe('stop_loss')
    expect(notificationKind('system')).toBe('system')
    expect(notificationKind('signal')).toBe('signal')
  })

  it('모르는 타입·빈 값은 지어내지 않고 system 으로 받는다', () => {
    expect(notificationKind('BRIEFING')).toBe('system')
    expect(notificationKind('')).toBe('system')
    expect(notificationKind(undefined)).toBe('system')
    expect(notificationKind(null)).toBe('system')
  })

  it('모르는 타입이 와도 아이콘 칸이 비지 않는다', () => {
    const b = notificationBadge('무슨타입')
    expect(b.icon).not.toBe('')
    expect(b.label).not.toBe('')
  })
})

describe('notificationTime', () => {
  const now = Date.parse('2026-09-06T12:00:00+00:00')

  it('구간별로 상대시간을 적는다', () => {
    expect(notificationTime('2026-09-06T11:59:30+00:00', now)).toBe('방금 전')
    expect(notificationTime('2026-09-06T11:30:00+00:00', now)).toBe('30분 전')
    expect(notificationTime('2026-09-06T09:00:00+00:00', now)).toBe('3시간 전')
    expect(notificationTime('2026-09-04T12:00:00+00:00', now)).toBe('2일 전')
  })

  it('30일보다 오래되면 날짜로 적는다', () => {
    expect(notificationTime('2026-06-01T12:00:00+00:00', now)).toBe('2026-06-01')
  })

  it('시각을 못 읽으면 꾸며내지 않고 빈 문자열이다', () => {
    expect(notificationTime(null, now)).toBe('')
    expect(notificationTime('', now)).toBe('')
    expect(notificationTime('언젠가', now)).toBe('')
  })

  it('서버 시각이 미래여도 "-n분 전" 이라 적지 않는다', () => {
    expect(notificationTime('2026-09-07T12:00:00+00:00', now)).toBe('2026-09-07')
  })
})

describe('notificationPartialNote', () => {
  it('서버가 준 사유를 그대로 쓴다', () => {
    const note = notificationPartialNote({
      count: 1, days: 30, items: [item()],
      partial: true, missing: '저장된 알림을 불러오지 못했습니다.',
    })
    expect(note).toBe('저장된 알림을 불러오지 못했습니다.')
  })

  it('partial 이 아니면 아무 말도 하지 않는다', () => {
    expect(notificationPartialNote({ count: 0, days: 30, items: [] })).toBeNull()
    expect(notificationPartialNote(null)).toBeNull()
  })

  it('partial 인데 사유가 없어도 빠졌다는 사실은 감추지 않는다', () => {
    const note = notificationPartialNote({ count: 0, days: 30, items: [], partial: true })
    expect(note).toContain('빠져')
  })
})

describe('notificationListView', () => {
  const base = { loggedIn: true, loadedOnce: false, loading: false, error: null, count: 0, days: 30 }

  it('로그인 전에는 무엇을 볼 수 있는지 알려 준다', () => {
    const v = notificationListView({ ...base, loggedIn: false })
    expect(v.kind).toBe('need-login')
  })

  it('첫 조회 실패는 사유를 그대로 낸다', () => {
    const v = notificationListView({ ...base, error: '인증이 만료되었습니다' })
    expect(v.kind).toBe('error')
    expect(v.note).toBe('인증이 만료되었습니다')
  })

  it('한 번 읽은 뒤의 실패는 목록을 지우지 않는다', () => {
    const v = notificationListView({ ...base, loadedOnce: true, error: '서버 오류', count: 3 })
    expect(v.kind).toBe('list')
  })

  it('알림이 없으면 기간을 적어 없다고 말한다(신호를 만들지 않는다)', () => {
    const v = notificationListView({ ...base, loadedOnce: true, days: 7 })
    expect(v.kind).toBe('empty')
    expect(v.note).toContain('7일')
  })
})

describe('notificationStaleNote', () => {
  it('읽어 둔 목록 위의 실패만 표시한다', () => {
    expect(notificationStaleNote({ loadedOnce: true, error: '서버 오류' })).toContain('서버 오류')
    expect(notificationStaleNote({ loadedOnce: false, error: '서버 오류' })).toBeNull()
    expect(notificationStaleNote({ loadedOnce: true, error: null })).toBeNull()
  })
})

describe('종류별 세기·거르기', () => {
  const items = [
    item({ id: 'a', type: 'system' }),
    item({ id: 'b', type: 'signal' }),
    item({ id: 'c', type: 'execution' }),
    item({ id: 'd', type: '무슨타입' }),
  ]

  it('모르는 타입은 system 으로 세어 목록에서 사라지지 않는다', () => {
    const counts = notificationKindCounts(items)
    expect(counts.system).toBe(2)
    expect(counts.signal).toBe(1)
    expect(counts.execution).toBe(1)
    expect(counts.target).toBe(0)
    expect(counts.stop_loss).toBe(0)
  })

  it('세어 둔 합이 전체와 어긋나지 않는다', () => {
    const counts = notificationKindCounts(items)
    const sum = Object.values(counts).reduce((a, b) => a + b, 0)
    expect(sum).toBe(items.length)
  })

  it('종류를 고르면 그 종류만, 안 고르면 전부', () => {
    expect(filterNotifications(items, 'signal').map((i) => i.id)).toEqual(['b'])
    expect(filterNotifications(items, 'system').map((i) => i.id)).toEqual(['a', 'd'])
    expect(filterNotifications(items, null)).toHaveLength(4)
  })
})

/* ── 받은 건수가 «전부» 인가 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁵⁾) ─────────────────────────── */
describe('notificationCountScope', () => {
  const base = { loadedOnce: true, partial: false }

  it('상한에 못 닿았으면 아무 말도 안 하고 표식도 없다', () => {
    const s = notificationCountScope({ ...base, received: 42, limit: 100 })
    expect(s).toEqual({ truncated: false, nextLimit: null, suffix: '', note: null })
  })

  it('상한과 같으면 «잘렸을 수 있다» 를 적고 숫자에 + 를 붙인다', () => {
    const s = notificationCountScope({ ...base, received: 100, limit: 100 })
    expect(s.truncated).toBe(true)
    expect(s.suffix).toBe('+')
    expect(s.nextLimit).toBe(300)
    expect(s.note).toBe(
      '최근 100건까지만 받았습니다 — 그보다 더 있을 수 있어 숫자에 +를 붙였습니다.',
    )
  })

  it('이미 최대(500)면 [더 보기] 대신 기간을 좁히라고 한다', () => {
    const s = notificationCountScope({ ...base, received: 500, limit: 500 })
    expect(s.nextLimit).toBeNull()
    expect(s.note).toBe(
      '상한인 500건까지 받았습니다 — 그보다 더 있을 수 있으니 기간을 좁혀 보세요.',
    )
  })

  it('300 다음은 500, 500 다음은 없다', () => {
    expect(nextNotificationLimit(100)).toBe(300)
    expect(nextNotificationLimit(300)).toBe(500)
    expect(nextNotificationLimit(500)).toBeNull()
    expect(nextNotificationLimit(1000)).toBeNull()
  })

  it('서버가 「일부가 빠졌다」고 하면 상한에 안 걸려도 + 를 붙인다 — 다만 [더 보기]는 없다', () => {
    const s = notificationCountScope({ loadedOnce: true, received: 12, limit: 100, partial: true })
    expect(s.suffix).toBe('+')
    expect(s.truncated).toBe(false)
    expect(s.nextLimit).toBeNull()
    // 상한 고지는 상한 갈래의 말이다 — 여기서 내면 「상한을 올리면 채워진다」로 읽힌다.
    expect(s.note).toBeNull()
  })

  it('★모르면 단정하지 않는다★ 못 읽은 화면·건수 없음에는 한 글자도 안 붙인다', () => {
    expect(notificationCountScope({ ...base, loadedOnce: false, received: 100, limit: 100 }))
      .toEqual({ truncated: false, nextLimit: null, suffix: '', note: null })
    expect(notificationCountScope({ ...base, received: null, limit: 100 }).note).toBeNull()
    expect(notificationCountScope({ ...base, received: 100, limit: 0 }).suffix).toBe('')
    expect(notificationCountScope({ ...base, received: NaN, limit: 100 }).truncated).toBe(false)
  })

  it('폰 문구와 한 글자도 다르지 않다(check_qty_text_parity 가 묶는 짝)', () => {
    expect(notificationTruncatedNote(300, 500)).toBe(
      '최근 300건까지만 받았습니다 — 그보다 더 있을 수 있어 숫자에 +를 붙였습니다.',
    )
    expect(notificationTruncatedNote(500, null)).toBe(
      '상한인 500건까지 받았습니다 — 그보다 더 있을 수 있으니 기간을 좁혀 보세요.',
    )
  })
})

/* ── 「앞 목록이 지금 물은 질문의 답인가」 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ⁿᵛ²⁾) ────────────── */
describe('notificationStaleDecision — 기간을 바꾼 회의 실패는 앞 목록을 버린다', () => {
  const base = {
    loadedOnce: true,
    error: '인증이 만료되었습니다. 다시 로그인해 주세요.',
    loadedQuery: notificationQueryKey({ days: 30 }),
    currentQuery: notificationQueryKey({ days: 30 }),
    loadedCount: 120,
  }

  it('같은 기간을 다시 물었다가 실패하면 남기고 꼬리를 붙인다(새로고침)', () => {
    const d = notificationStaleDecision(base)
    expect(d.keep).toBe(true)
    expect(d.note).toBe(
      '인증이 만료되었습니다. 다시 로그인해 주세요. · 아래는 마지막으로 불러온 목록입니다.',
    )
  })

  it('★기간을 바꾼 회의 실패는 버린다★ 「최근 1일」 아래에 30일치를 세우지 않는다', () => {
    const d = notificationStaleDecision({ ...base, currentQuery: notificationQueryKey({ days: 1 }) })
    expect(d.keep).toBe(false)
    expect(d.note).toBeNull()
  })

  it('상한만 올라간 회(더 보기)는 같은 질문이라 남긴다 — 질문 열쇠에 limit 이 없다', () => {
    expect(notificationQueryKey({ days: 30 })).toBe(notificationQueryKey({ days: 30 }))
    expect(notificationStaleDecision(base).keep).toBe(true)
  })

  it('실패하지 않은 회는 판정할 것이 없다 — 손에 든 것이 곧 지금 값이다', () => {
    const d = notificationStaleDecision({ ...base, error: null })
    expect(d).toEqual({ keep: true, note: null })
  })

  it('한 번도 성공한 적 없거나 손에 든 것이 0건이면 남길 것이 없다', () => {
    expect(notificationStaleDecision({ ...base, loadedOnce: false, loadedQuery: null }).keep).toBe(false)
    expect(notificationStaleDecision({ ...base, loadedCount: 0 }).keep).toBe(false)
    expect(notificationStaleDecision({ ...base, loadedQuery: null }).keep).toBe(false)
  })

  it('폰 `AUDIT_STALE_TAIL` 과 한 글자도 같다 — 같은 사고를 다르게 설명하지 않는다', () => {
    expect(NOTIFICATION_STALE_TAIL).toBe('아래는 마지막으로 불러온 목록입니다.')
  })
})

describe('notificationListView — 버린 회에는 «없다» 가 아니라 사유를 낸다', () => {
  const base = {
    loggedIn: true,
    loadedOnce: true,
    loading: false,
    error: null as string | null,
    count: 0,
    days: 1,
  }

  it('★§178★ 기간을 바꿨다가 실패한 회에 「알림이 없습니다」라고 하지 않는다', () => {
    const v = notificationListView({
      ...base,
      error: '알림을 불러오지 못했습니다 (500)',
      keepPrevious: false,
    })
    expect(v.kind).toBe('error')
    expect(v.note).toBe('알림을 불러오지 못했습니다 (500)')
  })

  it('버린 회에 다시 불러오는 중이면 로딩이다(빈 상태를 스치지 않는다)', () => {
    const v = notificationListView({
      ...base,
      loading: true,
      error: '알림을 불러오지 못했습니다 (500)',
      keepPrevious: false,
    })
    expect(v.kind).toBe('loading')
  })

  it('종전 동작은 그대로다 — keepPrevious 를 안 주면 읽어 둔 목록을 오류로 덮지 않는다', () => {
    const v = notificationListView({ ...base, count: 120, error: '망이 끊겼습니다' })
    expect(v.kind).toBe('list')
    const kept = notificationListView({ ...base, count: 120, error: '망이 끊겼습니다', keepPrevious: true })
    expect(kept.kind).toBe('list')
  })

  it('정말로 0건인 회는 여전히 「없습니다」다 — 없는 것도 사실이다', () => {
    expect(notificationListView({ ...base, days: 30 })).toEqual({
      kind: 'empty',
      note: '최근 30일 동안 온 알림이 없습니다.',
    })
  })
})
