import { describe, it, expect } from 'vitest'
import { stockSearchNotice, stockSearchPartialNotice } from './stockSearchNotice'

const base = {
  query: '카카오',
  settledQuery: '카카오',
  failure: null as unknown,
  available: true,
  reason: '',
  matchCount: 0,
}

describe('stockSearchNotice — 실패를 «그런 종목 없음» 으로 위장하지 않는다', () => {
  it('검색어가 없으면 아무 말도 하지 않는다', () => {
    expect(stockSearchNotice({ ...base, query: '  ', settledQuery: null })).toBeNull()
  })

  it('찾은 줄이 있으면 목록이 답이다 — 실패해도 말을 얹지 않는다', () => {
    const n = stockSearchNotice({ ...base, failure: new Error('x → 500: {}'), matchCount: 3 })
    expect(n).toBeNull()
  })

  it('아직 이 검색어의 답이 안 왔으면 앞 검색어의 실패를 옮겨 붙이지 않는다', () => {
    const n = stockSearchNotice({ ...base, settledQuery: '삼성', failure: new Error('Failed to fetch') })
    expect(n).toBeNull()
  })

  it('물어봤는데 정말 0건이면 종전대로 침묵한다', () => {
    expect(stockSearchNotice({ ...base, available: true, reason: '검색 결과가 없습니다.' })).toBeNull()
  })

  it('401 이면 다시 로그인하라고 하고 「다시 시도」를 내지 않는다', () => {
    const n = stockSearchNotice({ ...base, failure: new Error('/api/paper-trading/search → 401: {}') })
    expect(n?.text).toContain('로그인이 만료되었습니다')
    expect(n?.text).toContain('검색 결과가 없다는 뜻이 아닙니다')
    expect(n?.canRetry).toBe(false)
  })

  it('404(서버 미배포)도 눌러서 풀리지 않는다고 말한다', () => {
    const n = stockSearchNotice({ ...base, failure: new Error('/api/paper-trading/search → 404: {}') })
    expect(n?.text).toContain('종목 검색을 서버가 제공하지 않습니다')
    expect(n?.canRetry).toBe(false)
  })

  it('500 이면 다시 시도할 수 있다고 말한다', () => {
    const n = stockSearchNotice({ ...base, failure: new Error('/api/paper-trading/search → 500: {}') })
    expect(n?.text).toContain('HTTP 500')
    expect(n?.canRetry).toBe(true)
  })

  it('네트워크 끊김은 연결 확인을 말한다', () => {
    const n = stockSearchNotice({ ...base, failure: new Error('Failed to fetch') })
    expect(n?.text).toContain('서버에 연결하지 못했습니다')
    expect(n?.canRetry).toBe(true)
  })

  it('서버가 «못 물어봤다» 고 하면 그 사유를 그대로 전한다', () => {
    const n = stockSearchNotice({
      ...base,
      available: false,
      reason: '거래소(KRX) 상장목록을 가져오지 못해 검색할 수 없습니다 — 잠시 후 다시 시도해 주세요.',
    })
    expect(n?.text).toContain('거래소(KRX) 상장목록을 가져오지 못해')
    expect(n?.text).toContain('검색 결과가 없다는 뜻이 아닙니다')
    expect(n?.canRetry).toBe(true)
  })

  it('사유 없이 available:false 만 와도 «없다» 고 단정하지 않는다', () => {
    const n = stockSearchNotice({ ...base, available: false, reason: '   ' })
    expect(n?.text).toContain('검색 결과가 없다는 뜻이 아닙니다')
    expect(n?.canRetry).toBe(true)
  })
})

/*
  조각 ㋿¹⁴⁷′ — 번들에서 몇 개는 찾아졌는데 백엔드 전종목 검색이 실패한 갈래.
  ★위 `stockSearchNotice` 의 판정은 한 글자도 안 바뀐다★(그 테스트 10개가 그대로다).
*/
const partial = { ...base, matchCount: 2, bundleUsed: true }

describe('stockSearchPartialNotice — 번들만 뜬 목록을 «전부» 로 보이게 두지 않는다', () => {
  it('백엔드도 성공했으면 목록이 온전하다 — 아무 말도 하지 않는다', () => {
    expect(stockSearchPartialNotice({ ...partial })).toBeNull()
  })

  it('결과가 0건이면 이 말이 아니라 기존 0건 안내가 맡는다', () => {
    const n = stockSearchPartialNotice({
      ...partial, matchCount: 0, failure: new Error('/api/paper-trading/search → 500: {}'),
    })
    expect(n).toBeNull()
  })

  it('번들을 안 섞는 자산군(해외주식)에서는 목록의 출처를 말하지 않는다', () => {
    const n = stockSearchPartialNotice({
      ...partial, bundleUsed: false, failure: new Error('/api/paper-trading/search → 500: {}'),
    })
    expect(n).toBeNull()
  })

  it('아직 이 검색어의 답이 안 왔으면 앞 검색어의 실패를 옮겨 붙이지 않는다', () => {
    const n = stockSearchPartialNotice({
      ...partial, settledQuery: '삼성', failure: new Error('Failed to fetch'),
    })
    expect(n).toBeNull()
  })

  it('검색어가 비었으면 아무 말도 하지 않는다', () => {
    expect(stockSearchPartialNotice({ ...partial, query: '  ', settledQuery: null })).toBeNull()
  })

  it('백엔드가 500 이면 지금 목록이 앱에 담긴 종목뿐임을 말하고 「다시 시도」를 낸다', () => {
    const n = stockSearchPartialNotice({
      ...partial, failure: new Error('/api/paper-trading/search → 500: {}'),
    })
    expect(n?.text).toContain('지금 목록은 앱에 담긴 주요 종목뿐입니다')
    expect(n?.text).toContain('종목 검색 서버 오류 (HTTP 500)')
    expect(n?.canRetry).toBe(true)
  })

  it('401 이면 다시 로그인하라고 하고 「다시 시도」를 내지 않는다', () => {
    const n = stockSearchPartialNotice({
      ...partial, failure: new Error('/api/paper-trading/search → 401: {}'),
    })
    expect(n?.text).toContain('지금 목록은 앱에 담긴 주요 종목뿐입니다')
    expect(n?.text).toContain('로그인이 만료되었습니다')
    expect(n?.canRetry).toBe(false)
  })

  it('서버가 «못 물어봤다» 고 하면 그 사유를 고쳐 쓰지 않고 그대로 전한다', () => {
    const n = stockSearchPartialNotice({
      ...partial,
      available: false,
      reason: '거래소(KRX) 상장목록을 가져오지 못해 검색할 수 없습니다',
      matchCount: 3,
    })
    expect(n?.text).toContain('거래소(KRX) 상장목록을 가져오지 못해 검색할 수 없습니다')
    expect(n?.canRetry).toBe(true)
  })

  it('사유를 한 마디도 못 얻어도 목록이 불완전하다는 사실은 말한다', () => {
    const n = stockSearchPartialNotice({ ...partial, available: false, reason: '   ' })
    expect(n?.text).toContain('지금 목록은 앱에 담긴 주요 종목뿐입니다')
    expect(n?.text).toContain('서버가 종목 목록을 가지고 있지 않습니다.')
  })
})
