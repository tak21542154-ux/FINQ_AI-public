import { describe, it, expect } from 'vitest'
import { priceAlertScope } from './priceAlertScope'

// 「보유 종목 가격 변동 알림」이 어느 계좌의 보유로 낸 말인지 밝히는 규칙.
// ★핵심은 «모르면 한 글자도 안 바꾼다» 다★ 옛 브리지는 서버 종류·계좌 목록을 안 싣는다.

describe('priceAlertScope', () => {
  it('★모르면 아무 말도 하지 않는다★ 서버 종류도 계좌 목록도 모르면 종전 문구 그대로다', () => {
    const s = priceAlertScope(null, null, null)
    expect(s.titlePrefix).toBe('')
    expect(s.basisLines).toEqual([])
  })

  it('실서버 + 계좌가 하나뿐이면 덧붙일 말이 없다', () => {
    const s = priceAlertScope('real', ['1234567890'], '1234567890')
    expect(s.titlePrefix).toBe('')
    expect(s.basisLines).toEqual([])
  })

  it('★모의투자 서버 로그인은 제목에 먼저 밝힌다★ 텔레그램 목록에는 제목만 뜬다', () => {
    const s = priceAlertScope('mock', null, null)
    expect(s.titlePrefix).toContain('키움 모의투자')
    expect(s.basisLines).toHaveLength(1)
    expect(s.basisLines[0]).toContain('실제 돈이 들어간 보유가 아닙니다')
  })

  it('★모의를 실계좌라고 부르지 않는다★', () => {
    const s = priceAlertScope('mock', null, null)
    expect(`${s.titlePrefix}${s.basisLines.join(' ')}`).not.toContain('실계좌')
  })

  it('키움 계좌가 둘 이상이면 이 손익이 한 계좌 몫임을 계좌번호와 함께 적는다', () => {
    const s = priceAlertScope('real', ['1234567890', '9876543210'], '1234567890')
    expect(s.titlePrefix).toBe('')
    expect(s.basisLines).toHaveLength(1)
    expect(s.basisLines[0]).toContain('1234567890')
    expect(s.basisLines[0]).toContain('키움 계좌가 2개')
    expect(s.basisLines[0]).toContain('나머지 1개')
  })

  it('★없는 값을 합쳐 말하지 않는다★ 나머지 계좌 보유는 읽은 적이 없다', () => {
    const s = priceAlertScope('real', ['1234567890', '9876543210'], '1234567890')
    expect(s.basisLines[0]).toContain('이 손익에는 실리지 않습니다')
    expect(s.basisLines[0]).not.toContain('합치면')
  })

  it('★같은 계좌를 둘로 세지 않는다★ 하이픈 표기가 섞여도 한 계좌다', () => {
    const s = priceAlertScope('real', ['1234567890', '12-3456789-0'], '1234567890')
    expect(s.basisLines).toEqual([])
  })

  it('★로그인 계좌번호를 모르면 침묵한다★ 「하나뿐」과 「못 읽었다」는 다른 말이다', () => {
    const s = priceAlertScope('real', ['1234567890', '9876543210'], null)
    expect(s.basisLines).toEqual([])
  })

  it('계좌 목록을 못 읽은 회에도 침묵한다', () => {
    const s = priceAlertScope('real', null, '1234567890')
    expect(s.basisLines).toEqual([])
  })

  it('모의투자 + 계좌 여럿이면 두 줄 다 적는다 — 서로 다른 사실이다', () => {
    const s = priceAlertScope('mock', ['1234567890', '9876543210'], '1234567890')
    expect(s.titlePrefix).toContain('키움 모의투자')
    expect(s.basisLines).toHaveLength(2)
    expect(s.basisLines[0]).toContain('모의투자')
    expect(s.basisLines[1]).toContain('나머지 1개')
  })

  it('★「지금」이라 말한다★ 알림은 브리지가 방금 답한 회에만 나간다(stale 갈래가 없다)', () => {
    const s = priceAlertScope('real', ['1234567890', '9876543210'], '1234567890')
    expect(s.basisLines[0]).toContain('로그인해 있는')
    expect(s.basisLines[0]).not.toContain('마지막으로')
  })
})
