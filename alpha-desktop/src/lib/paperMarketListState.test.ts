import { describe, it, expect } from 'vitest'
import { paperMarketListState } from './paperMarketListState'

const base = { settled: true, error: null as unknown, count: 0, searchable: false }

describe('paperMarketListState', () => {
  it('종목이 있으면 드롭다운을 그린다', () => {
    expect(paperMarketListState({ ...base, count: 3 })).toEqual({ kind: 'list' })
  })

  it('첫 조회가 안 끝났으면 실패라고 말하지 않는다', () => {
    // ★고친 결함★ 자산군을 바꾼 직후 왕복 동안 종전에는 「가져오지 못했습니다」였다.
    const s = paperMarketListState({ ...base, settled: false })
    expect(s.kind).toBe('loading')
    expect(s.kind !== 'list' && s.note).toContain('불러오는 중')
    expect(s.kind !== 'list' && s.note).not.toContain('못했습니다')
  })

  it('아직 안 끝났는데 이미 목록이 있으면 그것을 그린다(자산군 재조회 중 깜빡임 방지)', () => {
    expect(paperMarketListState({ ...base, settled: false, count: 2 })).toEqual({ kind: 'list' })
  })

  it('조회가 던지면 사유를 싣는다 — 경로·상태코드 껍데기는 버린다', () => {
    const err = new Error('/api/paper-trading/markets → 401: {"detail":"인증이 만료되었습니다"}')
    const s = paperMarketListState({ ...base, error: err })
    expect(s.kind).toBe('failed')
    expect(s.kind !== 'list' && s.note).toContain('인증이 만료되었습니다')
    expect(s.kind !== 'list' && s.note).not.toContain('/api/paper-trading')
  })

  it('사유가 없으면 상태코드가 괄호로 남는다 — 문의 단서를 지우지 않는다', () => {
    const s = paperMarketListState({ ...base, error: new Error('/api/paper-trading/markets → 500: ') })
    expect(s.kind !== 'list' && s.note).toContain('500')
  })

  it('실패 갈래는 거래소를 지목하지 않는다 — 로그인 만료도 이 갈래로 온다', () => {
    const s = paperMarketListState({ ...base, error: new Error('Failed to fetch') })
    expect(s.kind !== 'list' && s.note).not.toContain('거래소 공개 API')
    // 사유는 한국어 한 문장이다 — 영어를 그대로 싣지 않는다(조각 ㋕ᵍ).
    expect(s.kind !== 'list' && s.note).toContain('서버에 연결하지 못했습니다')
    expect(s.kind !== 'list' && s.note).not.toContain('Failed to fetch')
  })

  it('응답이 정상인데 0건이면 실패라고 말하지 않는다', () => {
    const s = paperMarketListState({ ...base })
    expect(s.kind).toBe('empty')
    expect(s.kind !== 'list' && s.note).not.toContain('가져오지 못했습니다')
  })

  it('검색창이 있는 자산군에서만 검색 안내를 붙인다', () => {
    const withSearch = paperMarketListState({ ...base, searchable: true })
    const without = paperMarketListState({ ...base, searchable: false })
    expect(withSearch.kind !== 'list' && withSearch.note).toContain('검색창')
    expect(without.kind !== 'list' && without.note).not.toContain('검색창')
  })

  it('실패 갈래에도 같은 검색 안내를 붙인다', () => {
    const s = paperMarketListState({ ...base, error: new Error('Failed to fetch'), searchable: true })
    expect(s.kind !== 'list' && s.note).toContain('검색창')
  })

  // ── 조각 ㋿¹²⁷ — 서버가 준 사유 ────────────────────────────────────────
  // 서버는 이제 '거래소에 물었다가 못 받았다' 에만 `reason` 을 싣는다.
  // '물어봤는데 0건' 은 빈 문자열이다 — 그 둘을 같은 말로 접으면 §178 위반이다.

  it('서버가 사유를 주면 그것을 그대로 말한다 — 원인을 우리가 지어내지 않는다', () => {
    const s = paperMarketListState({
      ...base,
      serverReason: '거래소(업비트) 종목 목록을 받지 못했습니다. 잠시 후 다시 시도해 주세요.',
    })
    expect(s.kind).toBe('failed')
    expect(s.kind !== 'list' && s.note).toContain('거래소(업비트)')
    expect(s.kind !== 'list' && s.note).toContain('잠시 후 다시 시도')
  })

  it('서버 사유에도 검색 안내를 붙인다', () => {
    const s = paperMarketListState({
      ...base, searchable: true,
      serverReason: '거래소 공개 API 에서 종목 목록을 받지 못했습니다. 잠시 후 다시 시도해 주세요.',
    })
    expect(s.kind !== 'list' && s.note).toContain('검색창')
  })

  it('사유가 빈 문자열이면 0건이다 — 장애로 말하지 않는다', () => {
    const s = paperMarketListState({ ...base, serverReason: '' })
    expect(s.kind).toBe('empty')
    expect(s.kind !== 'list' && s.note).toContain('종목이 없습니다')
    expect(s.kind !== 'list' && s.note).not.toContain('받지 못했습니다')
  })

  it('공백만 온 사유는 사유가 아니다', () => {
    expect(paperMarketListState({ ...base, serverReason: '   ' }).kind).toBe('empty')
  })

  it('옛 서버(키 자체가 없음)에서도 종전 그대로 0건 문구다', () => {
    expect(paperMarketListState({ ...base }).kind).toBe('empty')
  })

  it('던진 예외가 서버 사유보다 우선한다 — 응답이 없으면 서버 사유는 낡은 값이다', () => {
    const s = paperMarketListState({
      ...base, error: new Error('Failed to fetch'), serverReason: '거래소 공개 API 에서 …',
    })
    expect(s.kind !== 'list' && s.note).toContain('서버에 연결하지 못했습니다')
    expect(s.kind !== 'list' && s.note).not.toContain('거래소 공개 API')
  })

  it('목록이 있으면 사유가 와도 드롭다운을 그린다(묵은 목록이라도 고를 수 있다)', () => {
    expect(paperMarketListState({ ...base, count: 2, serverReason: '거래소 …' }))
      .toEqual({ kind: 'list' })
  })
})
