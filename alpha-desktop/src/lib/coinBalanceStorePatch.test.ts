import { describe, it, expect } from 'vitest'
import { applyCoinBalanceOutcomes, outcomeFromCryptoBalance } from './coinBalanceStorePatch'

// 스토어 인스턴스의 «이 함수가 건드리는 칸» 만 흉내낸다.
const inst = (over: Partial<{
  id: string; totalAsset: number; coinConnected: boolean; coinBalanceReason: string | null
}> = {}) => ({
  id: 'a', totalAsset: 0, ...over,
})

describe('applyCoinBalanceOutcomes — 값을 받았을 때', () => {
  it('금액을 싣고 「읽었다」로 표시하며 사유를 지운다', () => {
    const cur = [inst({ coinConnected: false, coinBalanceReason: 'no_keys' })]
    const next = applyCoinBalanceOutcomes(cur, [{ id: 'a', total: 1234, reason: null }])
    expect(next[0]).toMatchObject({
      totalAsset: 1234, coinConnected: true, coinBalanceReason: null,
    })
  })

  it('0원도 읽은 값이다 — 「아직 못 받음」으로 뭉개지 않는다', () => {
    const cur = [inst({ totalAsset: 5000 })]
    const next = applyCoinBalanceOutcomes(cur, [{ id: 'a', total: 0, reason: null }])
    expect(next[0]).toMatchObject({ totalAsset: 0, coinConnected: true })
  })
})

describe('applyCoinBalanceOutcomes — 못 받았을 때', () => {
  it('금액은 그대로 두고 사유만 싣는다(가짜 잔고 금지 · 실제로 받았던 값)', () => {
    const cur = [inst({ totalAsset: 7000, coinConnected: true })]
    const next = applyCoinBalanceOutcomes(cur, [{ id: 'a', total: null, reason: 'no_keys' }])
    expect(next[0]).toMatchObject({
      totalAsset: 7000, coinConnected: false, coinBalanceReason: 'no_keys',
    })
  })

  it('사유를 못 받은 회차는 지어내지 않는다 — null', () => {
    const cur = [inst({ coinConnected: true, coinBalanceReason: 'error: Timeout' })]
    const next = applyCoinBalanceOutcomes(cur, [{ id: 'a', total: null, reason: null }])
    expect(next[0].coinBalanceReason).toBeNull()
  })

  it('모의 계좌 사유(mock_adapter)도 원문 그대로 싣는다 — 해석은 화면이 한다', () => {
    const next = applyCoinBalanceOutcomes([inst()], [{ id: 'a', total: null, reason: 'mock_adapter' }])
    expect(next[0].coinBalanceReason).toBe('mock_adapter')
  })
})

describe('applyCoinBalanceOutcomes — 안 바뀌면 같은 참조', () => {
  it('결과가 종전과 같으면 배열 참조가 그대로다(30초 폴링이 화면을 다시 그리지 않는다)', () => {
    const cur = [inst({ totalAsset: 100, coinConnected: true, coinBalanceReason: null })]
    const next = applyCoinBalanceOutcomes(cur, [{ id: 'a', total: 100, reason: null }])
    expect(next).toBe(cur)
  })

  it('실패가 이어지는 회차도 같은 참조다', () => {
    const cur = [inst({ coinConnected: false, coinBalanceReason: 'no_keys' })]
    const next = applyCoinBalanceOutcomes(cur, [{ id: 'a', total: null, reason: 'no_keys' }])
    expect(next).toBe(cur)
  })

  it('사유가 바뀌면(키 없음 → 조회 오류) 반영한다', () => {
    const cur = [inst({ coinConnected: false, coinBalanceReason: 'no_keys' })]
    const next = applyCoinBalanceOutcomes(cur, [{ id: 'a', total: null, reason: 'error: Timeout' }])
    expect(next).not.toBe(cur)
    expect(next[0].coinBalanceReason).toBe('error: Timeout')
  })

  it('조회 결과가 없으면 목록을 그대로 돌려준다', () => {
    const cur = [inst()]
    expect(applyCoinBalanceOutcomes(cur, [])).toBe(cur)
  })
})

describe('applyCoinBalanceOutcomes — 대상이 아닌 인스턴스', () => {
  it('묻지 않은 계좌(주식 등)는 한 칸도 건드리지 않는다', () => {
    const stock = inst({ id: 'b', totalAsset: 900 })
    const cur = [inst({ id: 'a' }), stock]
    const next = applyCoinBalanceOutcomes(cur, [{ id: 'a', total: 10, reason: null }])
    expect(next[1]).toBe(stock)
  })
})

// ── outcomeFromCryptoBalance — 응답에서 값을 «꺼내는» 규칙 한 벌 (조각 ᵃ²ᵇ¹) ──────
describe('outcomeFromCryptoBalance', () => {
  it('값이 오면 읽은 것이다 — 0원도 읽은 값이다', () => {
    expect(outcomeFromCryptoBalance('a', { total_eval_krw: 0, reason: null }))
      .toEqual({ id: 'a', total: 0, reason: null })
    expect(outcomeFromCryptoBalance('a', { total_eval_krw: 1234, reason: null }))
      .toEqual({ id: 'a', total: 1234, reason: null })
  })

  it('실패는 금액이 null 이고 서버 사유를 그대로 싣는다', () => {
    expect(outcomeFromCryptoBalance('a', { total_eval_krw: null, reason: 'no_keys' }))
      .toEqual({ id: 'a', total: null, reason: 'no_keys' })
  })

  it('응답 자체를 못 받은 회차는 사유를 지어내지 않는다', () => {
    expect(outcomeFromCryptoBalance('a', null)).toEqual({ id: 'a', total: null, reason: null })
    expect(outcomeFromCryptoBalance('a', undefined)).toEqual({ id: 'a', total: null, reason: null })
  })
})
