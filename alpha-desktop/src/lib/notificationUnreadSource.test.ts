import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { notificationUnreadAfterFetch } from './notificationsRead'

/**
 * 반쪽 조회(`partial:true`)에 PC 상단줄 배지가 사라지던 것 — 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑹¹`.
 *
 * ★순수 판정만 재면 배선이 빠진 날을 못 잡는다★ 판정이 아무리 옳아도 배지를 앉히는
 * 자리가 서버의 `partial` 칸을 안 넘기면 고객 화면은 종전 그대로다. 그 자리는
 * `useEffect`·`setInterval`·Electron 창을 타서 이 러너가 못 돌리므로 소스로 센다
 * (폰 `notificationUnreadSource.test.ts` 와 같은 꼴).
 */
const BAR = readFileSync(
  join(__dirname, '..', 'components', 'trading', 'ToolTabsBar.tsx'),
  'utf-8',
)

describe('notificationUnreadAfterFetch — 반쪽 조회에서는 배지를 안 내린다', () => {
  it('온전한 조회는 이번에 센 수가 그대로 앉는다 — 읽어서 0 이 되면 사라진다', () => {
    expect(notificationUnreadAfterFetch(7, 0, undefined)).toBe(0)
    expect(notificationUnreadAfterFetch(7, 3, false)).toBe(3)
  })

  it('반쪽 조회에서 센 수가 직전보다 작으면 직전 값을 지킨다', () => {
    expect(notificationUnreadAfterFetch(7, 0, true)).toBe(7)
    expect(notificationUnreadAfterFetch(7, 2, true)).toBe(7)
  })

  it('반쪽이라도 더 셌으면 올린다 — 「덜 세는」 실수만 막는다', () => {
    expect(notificationUnreadAfterFetch(2, 9, true)).toBe(9)
  })

  it('잰 적이 없으면(직전이 null) 반쪽이라도 이번 수를 쓴다 — 지어내지 않는다', () => {
    expect(notificationUnreadAfterFetch(null, 0, true)).toBe(0)
    expect(notificationUnreadAfterFetch(undefined, 4, true)).toBe(4)
  })

  it('서버가 읽음을 모르면 null 이다 — 반쪽이어도 직전 값을 되살리지 않는다(§178)', () => {
    expect(notificationUnreadAfterFetch(7, null, true)).toBeNull()
    expect(notificationUnreadAfterFetch(7, null, undefined)).toBeNull()
  })

  it('구버전 서버를 지어내지 않는다 — `true` 가 아닌 값은 온전한 조회다', () => {
    expect(notificationUnreadAfterFetch(7, 0, 'true')).toBe(0)
    expect(notificationUnreadAfterFetch(7, 0, 1)).toBe(0)
    expect(notificationUnreadAfterFetch(7, 0, null)).toBe(0)
  })
})

describe('ToolTabsBar — 반쪽 조회 배선', () => {
  it('배지에 앉히는 자리가 한 벌 판정을 거친다', () => {
    expect(BAR).toMatch(/setNotifUnread\(\s*\(prev\)\s*=>\s*notificationUnreadAfterFetch\(/)
  })

  it('서버가 준 `partial` 칸을 그대로 넘긴다 — 화면이 지어내지 않는다', () => {
    expect(BAR).toMatch(/notificationUnreadAfterFetch\(prev,\s*notificationUnreadCount\(r\),\s*r\?\.partial\)/)
  })

  it('세는 규칙은 여전히 한 벌이다 — 배지가 목록과 갈리지 않는다', () => {
    expect(BAR).toContain('notificationUnreadCount(r)')
  })
})
