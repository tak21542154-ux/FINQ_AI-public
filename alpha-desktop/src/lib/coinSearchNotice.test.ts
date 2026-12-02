import { describe, it, expect } from 'vitest'
import { coinSearchNotice } from './coinSearchNotice'

const base = { query: '비트', loading: false, failure: null, marketCount: 270, matchCount: 0 }

describe('coinSearchNotice', () => {
  it('아무것도 안 쳤으면 아무 말도 안 한다(예전 화면 그대로)', () => {
    expect(coinSearchNotice({ ...base, query: '' })).toBeNull()
    expect(coinSearchNotice({ ...base, query: '   ' })).toBeNull()
  })

  it('찾은 것이 있으면 목록이 답이라 안내를 안 낸다', () => {
    expect(coinSearchNotice({ ...base, matchCount: 3 })).toBeNull()
  })

  it('불러오는 중에는 재시도를 권하지 않는다', () => {
    const n = coinSearchNotice({ ...base, loading: true, marketCount: 0 })
    expect(n?.text).toContain('불러오는 중')
    expect(n?.canRetry).toBe(false)
  })

  it('HTTP 실패를 "검색 결과 없음"으로 위장하지 않는다', () => {
    const n = coinSearchNotice({
      ...base, marketCount: 0, failure: { kind: 'http', status: 503 },
    })
    expect(n?.text).toContain('HTTP 503')
    expect(n?.text).toContain('검색 결과가 없다는 뜻이 아닙니다')
    expect(n?.canRetry).toBe(true)
  })

  it('네트워크 실패는 원인을 그대로 옮긴다', () => {
    const n = coinSearchNotice({
      ...base, marketCount: 0, failure: { kind: 'network', message: 'timeout of 8000ms' },
    })
    expect(n?.text).toContain('timeout of 8000ms')
    expect(n?.canRetry).toBe(true)
  })

  it('네트워크 사유가 비면 지어내지 않고 기본 문장을 쓴다', () => {
    const n = coinSearchNotice({
      ...base, marketCount: 0, failure: { kind: 'network', message: '   ' },
    })
    expect(n?.text).toContain('서버에 닿지 못했습니다')
  })

  it('형식 불일치는 형식 불일치라고 말한다', () => {
    const n = coinSearchNotice({ ...base, marketCount: 0, failure: { kind: 'shape' } })
    expect(n?.text).toContain('알아볼 수 없어')
    expect(n?.canRetry).toBe(true)
  })

  it('실패가 없는데 목록이 0개면 실패했다고 말하지 않는다', () => {
    const n = coinSearchNotice({ ...base, marketCount: 0 })
    expect(n?.text).toContain('0개로 회신')
    expect(n?.text).not.toContain('불러오지 못했습니다')
    expect(n?.canRetry).toBe(true)
  })

  it('목록은 멀쩡한데 못 찾은 경우는 몇 종목에서 찾았는지 밝힌다', () => {
    const n = coinSearchNotice({ ...base, query: '  없는코인  ', marketCount: 270 })
    expect(n?.text).toBe("'없는코인' 와 일치하는 코인이 없습니다 (270종목에서 찾음).")
    expect(n?.canRetry).toBe(false)
  })
})
