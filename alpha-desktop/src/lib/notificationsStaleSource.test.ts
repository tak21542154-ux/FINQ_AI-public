// @vitest-environment node
// ↑ 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * PC 알림함이 **「앞 목록이 지금 물은 질문의 답인가」** 판정을 실제로 배선했는지
 * 소스로 못박는다. (BACKLOG 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ⁿᵛ²⁾ — 2026-09-26)
 *
 * ★왜 소스를 읽나★ 판정은 `notificationStaleDecision` 이 순수함수로 쥐고 그 시험이
 * 따로 있다. 그런데 이 결함은 **판정이 없던 것이 아니라 배선이 없던 것**이었다 —
 * `NotificationsPanel.tsx` 는 vitest 렌더 대상이 아니라, 판정만 두고 패널이 옛
 * `notificationStaleNote({ loadedOnce, error })` 로 되돌아가도 초록불이 난다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없으면 깨뜨린다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(
  resolve(__dirname, '../components/notifications/NotificationsPanel.tsx'),
  'utf-8',
)

describe('NotificationsPanel — 기간을 바꾼 회의 실패에 앞 목록을 버리는 배선', () => {
  it('파일을 읽었다(못 읽으면 통과로 넘기지 않는다)', () => {
    expect(SRC.length).toBeGreaterThan(2000)
  })

  it('판정을 순수함수 한 벌에서 가져온다 — 패널이 규칙을 따로 쓰지 않는다', () => {
    expect(SRC).toContain('notificationStaleDecision')
    expect(SRC).toContain('notificationQueryKey')
  })

  it('★옛 가드로 되돌아가지 않았다★ 패널은 `notificationStaleNote` 를 더 안 쓴다', () => {
    expect(SRC).not.toContain('notificationStaleNote')
  })

  it('성공한 조회가 답한 질문을 기억한다 — 그게 없으면 비교할 것이 없다', () => {
    expect(SRC).toContain('loadedQueryRef.current = notificationQueryKey({ days })')
    expect(SRC).toMatch(/loadedQuery:\s*loadedQueryRef\.current/)
    expect(SRC).toMatch(/currentQuery:\s*notificationQueryKey\(\{ days \}\)/)
  })

  it('버린 회에는 목록을 안 그린다 — 화면이 쥐는 items 가 판정을 지난다', () => {
    expect(SRC).toMatch(/const items: NotificationItem\[\] = keepPrevious \? loaded : \[\]/)
    expect(SRC).toMatch(/notificationListView\(\{[^}]*keepPrevious[^}]*\}\)/s)
  })

  it('★버린 회에 건수를 찍지 않는다★ 머리글·종류 칩이 판정을 지난다', () => {
    expect(SRC).toContain('{loadedOnce && keepPrevious && (')
    expect(SRC).toContain('{loggedIn && loadedOnce && keepPrevious && (')
  })

  it('상한은 «그 목록을 받을 때» 쓴 것으로 센다 — 더 보기가 실패해도 + 가 안 사라진다', () => {
    expect(SRC).toContain('setLoadedLimit(limit)')
    expect(SRC).toMatch(/notificationCountScope\(\{[^}]*limit:\s*loadedLimit/s)
  })
})
