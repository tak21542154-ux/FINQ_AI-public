import { describe, it, expect } from 'vitest'
import { logsMoreView, logsMoreRevealKey } from './logsMoreView'
import { classifyLogsFailure } from './logsFetchState'

const base = { shown: 50, total: 120, hasMore: true, loadingMore: false, moreFailure: null }

describe('logsMoreView — 「내 기록」 목록 아래 한 줄', () => {
  it('그릴 줄이 없으면 아무것도 안 붙인다(본문이 빈 상태·실패를 말한다)', () => {
    const v = logsMoreView({ ...base, shown: 0 })
    expect(v.stage).toBe('hidden')
    expect(v.label).toBeNull()
  })

  it('더 있으면 [더보기] 에 「기간 내 N건 중 M건」을 적는다', () => {
    const v = logsMoreView(base)
    expect(v.stage).toBe('more')
    expect(v.label).toBe('더보기 (기간 내 120건 중 50건)')
  })

  it('`total` 이 손에 든 줄보다 크지 않으면 건수를 지어내지 않는다', () => {
    const v = logsMoreView({ ...base, total: 0 })
    expect(v.stage).toBe('more')
    expect(v.label).toBe('더보기')
  })

  it('불러오는 중이면 버튼이 잠긴 글자로 바뀐다', () => {
    const v = logsMoreView({ ...base, loadingMore: true })
    expect(v.stage).toBe('loading')
    expect(v.label).toBe('불러오는 중...')
  })

  // ★이 회차의 핵심★ 다음 쪽이 막혀도 «읽던 목록은 남는다» — 그 판정이 여기서 난다.
  it('다음 쪽이 막히면 사유를 붙이고 [다시 시도] 를 준다 — 빈 상태로 접지 않는다', () => {
    const f = classifyLogsFailure(new Error('Failed to fetch'), '매매 로그')
    const v = logsMoreView({ ...base, moreFailure: f })
    expect(v.stage).toBe('failed')
    expect(v.label).toBe('다시 시도')
    expect(v.note).toBe(f.title)
    expect(v.hint).toBe(f.hint)
    // §178 — '기록이 없다' 로 바꿔 말하지 않는다.
    expect(v.note).not.toMatch(/없습니다$/)
    expect(v.hint).toContain('기록이 없다는 뜻이 아닙니다')
  })

  it('실패는 [더보기] 보다 먼저다 — 막힌 채로 「더 있다」고 말하지 않는다', () => {
    const f = classifyLogsFailure(new Error('boom'), '접속 기록')
    expect(logsMoreView({ ...base, hasMore: true, moreFailure: f }).stage).toBe('failed')
  })

  it('서버 원문이 있으면 그대로 넘긴다(§178 — 사유를 지어내지 않는다)', () => {
    const f = classifyLogsFailure(new Error('/api/trade-logs → 503: {"detail":"점검 중"}'), '매매 로그')
    const v = logsMoreView({ ...base, moreFailure: f })
    expect(v.detail).toBe(f.detail)
    expect(v.detail).toContain('점검 중')
  })

  it('다 봤으면 「기간 내 N건을 모두 보고 있습니다」 — 버튼이 없어진 것과 다른 말이다', () => {
    const v = logsMoreView({ ...base, shown: 120, total: 120, hasMore: false })
    expect(v.stage).toBe('end')
    expect(v.label).toBe('기간 내 120건을 모두 보고 있습니다')
  })

  it('겹침을 걸러 총계에 못 미친 채 끝나면 총계를 말하지 않는다', () => {
    const v = logsMoreView({ ...base, shown: 98, total: 120, hasMore: false })
    expect(v.stage).toBe('end')
    expect(v.label).toBe('98건을 모두 보고 있습니다')
  })

  it('`total` 을 못 받았으면 본 줄 수만 적는다', () => {
    const v = logsMoreView({ ...base, shown: 7, total: 0, hasMore: false })
    expect(v.label).toBe('7건을 모두 보고 있습니다')
  })

  it('천 단위는 고객이 읽는 꼴로 끊는다', () => {
    const v = logsMoreView({ shown: 1234, total: 5678, hasMore: true, loadingMore: false, moreFailure: null })
    expect(v.label).toBe('더보기 (기간 내 5,678건 중 1,234건)')
  })
})

describe('logsMoreRevealKey — [다시 시도] 를 화면 안으로 끌어올 때', () => {
  const failed = (e: unknown) =>
    logsMoreView({ ...base, moreFailure: classifyLogsFailure(e, '매매 로그') })

  it('실패줄이 붙었을 때만 열쇠가 생긴다', () => {
    expect(logsMoreRevealKey(failed(new TypeError('Failed to fetch')))).not.toBeNull()
  })

  it('더보기·끝줄·불러오는 중·빈 줄에서는 끌어오지 않는다 — 고객이 위로 올려 읽고 있을 수 있다', () => {
    expect(logsMoreRevealKey(logsMoreView(base))).toBeNull()
    expect(logsMoreRevealKey(logsMoreView({ ...base, hasMore: false }))).toBeNull()
    expect(logsMoreRevealKey(logsMoreView({ ...base, loadingMore: true }))).toBeNull()
    expect(logsMoreRevealKey(logsMoreView({ ...base, shown: 0 }))).toBeNull()
  })

  it('사유가 다르면 열쇠도 다르다 — 갈래가 바뀌면 다시 끌어온다', () => {
    const offline = logsMoreRevealKey(failed(new TypeError('Failed to fetch')))
    const gone = logsMoreRevealKey(failed(new Error('/api/trade-logs → 404: {"detail":"없음"}')))
    expect(offline).not.toBe(gone)
  })

  it('다시 누르면 `loadingMore` 가 열쇠를 null 로 되돌린다 — 같은 사유가 또 나도 한 번 더 끌어온다', () => {
    const e = new TypeError('Failed to fetch')
    const first = logsMoreRevealKey(failed(e))
    // [다시 시도] 를 누른 순간 화면은 moreFailure 를 지우고 loadingMore 로 간다.
    expect(logsMoreRevealKey(logsMoreView({ ...base, loadingMore: true }))).toBeNull()
    expect(logsMoreRevealKey(failed(e))).toBe(first)
  })
})
