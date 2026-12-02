/**
 * ᵈʳᵛ-a²ᵃ — 조건검색 간편등록이 «주문이 안 나가는 계좌» 를 고르지 않는다.
 *
 * ★시험이 재는 것은 «문구» 가 아니라 «주장» 이다★ 어느 계좌가 골라지는가, 그리고
 * 고를 것이 없을 때 화면이 「그 시장 계좌가 없다」 는 거짓을 말하지 않는가.
 */
import { describe, it, expect } from 'vitest'
import { pickLiveRegisterTarget } from './liveRegisterTarget'
import { registerTargetView } from './registerTargetView'

// 살아 있는 국내주식 증권사(`brokerSupport.selectable === true`)
const KIWOOM = { id: 'a', brokerType: 'kiwoom', brokerName: '키움증권' }
const HANTU = { id: 'b', brokerType: 'hantu', brokerName: '한국투자증권' }
// 주문이 한 건도 안 나가는 갈래들 — 판정은 `deadInstanceNotice` 한 벌이 한다.
const YUANTA = { id: 'c', brokerType: 'yuanta', brokerName: '유안타증권' }
const DAISHIN = { id: 'd', brokerType: 'daishin', brokerName: '대신증권' }

describe('pickLiveRegisterTarget — 고를 때부터 죽은 계좌를 건너뛴다', () => {
  it('활성 계좌가 살아 있으면 그대로 고른다 (예전과 한 글자도 다르지 않다)', () => {
    const v = pickLiveRegisterTarget({ candidates: [KIWOOM, HANTU], active: HANTU })
    expect(v.target?.id).toBe('b')
    expect(v.deadLine).toBeNull()
  })

  it('★활성 계좌로는 주문이 안 나가면 살아 있는 계좌로 보낸다 (막지 않는다)★', () => {
    const v = pickLiveRegisterTarget({ candidates: [YUANTA, KIWOOM], active: YUANTA })
    expect(v.target?.id).toBe('a')
    expect(v.deadLine).toBeNull()
  })

  it('활성 계좌가 후보에 없으면 살아 있는 첫 후보를 고른다', () => {
    const v = pickLiveRegisterTarget({ candidates: [DAISHIN, HANTU], active: null })
    expect(v.target?.id).toBe('b')
  })

  it('★후보가 전부 죽었으면 등록을 막고 왜인지를 준다★', () => {
    const v = pickLiveRegisterTarget({ candidates: [YUANTA, DAISHIN], active: YUANTA })
    expect(v.target).toBeNull()
    // 문장은 `deadInstanceRegisterBlock` 한 벌에서 온다 — 여기서 새로 쓰지 않는다.
    expect(v.deadLine).toContain('이 계좌로는 주문이 나가지 않습니다')
    // 고객이 지금 보고 있는 그 계좌의 이름으로 말한다.
    expect(v.deadLine).toContain('유안타')
  })

  it('후보가 애초에 0건이면 이 함수는 아무 말도 하지 않는다 (§178)', () => {
    const v = pickLiveRegisterTarget({ candidates: [], active: KIWOOM })
    expect(v.target).toBeNull()
    expect(v.deadLine).toBeNull()
  })

  it('모르는 증권사는 «죽었다» 고 단정하지 않는다 (§178)', () => {
    const unknown = { id: 'z', brokerType: 'some_new_broker', brokerName: '새증권' }
    const v = pickLiveRegisterTarget({ candidates: [unknown], active: unknown })
    expect(v.target?.id).toBe('z')
    expect(v.deadLine).toBeNull()
  })
})

describe('registerTargetView — 죽은 계좌뿐일 때 «없다·추가하세요» 라고 거짓말하지 않는다', () => {
  const base = {
    authed: true,
    hasTarget: false,
    totalCount: 1,
    linkedCount: 1,
    loaded: true,
    itemName: '삼성전자',
    marketLabel: '국내주식',
  }

  it('★그 시장 계좌를 걸어 뒀는데 주문이 안 나가는 것이면 그 사실을 말한다★', () => {
    const { deadLine } = pickLiveRegisterTarget({ candidates: [YUANTA], active: YUANTA })
    const v = registerTargetView({ ...base, deadLine })
    expect(v.kind).toBe('dead')
    expect(v.text).toContain('이 계좌로는 주문이 나가지 않습니다')
    // 있는 계좌를 두고 「연결되어 있지 않아 등록할 수 없습니다 · 추가하세요」 는 거짓이다.
    expect(v.text).not.toContain('연결되어 있지 않아')
    expect(v.text).not.toContain('추가하세요')
  })

  it('`deadLine` 이 없으면 예전과 한 글자도 다르지 않다', () => {
    const before = registerTargetView(base)
    const after = registerTargetView({ ...base, deadLine: null })
    expect(after).toEqual(before)
    expect(after.kind).toBe('mismatch')
  })

  it('로그인부터 안 돼 있으면 죽은 계좌 이야기보다 그것이 먼저다', () => {
    const { deadLine } = pickLiveRegisterTarget({ candidates: [YUANTA], active: YUANTA })
    const v = registerTargetView({ ...base, authed: false, deadLine })
    expect(v.kind).toBe('unauthed')
  })

  it('담을 계좌를 찾았으면 죽은 계좌 이야기를 꺼내지 않는다', () => {
    const v = registerTargetView({ ...base, hasTarget: true, deadLine: '⛔ …' })
    expect(v.kind).toBe('ready')
    expect(v.text).toBe('')
  })
})
