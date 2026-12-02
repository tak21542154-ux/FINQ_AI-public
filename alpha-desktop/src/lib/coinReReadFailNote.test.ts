import { describe, it, expect } from 'vitest'
import {
  coinReReadFailNote, COIN_REREAD_FAIL_HEAD, COIN_REREAD_NO_REASON_TAIL,
} from './coinReReadFailNote'
import { COIN_SAID_LABEL } from './serverErrorReason'

describe('coinReReadFailNote', () => {
  it('아무도 사유를 안 준 회는 원인을 단정하지 않는다', () => {
    const got = coinReReadFailNote([null, undefined, '  '])
    expect(got).toBe(`${COIN_REREAD_FAIL_HEAD} — ${COIN_REREAD_NO_REASON_TAIL}`)
    // ★종전 문장(API 키 단정)이 되살아나지 않는지 본다★
    expect(got).not.toContain('API 키')
  })

  it('거래소가 말한 원문이 있으면 그것을 적는다(예외 이름은 뗀다)', () => {
    expect(coinReReadFailNote(['error: RuntimeError: Invalid API key']))
      .toBe(`${COIN_REREAD_FAIL_HEAD} — ${COIN_SAID_LABEL}Invalid API key`)
  })

  it('우리 서버의 갈래 이름은 라벨 없이 그대로 적는다', () => {
    expect(coinReReadFailNote(['unreadable_balance']))
      .toBe(`${COIN_REREAD_FAIL_HEAD} — unreadable_balance`)
  })

  it('같은 사유가 여러 계좌에서 와도 한 번만 적는다', () => {
    expect(coinReReadFailNote(['unreadable_balance', 'unreadable_balance']))
      .toBe(`${COIN_REREAD_FAIL_HEAD} — unreadable_balance`)
  })

  it('서로 다른 사유는 둘 다 적는다', () => {
    expect(coinReReadFailNote(['error: RuntimeError: IP not allowed', 'unreadable_balance']))
      .toBe(`${COIN_REREAD_FAIL_HEAD} — ${COIN_SAID_LABEL}IP not allowed · unreadable_balance`)
  })

  it('원문 없는 예외 이름뿐인 사유는 꺼낼 것이 없어 «모른다» 로 간다', () => {
    expect(coinReReadFailNote(['error: TimeoutError']))
      .toBe(`${COIN_REREAD_FAIL_HEAD} — ${COIN_REREAD_NO_REASON_TAIL}`)
  })

  it('계좌가 0건이어도 문장이 깨지지 않는다', () => {
    expect(coinReReadFailNote([])).toContain(COIN_REREAD_FAIL_HEAD)
  })
})
