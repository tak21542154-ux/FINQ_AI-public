/**
 * notificationsRead — PC 알림함 「안 읽음」 규칙 (조각 ⓜ-1ᵇ + ⓜ-2ᵃ)
 *
 * 여기서 못박는 것은 하나다 — ★모르는 것을 세지 않는다★.
 * 읽음을 모르는 서버에 붙었을 때 「안 읽음 100」을 띄우면, 그것은 잰 값이 아니라
 * 모른다는 뜻인데 고객에게는 새 알림 100건으로 보인다(§178).
 */
import { describe, it, expect, vi } from 'vitest'
import {
  serverKnowsRead,
  notificationUnreadCount,
  isNotificationRead,
  notificationBadgeText,
  notificationUnreadTitle,
  newestNotificationTimestamp,
  isReadSyncOk,
  readSyncFailNote,
  announceNotificationReadChanged,
  NOTIFICATION_READ_CHANGED_EVENT,
  NOTIFICATION_BADGE_MAX,
} from './notificationsRead'
import type { NotificationsResp } from './notificationsView'

const resp = (over: Partial<NotificationsResp>): NotificationsResp =>
  ({ count: 0, days: 30, items: [], ...over }) as NotificationsResp

describe('serverKnowsRead — read_at 이 null 인 것과 키가 없는 것은 다르다', () => {
  it('read_at: null 은 「아직 아무것도 안 읽었다」 — 서버는 읽음을 안다', () => {
    expect(serverKnowsRead(resp({ read_at: null }))).toBe(true)
  })
  it('read_at 키가 아예 없으면 구버전 서버 — 모른다', () => {
    expect(serverKnowsRead(resp({}))).toBe(false)
  })
  it('응답 자체가 없으면 모른다', () => {
    expect(serverKnowsRead(null)).toBe(false)
    expect(serverKnowsRead(undefined)).toBe(false)
  })
})

describe('notificationUnreadCount — 모르면 0 이 아니라 null', () => {
  it('구버전 서버(read_at 없음)에서는 항목이 있어도 세지 않는다', () => {
    const r = resp({ items: [{ id: '1', timestamp: '2026-09-06T00:00:00Z' } as never] })
    expect(notificationUnreadCount(r)).toBeNull()
  })
  it('read=false 인 것만 센다', () => {
    const r = resp({
      read_at: '2026-09-05T00:00:00Z',
      items: [
        { id: '1', read: true },
        { id: '2', read: false },
        { id: '3', read: false },
      ] as never,
    })
    expect(notificationUnreadCount(r)).toBe(2)
  })
  it('read 를 안 준 항목은 읽음이라 하지 않는다(안 읽음으로 센다)', () => {
    const r = resp({ read_at: null, items: [{ id: '1' }] as never })
    expect(notificationUnreadCount(r)).toBe(1)
  })
  it('다 읽었으면 0 — null 과 다르다', () => {
    const r = resp({ read_at: '2026-09-06T00:00:00Z', items: [{ id: '1', read: true }] as never })
    expect(notificationUnreadCount(r)).toBe(0)
  })
})

describe('isNotificationRead', () => {
  it('read === true 일 때만 읽음이다', () => {
    expect(isNotificationRead({ id: '1', read: true } as never)).toBe(true)
    expect(isNotificationRead({ id: '1', read: false } as never)).toBe(false)
    expect(isNotificationRead({ id: '1' } as never)).toBe(false)
    expect(isNotificationRead(null)).toBe(false)
  })
})

describe('notificationBadgeText — 빈 배지는 뜻이 없다', () => {
  it('0·음수·모름은 그리지 않는다', () => {
    expect(notificationBadgeText(0)).toBeNull()
    expect(notificationBadgeText(-1)).toBeNull()
    expect(notificationBadgeText(null)).toBeNull()
    expect(notificationBadgeText(undefined)).toBeNull()
    expect(notificationBadgeText(Number.NaN)).toBeNull()
  })
  it('상한을 넘으면 99+', () => {
    expect(notificationBadgeText(3)).toBe('3')
    expect(notificationBadgeText(NOTIFICATION_BADGE_MAX)).toBe('99')
    expect(notificationBadgeText(NOTIFICATION_BADGE_MAX + 1)).toBe('99+')
  })
})

describe('notificationUnreadTitle', () => {
  it('배지가 없으면 종전 문구 그대로다', () => {
    expect(notificationUnreadTitle(null, '알림함')).toBe('알림함')
    expect(notificationUnreadTitle(0, '알림함')).toBe('알림함')
  })
  it('있으면 개수만 말한다 — 무엇이 왔는지는 지어내지 않는다', () => {
    expect(notificationUnreadTitle(2, '알림함')).toBe('안 읽은 알림 2개 — 알림함')
  })
})

describe('newestNotificationTimestamp — 화면에 없는 알림까지 미리 읽음으로 만들지 않는다', () => {
  it('가장 새로운 시각을 원문 그대로 돌려준다', () => {
    const items = [
      { id: '1', timestamp: '2026-09-04T10:00:00Z' },
      { id: '2', timestamp: '2026-09-06T09:00:00Z' },
      { id: '3', timestamp: '2026-09-05T23:00:00Z' },
    ] as never
    expect(newestNotificationTimestamp(items)).toBe('2026-09-06T09:00:00Z')
  })
  it('시각을 못 읽는 항목은 건너뛴다', () => {
    const items = [{ id: '1', timestamp: '없음' }, { id: '2', timestamp: '2026-09-01T00:00:00Z' }] as never
    expect(newestNotificationTimestamp(items)).toBe('2026-09-01T00:00:00Z')
  })
  it('하나도 못 읽으면 null — 그때는 서버가 「지금」을 잡는다', () => {
    expect(newestNotificationTimestamp([])).toBeNull()
    expect(newestNotificationTimestamp([{ id: '1' }] as never)).toBeNull()
  })
})

describe('isReadSyncOk — 실패도 HTTP 200 이라 본문을 본다', () => {
  it('ok:true 일 때만 성공이다', () => {
    expect(isReadSyncOk({ ok: true })).toBe(true)
    expect(isReadSyncOk({ ok: false, reason: 'save_failed' })).toBe(false)
    expect(isReadSyncOk({})).toBe(false)
    expect(isReadSyncOk(null)).toBe(false)
  })
})

describe('readSyncFailNote — 사유를 모르면 지어내지 않는다', () => {
  it('아는 사유는 우리말로 적는다', () => {
    const t = readSyncFailNote({ ok: false, reason: 'save_failed' })
    expect(t).toContain('서버가 읽음 기준을 저장하지 못했습니다')
    expect(t).toContain('다른 기기에서도 그대로 안 읽음으로 보입니다')
  })
  it('모르는 사유는 서버가 준 값을 그대로 남긴다', () => {
    expect(readSyncFailNote({ ok: false, reason: 'weird' })).toContain('사유: weird')
  })
  it('사유가 없으면 모른다고 적는다', () => {
    expect(readSyncFailNote({ ok: false })).toContain('사유를 알 수 없습니다')
  })
  it('예외가 나면 그 메시지를 살린다', () => {
    expect(readSyncFailNote(null, new Error('네트워크 끊김'))).toContain('네트워크 끊김')
  })

  // ★고객이 읽을 말로 바꾼다★ 이 두 요청은 `apiFetch` 를 지나므로 실패가
  // `` `${path} → ${status}: ${본문}` `` 으로 온다. 그 문자열을 그대로 실으면
  // 고객이 내부 API 경로와 JSON 을 읽는다.
  it('서버가 준 사유만 남기고 경로·상태코드·JSON 껍데기는 버린다', () => {
    const t = readSyncFailNote(
      null,
      new Error('/api/notifications/read-all → 500: {"detail":"읽음 기준을 저장하지 못했습니다"}'),
    )
    expect(t).toContain('읽음 기준을 저장하지 못했습니다')
    expect(t).not.toContain('/api/notifications')
    expect(t).not.toContain('detail')
    expect(t).toContain('다른 기기에서도 그대로 안 읽음으로 보입니다')
  })

  it('사유 없이 코드만 온 실패는 코드를 살려 둔다 — 문의할 때 유일한 단서다', () => {
    const t = readSyncFailNote(null, new Error('/api/notifications/read-reset → 502: '))
    expect(t).toContain('사유를 알 수 없습니다')
    expect(t).toContain('(502)')
  })

  it('서버에 닿지도 못한 갈래는 영어 대신 우리말로 적는다', () => {
    const t = readSyncFailNote(null, new Error('Failed to fetch'))
    expect(t).not.toContain('Failed to fetch')
    expect(t).toContain('서버에 연결하지 못했습니다')
  })

  // ★부분 일치로 잡지 않는다★ 서버가 준 사유 «안에» 그 영어가 있으면 그건 서버에
  // 닿은 것이라 「연결하지 못했습니다」가 거짓이 된다.
  it('서버가 준 사유 안에 그 영어가 들어 있으면 사유를 그대로 전한다', () => {
    const t = readSyncFailNote(
      null,
      new Error('/api/notifications/read-all → 502: {"detail":"upstream Failed to fetch"}'),
    )
    expect(t).toContain('upstream Failed to fetch')
    expect(t).not.toContain('서버에 연결하지 못했습니다')
  })
})

describe('announceNotificationReadChanged — 패널에서 읽으면 툴바 배지가 따라 내려간다', () => {
  it('이벤트를 쏜다', () => {
    const spy = vi.fn()
    window.addEventListener(NOTIFICATION_READ_CHANGED_EVENT, spy)
    announceNotificationReadChanged()
    window.removeEventListener(NOTIFICATION_READ_CHANGED_EVENT, spy)
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

/*
 * ★「모두 읽음」과 「읽음 초기화」는 실패했을 때 남는 것이 서로 반대다★
 * 백엔드(`app/api/routes/notifications.py`) 기준 ::
 *   · `/read-all` 실패  → 워토마크가 안 올라가 모든 기기에서 계속 **안 읽음**.
 *   · `/read-reset` 실패 → 워토마크가 그대로 남아 모든 기기에서 계속 **읽음**.
 * 종전에는 문장이 한 벌이라 뒤짝 자리에도 「안 읽음」이라 적어 사심과 반대인
 * 말을 했다(§178).
 */
describe('readSyncFailNote — 「읽음 초기화」가 실패한 회는 계속 「읽음」이다', () => {
  it('reset 은 「지워지지 않았다 · 그대로 읽음」이라 말한다', () => {
    const t = readSyncFailNote({ ok: false, reason: 'save_failed' }, undefined, 'reset')
    expect(t).toContain('읽음 기준이 지워지지 않았습니다')
    expect(t).toContain('다른 기기에서도 그대로 읽음으로 보입니다')
    // ★사심과 반대인 말이 한 조각도 섞여 있지 않다★
    expect(t).not.toContain('안 읽음으로 보입니다')
    expect(t).not.toContain('저장되지 않았습니다')
  })
  it('reset 도 사유는 같은 한 벌로 적는다 — 개발자용 문자열을 싣지 않는다', () => {
    const t = readSyncFailNote(null, new Error('Failed to fetch'), 'reset')
    expect(t).not.toContain('Failed to fetch')
    expect(t).toContain('서버에 연결하지 못했습니다')
    expect(t).toContain('그대로 읽음으로 보입니다')
  })
  it('기부값은 「모두 읽음」 — 종전 부르는 자리는 한 글자도 안 바뀐다', () => {
    expect(readSyncFailNote({ ok: false, reason: 'save_failed' }))
      .toBe(readSyncFailNote({ ok: false, reason: 'save_failed' }, undefined, 'all'))
    expect(readSyncFailNote({ ok: false, reason: 'save_failed' }))
      .toContain('다른 기기에서도 그대로 안 읽음으로 보입니다')
  })
})
