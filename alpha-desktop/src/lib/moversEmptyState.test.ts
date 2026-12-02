import { describe, it, expect } from 'vitest'
import { moversEmptyView } from './moversEmptyState'
import { infoFailNote, marketMoversRoute } from './infoFailNote'

describe('moversEmptyView', () => {
  it('응답을 못 받으면 미연결로 말한다', () => {
    const v = moversEmptyView(false)
    expect(v.kind).toBe('unreachable')
    expect(v.hint).toContain('연결')
  })

  it('응답을 받았으면 미연결을 말하지 않는다 — 없는 장애를 암시하지 않는다(§178)', () => {
    const v = moversEmptyView(true)
    expect(v.kind).toBe('no_items')
    expect(v.note + v.hint).not.toContain('연결')
  })

  it('두 갈래의 문구가 서로 다르다 — 구분한 것을 화면에서 다시 뭉개지 않는다', () => {
    const a = moversEmptyView(false)
    const b = moversEmptyView(true)
    expect(a.note).not.toBe(b.note)
    expect(a.hint).not.toBe(b.hint)
  })

  it('어느 갈래도 숫자를 만들어 내지 않는다', () => {
    for (const v of [moversEmptyView(false), moversEmptyView(true)]) {
      expect(v.note + v.hint).not.toMatch(/\d/)
    }
  })
})

// ── 조각 ㋿¹⁷⁰′ — 실패 갈래가 왜 실패했는지 말한다 ────────────────────────────
// 위 네 케이스는 인자 하나로 부른다(사유를 못 얻은 갈래) — 그 문구가 그대로임을
// 지키는 것이 그 테스트들의 일이라 **지우지 않았다.**
describe('moversEmptyView — 사유를 실었을 때', () => {
  const note = (raw: string) => infoFailNote(marketMoversRoute('coin'), new Error(raw))

  it('세션이 끝났으면 연결을 의심하게 만들지 않는다(§178)', () => {
    const v = moversEmptyView(false, note('/api/market/movers → 401: {"detail":"expired"}'))
    expect(v.kind).toBe('unreachable')
    expect(v.note).toContain('로그인이 만료')
    // 종전 문구는 여기서 「백엔드에 연결하지 못했습니다」였다 — 연결은 된 갈래다.
    expect(v.note + v.hint).not.toContain('연결하지 못')
    expect(v.hint).toContain('새로고침으로는 풀리지 않습니다')
  })

  it('서버 오류는 서버 오류라고 말한다 — 미연결과 뭉개지 않는다', () => {
    const v = moversEmptyView(false, note('/api/market/movers → 500: {"detail":"boom"}'))
    expect(v.note).toContain('500')
    expect(v.note + v.hint).not.toContain('연결하지 못')
  })

  it('어느 자산의 어느 라우트가 막혔는지 남는다 — 문의가 오면 이 한 줄로 갈린다', () => {
    const v = moversEmptyView(false, infoFailNote(marketMoversRoute('us_stock'), new Error('Failed to fetch')))
    expect(v.hint).toContain('/api/market/movers?asset=us_stock')
  })

  it('사유를 못 얻으면 종전 문구 그대로다 — 지어내지 않는다', () => {
    const withNull = moversEmptyView(false, null)
    expect(withNull).toEqual(moversEmptyView(false))
  })

  it('응답을 받은 갈래(진짜 0건)는 사유를 줘도 한 글자도 안 바뀐다', () => {
    const v = moversEmptyView(true, note('/api/market/movers → 500: {"detail":"boom"}'))
    expect(v).toEqual(moversEmptyView(true))
    expect(v.kind).toBe('no_items')
  })
})
