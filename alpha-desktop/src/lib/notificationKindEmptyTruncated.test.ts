// @vitest-environment node
// ↑ 순수함수와 소스 글자만 센다 — DOM 이 0곳이다.
/**
 * PC 알림함 — ★상한에 걸려 «잘린» 목록으로 「최근 30일 동안 그 종류가 없다」고
 * 말하지 않는다★ (BACKLOG 조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³ — 2026-09-30)
 *
 * ★고친 결함★ 앞 조각(`2af5937d9`)이 「걸러서 0건」을 짚어 말하게 했지만, 그 문장은
 * 언제나 «기간» 으로 말했다 — `최근 30일 동안 온 「손절·실패」 알림이 없습니다.`
 * 그런데 이 화면이 손에 쥔 것은 기간 전체가 아니라 **상한(기본 100건)까지** 다
 * (`notifications.py` `limit` · `NOTIFICATION_LIMIT_STEPS`). 브리핑·마감 요약이
 * 하루 두 줄씩 쌓이는 계정은 30일이면 100건을 그냥 넘긴다 — 25일 전에 난 손절이
 * 받아 온 100건 **밖에** 있으면 화면은 그것을 볼 수 없는데도 「30일 동안 없다」고
 * 적었다. 손절을 찾으러 온 고객은 [더 보기] 를 누르지 않고 화면을 닫는다.
 *
 * ★화면은 그 사실을 이미 쥐고 있었다★ `notificationCountScope().truncated` 가
 * 「받은 건수가 요청 상한과 같다」를 이미 재서 머리말 숫자에 `+` 를 붙인다.
 * 그 값을 빈 자리 문구에 **안 넘기고** 있었을 뿐이다.
 *
 * ★문구를 새로 짓지 않았다★ 「그보다 더 있을 수 있」은 `notificationTruncatedNote`
 * 가 이미 쓰는 낱말이다 — 이 시험이 그 함수의 답을 **읽어서** 맞대 본다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  notificationKindLabel,
  notificationListView,
  notificationTruncatedNote,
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

describe('notificationListView — 잘린 목록은 «기간» 으로 말하지 않는다', () => {
  it('★§178★ 100건까지만 받은 회에 손절이 0건이면 «받아 온 건수» 로 적는다', () => {
    const v = notificationListView({
      ...base, count: 0, total: 100, kind: 'stop_loss', truncated: true,
    })
    expect(v.kind).toBe('empty')
    expect(v.note).toContain(`「${notificationKindLabel('stop_loss')}」`)
    expect(v.note).toContain('받아 온 100건')
    // ★보지 않은 범위를 말하지 않는다★ 「30일」이라는 낱말이 한 글자도 없어야 한다.
    expect(v.note).not.toContain('30일')
    expect(v.note).not.toContain('최근 30일 동안 온')
  })

  it('★낱말을 새로 짓지 않았다★ 상한 고지문이 쓰는 「그보다 더 있을 수 있」 그대로다', () => {
    const shared = '그보다 더 있을 수 있'
    // 정본은 `notificationTruncatedNote` 다 — 그 답을 읽어서 확인한다.
    expect(notificationTruncatedNote(100, 300)).toContain(shared)
    expect(notificationTruncatedNote(500, null)).toContain(shared)
    const v = notificationListView({
      ...base, count: 0, total: 100, kind: 'stop_loss', truncated: true,
    })
    expect(v.note).toContain(shared)
  })

  it('★없는 버튼을 누르라고 하지 않는다★ 할 일은 상한 고지문 한 벌만 낸다', () => {
    // 이미 500 이면 [더 보기] 버튼이 아예 안 뜬다(`nextLimit === null`).
    // 그 회에 빈 자리가 「더 불러와 주세요」라고 하면 누를 것이 없다.
    const v = notificationListView({
      ...base, count: 0, total: 500, kind: 'target', truncated: true,
    })
    expect(v.note).not.toContain('더 보기')
    expect(v.note).not.toContain('불러와')
  })

  it('다섯 종류 각각이 제 이름으로 적힌다', () => {
    for (const k of KINDS) {
      const v = notificationListView({
        ...base, count: 0, total: 300, kind: k, truncated: true,
      })
      expect(v.note).toContain(`「${notificationKindLabel(k)}」`)
      expect(v.note).toContain('받아 온 300건')
    }
  })

  it('네 자리 건수는 천 단위로 끊어 적는다 — 머리말과 같은 꼴이다', () => {
    const v = notificationListView({
      ...base, count: 0, total: 1000, kind: 'execution', truncated: true,
    })
    expect(v.note).toContain('받아 온 1,000건')
  })

  it('★잘리지 않은 회는 종전 문구 그대로다★ 그 회는 기간을 다 본 것이 사실이다', () => {
    const v = notificationListView({
      ...base, count: 0, total: 40, kind: 'stop_loss', truncated: false,
    })
    expect(v.note).toBe(`최근 30일 동안 온 「${notificationKindLabel('stop_loss')}」 알림이 없습니다.`)
  })

  it('★종전 호출부가 깨지지 않는다★ truncated 를 안 주면 종전 그대로다', () => {
    const v = notificationListView({ ...base, count: 0, total: 40, kind: 'stop_loss' })
    expect(v.note).toBe(`최근 30일 동안 온 「${notificationKindLabel('stop_loss')}」 알림이 없습니다.`)
  })

  it('칩이 「전체」면 잘렸어도 종전 문구다 — 이 갈래는 손대지 않았다', () => {
    const v = notificationListView({ ...base, count: 0, total: 100, kind: null, truncated: true })
    expect(v.note).toBe('최근 30일 동안 온 알림이 없습니다.')
  })

  it('정말로 한 건도 없는 회는 잘림과 무관하게 종전 문구다', () => {
    const v = notificationListView({ ...base, count: 0, total: 0, kind: 'target', truncated: true })
    expect(v.note).toBe('최근 30일 동안 온 알림이 없습니다.')
  })

  it('걸러낸 것이 남아 있으면 잘렸어도 목록이다', () => {
    const v = notificationListView({
      ...base, count: 2, total: 100, kind: 'execution', truncated: true,
    })
    expect(v.kind).toBe('list')
    expect(v.note).toBeNull()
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

  it('잘림 여부를 빈 자리 판정에 넘긴다', () => {
    expect(SRC).toMatch(/truncated:\s*scope\.truncated/)
  })

  it('★순서가 맞다★ `scope` 를 `view` 보다 먼저 센다(안 그러면 쓸 수 없다)', () => {
    const scopeAt = SRC.indexOf('const scope = notificationCountScope(')
    const viewAt = SRC.indexOf('const view = notificationListView(')
    expect(scopeAt).toBeGreaterThan(0)
    expect(viewAt).toBeGreaterThan(0)
    expect(scopeAt).toBeLessThan(viewAt)
  })

  it('★종류 칩 건수에도 같은 표식을 붙인다★ 「손절 0」을 「손절이 없었다」로 읽지 않게', () => {
    expect(SRC).toMatch(/\{f\.label\}\s*\{n\}\{scope\.suffix\}/)
  })

  it('머리말 건수도 같은 표식 한 벌을 쓴다(사본을 만들지 않았다)', () => {
    expect(SRC).toContain('{items.length}{scope.suffix}건')
  })
})
