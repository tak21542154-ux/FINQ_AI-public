/**
 * 되돌리기 뒤 «되돌리기 전 숫자» 를 거두는 규약 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′).
 */
import { describe, it, expect } from 'vitest'
import { clearedMockResetStale, mockResetClearsStale } from './mockResetStale'
import type { TradingInstance } from '../types'

function inst(over: Partial<TradingInstance> = {}): TradingInstance {
  return {
    id: 'inst_1',
    backendId: 1,
    name: '모의 계좌',
    brokerType: 'mock',
    brokerName: '모의투자',
    assetClass: 'stock',
    accountNo: '0001',
    isMock: true,
    status: 'stopped',
    totalAsset: 7_320_000,
    todayProfit: -120_000,
    todayProfitRate: -1.61,
    runningStrategies: 0,
    assetSynced: true,
    pnlSynced: true,
    createdAt: '2026-09-01T00:00:00.000Z',
    ...over,
  } as TradingInstance
}

describe('언제 거두는가', () => {
  it('서버가 되돌렸다고 답한 회 — 거둔다', () => {
    expect(mockResetClearsStale({ kind: 'answered', reset: true })).toBe(true)
  })

  it('서버가 «안 되돌렸다» 고 답한 회 — 한 글자도 안 바꾼다', () => {
    // 계좌가 그대로라는 뜻이다. 그 숫자는 여전히 사실이므로 지우면 거짓말이 된다.
    expect(mockResetClearsStale({ kind: 'answered', reset: false })).toBe(false)
  })

  it('되돌아갔는지 모르는 회 — 거둔다', () => {
    expect(mockResetClearsStale({ kind: 'thrown', known: false })).toBe(true)
  })

  it('서버가 사유를 준 회(분명한 실패) — 한 글자도 안 바꾼다', () => {
    expect(mockResetClearsStale({ kind: 'thrown', known: true })).toBe(false)
  })
})

describe('무엇을 거두는가', () => {
  it('되돌린 줄의 평가금액·오늘손익이 «못 받았다» 로 돌아간다', () => {
    const out = clearedMockResetStale([inst()], 'inst_1')
    expect(out[0].totalAsset).toBe(0)
    expect(out[0].todayProfit).toBe(0)
    expect(out[0].todayProfitRate).toBe(0)
    expect(out[0].assetSynced).toBeUndefined()
    expect(out[0].pnlSynced).toBeUndefined()
  })

  it('★숫자를 짓지 않는다★ — 10,000,000 을 적지 않는다', () => {
    // 백엔드가 되돌리는 잔고지만 이 화면이 «잰» 값이 아니다(§178).
    const out = clearedMockResetStale([inst()], 'inst_1')
    expect(out[0].totalAsset).not.toBe(10_000_000)
  })

  it('그 줄의 나머지 사실은 보존한다', () => {
    const out = clearedMockResetStale([inst()], 'inst_1')
    expect(out[0].backendId).toBe(1)
    expect(out[0].name).toBe('모의 계좌')
    expect(out[0].accountNo).toBe('0001')
    expect(out[0].status).toBe('stopped')
    expect(out[0].isMock).toBe(true)
  })

  it('다른 계좌는 손대지 않는다', () => {
    const other = inst({ id: 'inst_2', backendId: 2, totalAsset: 5_000_000 })
    const out = clearedMockResetStale([inst(), other], 'inst_1')
    expect(out[1]).toBe(other)
    expect(out[1].totalAsset).toBe(5_000_000)
  })

  it('거래소 연결 상태는 안 건드린다 — 잔고가 아니라 «이을 수 있는가» 다', () => {
    const out = clearedMockResetStale(
      [inst({ coinConnected: false, coinBalanceReason: 'mock_adapter' })],
      'inst_1',
    )
    expect(out[0].coinConnected).toBe(false)
    expect(out[0].coinBalanceReason).toBe('mock_adapter')
  })
})

describe('헛돌지 않는다', () => {
  it('목록에 없는 id 면 받은 배열 그대로 돌려준다', () => {
    const list = [inst()]
    expect(clearedMockResetStale(list, 'inst_없음')).toBe(list)
  })

  it('이미 «못 받았다» 인 줄이면 받은 배열 그대로 돌려준다', () => {
    const list = [inst({
      totalAsset: 0, todayProfit: 0, todayProfitRate: 0,
      assetSynced: undefined, pnlSynced: undefined,
    })]
    expect(clearedMockResetStale(list, 'inst_1')).toBe(list)
  })

  it('받은 배열을 제자리에서 고치지 않는다', () => {
    const list = [inst()]
    const before = list[0]
    clearedMockResetStale(list, 'inst_1')
    expect(list[0]).toBe(before)
    expect(list[0].totalAsset).toBe(7_320_000)
  })
})
