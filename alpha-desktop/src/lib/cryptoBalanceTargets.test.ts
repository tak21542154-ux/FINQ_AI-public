import { describe, it, expect } from 'vitest'
import { cryptoBalanceTargets, hasCryptoBalanceRoute } from './cryptoBalanceTargets'

const inst = (
  backendId: number | null,
  brokerType: string,
  assetClass?: 'stock' | 'crypto' | 'spot' | 'futures' | 'us_stock',
) => ({ backendId, brokerType, assetClass })

describe('hasCryptoBalanceRoute', () => {
  it('국내 거래소(crypto) 는 종전대로 대상이다', () => {
    expect(hasCryptoBalanceRoute('crypto')).toBe(true)
  })

  it('글로벌 거래소(spot·futures) 도 대상이다 — 백엔드 라우트가 셋을 받는다(조각 ㋿¹⁸⁸)', () => {
    expect(hasCryptoBalanceRoute('spot')).toBe(true)
    expect(hasCryptoBalanceRoute('futures')).toBe(true)
  })

  it('주식은 잔고 소스가 달라 대상이 아니다 — 물으면 400 이 뻔하다', () => {
    expect(hasCryptoBalanceRoute('stock')).toBe(false)
    expect(hasCryptoBalanceRoute('us_stock')).toBe(false)
    expect(hasCryptoBalanceRoute(undefined)).toBe(false)
  })
})

describe('cryptoBalanceTargets', () => {
  it('★이 회차가 고친 것★ 글로벌 거래소 계좌가 목록에서 빠지지 않는다', () => {
    const rows = [
      inst(1, 'upbit', 'crypto'),
      inst(2, 'binance', 'futures'),
      inst(3, 'binance_spot', 'spot'),
      inst(4, 'kiwoom', 'stock'),
    ]
    expect(cryptoBalanceTargets(rows).map((r) => r.backendId)).toEqual([1, 2, 3])
  })

  it('backendId 가 없으면 부를 경로가 없다 — 로컬 전용 인스턴스는 뺀다', () => {
    expect(cryptoBalanceTargets([inst(null, 'binance', 'futures')])).toEqual([])
  })

  it('assetClass 가 비어 있으면 브로커에서 추론한다 — 옛 행이 조용히 빠지지 않는다', () => {
    const rows = [inst(7, 'bybit'), inst(8, 'kucoin'), inst(9, 'kiwoom')]
    expect(cryptoBalanceTargets(rows).map((r) => r.backendId)).toEqual([7, 8])
  })

  it('원본 배열을 건드리지 않고 순서를 지킨다 — 표·탭줄이 같은 차례로 읽는다', () => {
    const rows = [inst(5, 'okx', 'futures'), inst(6, 'coinone', 'crypto')]
    const out = cryptoBalanceTargets(rows)
    expect(out).not.toBe(rows)
    expect(out.map((r) => r.backendId)).toEqual([5, 6])
  })
})
