/**
 * 조각 ㋿¹²⁴ — 브리지 계좌번호를 인스턴스에 채울지 판정하는 규칙.
 * 채우는 쪽보다 **안 채우는 쪽**을 더 촘촘히 못박는다 — 틀린 계좌번호가 주문 확인 창에
 * 찍히는 것이 비워 두는 것보다 나쁘다(§178).
 */
import { describe, it, expect } from 'vitest'
import { pickAccountStampTarget } from './bridgeAccountStamp'

const inst = (id: string, brokerType: string, accountNo = '') => ({ id, brokerType, accountNo })

describe('pickAccountStampTarget', () => {
  it('키움 인스턴스가 하나이고 계좌번호가 비어 있으면 그 인스턴스를 고른다', () => {
    const list = [inst('a', 'kiwoom'), inst('b', 'upbit')]
    expect(pickAccountStampTarget(list, '8012345611')?.id).toBe('a')
  })

  it('하이픈이 섞인 원문도 계좌번호로 인정한다', () => {
    expect(pickAccountStampTarget([inst('a', 'kiwoom')], '80123456-11')?.id).toBe('a')
  })

  it('브리지가 번호를 안 실었으면 안 채운다', () => {
    expect(pickAccountStampTarget([inst('a', 'kiwoom')], null)).toBeNull()
    expect(pickAccountStampTarget([inst('a', 'kiwoom')], '')).toBeNull()
  })

  it('숫자 6자리 미만은 계좌번호로 보지 않는다 — 아무 값이나 계좌번호가 되면 안 된다', () => {
    expect(pickAccountStampTarget([inst('a', 'kiwoom')], '-')).toBeNull()
    expect(pickAccountStampTarget([inst('a', 'kiwoom')], '12345')).toBeNull()
  })

  it('키움 인스턴스가 둘이면 어느 쪽인지 모르므로 안 채운다(실계좌+모의계좌)', () => {
    const list = [inst('a', 'kiwoom'), inst('b', 'kiwoom')]
    expect(pickAccountStampTarget(list, '8012345611')).toBeNull()
  })

  it('키움 인스턴스가 없으면 붙일 곳이 없다', () => {
    expect(pickAccountStampTarget([inst('a', 'upbit')], '8012345611')).toBeNull()
  })

  it('이미 계좌번호가 적혀 있으면 덮지 않는다 — 다른 번호여도 마찬가지다', () => {
    expect(pickAccountStampTarget([inst('a', 'kiwoom', '8012345611')], '8012345611')).toBeNull()
    expect(pickAccountStampTarget([inst('a', 'kiwoom', '9099999999')], '8012345611')).toBeNull()
  })

  it('그 번호를 이미 다른 인스턴스가 들고 있으면 안 채운다 — 같은 계좌가 두 줄에 찍힌다', () => {
    const list = [inst('a', 'kiwoom'), inst('b', 'korea', '80123456-11')]
    expect(pickAccountStampTarget(list, '8012345611')).toBeNull()
  })

  it('빈 계좌번호끼리는 "이미 들고 있다" 로 판정되지 않는다', () => {
    const list = [inst('a', 'kiwoom'), inst('b', 'korea', ''), inst('c', 'binance', '-')]
    expect(pickAccountStampTarget(list, '8012345611')?.id).toBe('a')
  })
})
