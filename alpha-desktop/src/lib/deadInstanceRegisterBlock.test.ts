// @vitest-environment node
// ↑ 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { deadInstanceBlockLine, deadInstanceRegisterBlock } from './deadInstanceRegisterBlock'
import { deadInstanceNotice, DEAD_INSTANCE_MARK } from './deadInstanceNotice'
import { strategySubmitGate } from './strategySubmitGate'

describe('deadInstanceRegisterBlock — 막을 것이 없으면 아무 말도 하지 않는다', () => {
  it('붙을 수 있는 증권사는 null', () => {
    for (const id of ['kiwoom', 'ls', 'kis', 'upbit', 'bithumb', 'binance', 'alpaca']) {
      expect(deadInstanceRegisterBlock({ brokerType: id })).toBeNull()
    }
  })

  it('모르는 broker_type 도 null — 근거 없이 막지 않는다 (§178)', () => {
    expect(deadInstanceRegisterBlock({ brokerType: 'someday_bank' })).toBeNull()
    expect(deadInstanceRegisterBlock({ brokerType: '' })).toBeNull()
    expect(deadInstanceRegisterBlock(null)).toBeNull()
    expect(deadInstanceRegisterBlock(undefined)).toBeNull()
  })
})

describe('deadInstanceRegisterBlock — 붙을 수 없는 계좌는 사유를 낸다', () => {
  // 어댑터 0건(유안타·KB) · 거래소(nxt) · 해외주식(IBKR·Schwab·TD) · OCX 키움 전용
  const DEAD = ['yuanta', 'kb', 'nxt', 'ibkr', 'schwab', 'tdameritrade', 'samsung']

  it('여섯 갈래 전부 한 줄을 낸다', () => {
    for (const id of DEAD) {
      const line = deadInstanceRegisterBlock({ brokerType: id })
      expect(line, id).toBeTruthy()
      expect(line!.startsWith(DEAD_INSTANCE_MARK), id).toBe(true)
      expect(line, id).toContain('이 계좌로는 주문이 나가지 않습니다')
    }
  })

  it('사유는 `deadInstanceNotice` 가 그 갈래에 적은 그대로다 — 여기서 새로 짓지 않는다', () => {
    for (const id of DEAD) {
      const dead = deadInstanceNotice({ brokerType: id })!
      expect(deadInstanceRegisterBlock({ brokerType: id })).toBe(deadInstanceBlockLine(dead))
      expect(deadInstanceRegisterBlock({ brokerType: id })).toContain(dead.text)
    }
  })

  it('계좌 이름이 있으면 문장 앞에 그 이름이 선다', () => {
    expect(deadInstanceRegisterBlock({ brokerType: 'kb', brokerName: '내가 붙인 이름' }))
      .toContain('내가 붙인 이름 는 ')
  })
})

describe('버튼 위 사유와 토스트가 «같은 한 벌» 인가', () => {
  it('`strategySubmitGate` 의 사유는 이 한 줄로 시작한다 (문구 사본 0)', () => {
    for (const id of ['yuanta', 'nxt', 'ibkr']) {
      const dead = deadInstanceNotice({ brokerType: id })!
      const gate = strategySubmitGate({
        loggedIn: true, hasAccount: true, submitting: false, deadNotice: dead,
      })
      expect(gate.disabled).toBe(true)
      expect(gate.reason!.startsWith(deadInstanceRegisterBlock({ brokerType: id })!), id).toBe(true)
      // 막기만 하지 않는다 — 다른 계좌를 고르면 된다는 길까지 적는다.
      expect(gate.reason).toContain('상단 탭줄에서 다른 계좌를 고르시면')
    }
  })

  it('막을 것이 없으면 게이트도 사유를 내지 않는다', () => {
    const gate = strategySubmitGate({
      loggedIn: true, hasAccount: true, submitting: false, deadNotice: null,
    })
    expect(gate).toEqual({ disabled: false, reason: null })
  })
})
