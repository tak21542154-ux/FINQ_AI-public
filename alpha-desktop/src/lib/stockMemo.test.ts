import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  MEMO_KEY_PREFIX, MEMO_READ_FAIL_NOTE,
  stockMemoKey, loadStockMemoResult, saveStockMemo,
} from './stockMemo'

/** `localStorage` 가 «던지는» 회를 만든다(사생활 모드·용량·저장소 손상). */
function breakRead() {
  vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation(() => {
    throw new Error('SecurityError: access denied')
  })
}

describe('종목 메모 저장소 — 「못 읽었다」와 「적어 둔 것이 없다」를 가른다', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.restoreAllMocks() })

  it('열쇠는 종목마다 다르고, 종목이 없으면 빈 문자열이다', () => {
    expect(stockMemoKey('005930')).toBe(`${MEMO_KEY_PREFIX}005930`)
    expect(stockMemoKey('KRW-BTC')).toBe(`${MEMO_KEY_PREFIX}KRW-BTC`)
    expect(stockMemoKey('')).toBe('')
    expect(stockMemoKey('   ')).toBe('')
  })

  it('담아 둔 메모를 그대로 읽는다', () => {
    localStorage.setItem(`${MEMO_KEY_PREFIX}005930`, '3분봉 눌림에서만 본다')
    expect(loadStockMemoResult('005930')).toEqual({ ok: true, memo: '3분봉 눌림에서만 본다' })
  })

  it('적어 둔 것이 없으면 ok:true + 빈 문자열이다 — 참말이다', () => {
    expect(loadStockMemoResult('005930')).toEqual({ ok: true, memo: '' })
  })

  it('★못 읽은 회는 ok:false 다 — 「적어 둔 것이 없다」와 같은 것이 아니다★', () => {
    localStorage.setItem(`${MEMO_KEY_PREFIX}005930`, '지키고 싶은 메모')
    breakRead()
    expect(loadStockMemoResult('005930')).toEqual({ ok: false, memo: '' })
  })

  it('종목을 안 고른 회는 읽으러 가지 않는다(ok:true)', () => {
    breakRead()
    expect(loadStockMemoResult('')).toEqual({ ok: true, memo: '' })
  })

  it('★못 읽은 회에는 «아예 쓰지 않는다» — 옛 메모가 그대로 남는다★', () => {
    const key = `${MEMO_KEY_PREFIX}005930`
    localStorage.setItem(key, '지키고 싶은 메모')
    const read = loadStockMemoResult('005930')   // 여기서는 아직 읽힌다
    breakRead()
    const blocked = loadStockMemoResult('005930')
    expect(saveStockMemo('005930', blocked, 'ㄱ')).toBe(false)
    vi.restoreAllMocks()   // 저장소가 다시 멀쩡해진 뒤에 되읽는다
    expect(localStorage.getItem(key)).toBe('지키고 싶은 메모')
    // 읽은 회에는 종전 그대로 담는다.
    expect(saveStockMemo('005930', read, '고친 메모')).toBe(true)
    expect(localStorage.getItem(key)).toBe('고친 메모')
  })

  it('메모를 비우는 것은 막지 않는다 — 읽은 회의 「지우기」는 고객의 뜻이다', () => {
    const key = `${MEMO_KEY_PREFIX}005930`
    localStorage.setItem(key, '옛 메모')
    expect(saveStockMemo('005930', loadStockMemoResult('005930'), '')).toBe(true)
    expect(localStorage.getItem(key)).toBe('')
  })

  it('종목을 안 고른 회에는 쓰지 않는다', () => {
    expect(saveStockMemo('', { ok: true, memo: '' }, '아무거나')).toBe(false)
    expect(localStorage.getItem(MEMO_KEY_PREFIX)).toBeNull()
  })

  it('읽기는 됐는데 쓰기만 막힌 회는 false 를 주되 던지지 않는다', () => {
    const read = loadStockMemoResult('005930')
    vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    expect(() => saveStockMemo('005930', read, '새 메모')).not.toThrow()
    expect(saveStockMemo('005930', read, '새 메모')).toBe(false)
  })

  it('★못 읽은 회의 한 줄은 원인을 고르지 않는다(§178)★', () => {
    // 인터넷·로그인·서버를 탓하지 않는다 — 던진 것은 이 기기의 저장소다.
    expect(MEMO_READ_FAIL_NOTE).not.toMatch(/네트워크|인터넷|와이파이|로그인|서버|새로고침/)
    // 런타임이 던진 영어를 싣지 않는다(고객에게 할 일을 주지 못한다).
    expect(MEMO_READ_FAIL_NOTE).not.toMatch(/[A-Za-z]/)
    // 잃은 것과 그 결과를 둘 다 말한다.
    expect(MEMO_READ_FAIL_NOTE).toContain('읽어 오지 못했습니다')
    expect(MEMO_READ_FAIL_NOTE).toContain('수정할 수 없습니다')
  })
})
