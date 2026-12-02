// @vitest-environment node
// ↑ 순수함수와 소스 글자만 센다 — DOM 이 0곳이다.
/**
 * PC 알림함 — ★걸러서 0건인 회에 「알림이 없습니다」라고 말하지 않는다★
 * (BACKLOG 조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³² — 2026-09-30)
 *
 * ★고친 결함★ 종류 칩(`FILTERS` 여섯)을 켜 두면 목록은 그 종류만 남는데
 * (`filterNotifications`), 그 결과가 0건인 회에 빈 자리는 언제나
 * 「최근 30일 동안 온 알림이 없습니다.」 한 문장이었다 — 실제로는 200건이 와 있어도
 * 그렇게 적혔다. 칩을 켜 둔 것을 잊은 고객은 그 줄을 「알림이 안 온다」로 읽는다.
 * 폰은 `notificationKindEmptyNote` 로 이미 이 규칙을 지킨다(`5f499c319`).
 *
 * ★이름을 베껴 적지 않는다★ 종류 이름의 정본은 `notificationsView` 의 `BADGE` 하나다.
 * 이 시험은 `notificationKindLabel` 로 그 값을 **읽어서** 비교한다 — 이름이 바뀌는 날
 * 두 기기가 같이 바뀌어야 한다는 사실만 못박는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  notificationKindLabel,
  notificationListView,
  type NotificationKind,
} from './notificationsView'

const base = {
  loggedIn: true,
  loadedOnce: true,
  loading: false,
  error: null as string | null,
  days: 30,
}

const KINDS: NotificationKind[] = ['execution', 'target', 'stop_loss', 'system', 'signal']

describe('notificationKindLabel — 정본은 BADGE 하나다', () => {
  it('다섯 종류 모두 빈 이름이 아니다', () => {
    for (const k of KINDS) {
      expect(notificationKindLabel(k).length).toBeGreaterThan(0)
    }
  })

  it('★폰과 한 글자도 다르지 않다★ 폰 표를 직접 열어 잰다', () => {
    const phone = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/src/lib/notificationKindFilter.ts'),
      'utf-8',
    )
    expect(phone.length).toBeGreaterThan(1000)
    for (const k of KINDS) {
      // `execution: '체결',` 꼴 한 줄을 폰 표에서 찾아 값을 꺼낸다.
      const m = new RegExp(`${k}: '([^']+)'`).exec(phone)
      expect(m, `폰 표에 ${k} 가 없다`).not.toBeNull()
      expect(m![1]).toBe(notificationKindLabel(k))
    }
  })
})

describe('notificationListView — 「걸러서 0건」과 「정말 0건」을 가른다', () => {
  it('★§178★ 200건이 와 있는데 손절만 0건이면 그 종류를 짚어 말한다', () => {
    const v = notificationListView({ ...base, count: 0, total: 200, kind: 'stop_loss' })
    expect(v.kind).toBe('empty')
    expect(v.note).toBe(`최근 30일 동안 온 「${notificationKindLabel('stop_loss')}」 알림이 없습니다.`)
    // 「30일 동안 온 알림이 없습니다」로 읽히면 안 된다.
    expect(v.note).not.toBe('최근 30일 동안 온 알림이 없습니다.')
  })

  it('다섯 종류 각각이 제 이름으로 적힌다', () => {
    for (const k of KINDS) {
      const v = notificationListView({ ...base, count: 0, total: 7, kind: k, days: 7 })
      expect(v.note).toContain(`「${notificationKindLabel(k)}」`)
      expect(v.note).toContain('7일')
    }
  })

  it('정말로 한 건도 없는 회는 칩을 켜 뒀어도 종전 문구다 — 그게 사실이다', () => {
    const v = notificationListView({ ...base, count: 0, total: 0, kind: 'target' })
    expect(v.note).toBe('최근 30일 동안 온 알림이 없습니다.')
  })

  it('칩이 「전체」면 종전과 한 글자도 같다', () => {
    const v = notificationListView({ ...base, count: 0, total: 200, kind: null })
    expect(v.note).toBe('최근 30일 동안 온 알림이 없습니다.')
  })

  it('★종전 호출부가 깨지지 않는다★ total·kind 를 안 주면 종전 그대로다', () => {
    expect(notificationListView({ ...base, count: 0 })).toEqual({
      kind: 'empty',
      note: '최근 30일 동안 온 알림이 없습니다.',
    })
  })

  it('걸러낸 것이 남아 있으면 빈 자리가 아니라 목록이다', () => {
    const v = notificationListView({ ...base, count: 3, total: 200, kind: 'execution' })
    expect(v.kind).toBe('list')
    expect(v.note).toBeNull()
  })

  it('로딩·오류·로그인 전은 칩과 무관하게 종전 판정 그대로다', () => {
    expect(notificationListView({ ...base, count: 0, total: 200, kind: 'stop_loss', loggedIn: false }).kind)
      .toBe('need-login')
    expect(notificationListView({ ...base, count: 0, total: 200, kind: 'stop_loss', loading: true }).kind)
      .toBe('loading')
    expect(notificationListView({
      ...base, count: 0, total: 200, kind: 'stop_loss',
      loadedOnce: false, error: '알림을 불러오지 못했습니다 (500)',
    }).kind).toBe('error')
  })
})

describe('NotificationsPanel — 배선이 실제로 있는가(판정만 두면 초록불이 난다)', () => {
  const SRC = readFileSync(
    resolve(__dirname, '../components/notifications/NotificationsPanel.tsx'),
    'utf-8',
  )

  it('파일을 읽었다(못 읽으면 통과로 넘기지 않는다)', () => {
    expect(SRC.length).toBeGreaterThan(2000)
  })

  it('거른 건수와 거르기 전 건수를 둘 다 넘긴다', () => {
    expect(SRC).toMatch(/count:\s*shown\.length/)
    expect(SRC).toMatch(/total:\s*items\.length/)
  })

  it('켜 둔 칩을 넘긴다 — 이게 없으면 종류를 짚어 말할 수 없다', () => {
    expect(SRC).toMatch(/notificationListView\(\{[^}]*\bkind,[^}]*\}\)/s)
  })

  it('★칩을 켜 둔 빈 자리에서 「전체 보기」로 빠져나올 길이 남아 있다★', () => {
    expect(SRC).toContain("view.kind === 'empty' && kind")
    expect(SRC).toContain('전체 보기')
  })
})
