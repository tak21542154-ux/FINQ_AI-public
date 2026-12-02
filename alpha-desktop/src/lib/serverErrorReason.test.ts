import { describe, it, expect } from 'vitest'
import { serverErrorSaid, customerReasonTail } from './serverErrorReason'

const LABEL = '거래소가 알려 온 사유: '

describe('serverErrorSaid — 예외 이름을 지우고 말한 것만 꺼낸다', () => {
  it('`error: <예외이름>: <원문>` 에서 원문만 꺼낸다', () => {
    expect(serverErrorSaid('error: RuntimeError: EGW00123 기간이 만료된 token 입니다'))
      .toBe('EGW00123 기간이 만료된 token 입니다')
  })

  it('원문에 콜론이 더 있어도 첫 콜론에서만 자른다 — 뒤는 그대로 전한다', () => {
    expect(serverErrorSaid('error: HTTPError: 400: error_code=40300 IP not allowed'))
      .toBe('400: error_code=40300 IP not allowed')
  })

  it('예외 이름만 온 회는 꺼낼 것이 없다 — 지어내지 않는다(§178)', () => {
    expect(serverErrorSaid('error: TimeoutError')).toBe('')
  })

  it('`error:` 꼴이 아니면 손대지 않는다', () => {
    expect(serverErrorSaid('unreadable_balance')).toBe('')
    expect(serverErrorSaid('no_keys')).toBe('')
    expect(serverErrorSaid(null)).toBe('')
    expect(serverErrorSaid(undefined)).toBe('')
    expect(serverErrorSaid('   ')).toBe('')
  })

  it('폰과 같은 꼴로 읽는다 — `alpha-mobile` 의 balanceRejectedSaid 와 같은 답', () => {
    // 폰 시험(`stockConnectCheck.test.ts`)이 쓰는 그 문자열이다.
    expect(serverErrorSaid('error: RuntimeError: error_code=40300')).toBe('error_code=40300')
  })
})

describe('customerReasonTail — 사유 자리에 찍어도 되는 것', () => {
  it('원문이 있으면 라벨을 세워 돌려준다', () => {
    expect(customerReasonTail('error: RuntimeError: 호출 한도 초과', LABEL))
      .toBe(`${LABEL}호출 한도 초과`)
  })

  it('원문이 없으면 null — 사유 자리를 통째로 뺀다', () => {
    expect(customerReasonTail('error: TimeoutError', LABEL)).toBeNull()
  })

  it('우리 서버의 갈래 이름에는 라벨을 안 붙인다 — 거래소가 한 말이 아니다', () => {
    expect(customerReasonTail('unreadable_balance', LABEL)).toBe('unreadable_balance')
  })

  it('빈 사유는 null', () => {
    expect(customerReasonTail(null, LABEL)).toBeNull()
    expect(customerReasonTail('', LABEL)).toBeNull()
    expect(customerReasonTail('  ', LABEL)).toBeNull()
  })
})
