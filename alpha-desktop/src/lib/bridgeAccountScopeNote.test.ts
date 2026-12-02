import { describe, it, expect } from 'vitest'
import { bridgeAccountScopeNote, bridgeOrderAccountScopeNote, bridgeAdviceAccountScopeNote } from './bridgeAccountScopeNote'

const ACCTS = ['8012345611', '8099999911']
const CUR = '8012345611'

describe('bridgeAccountScopeNote — 잔고 표가 키움 계좌 하나 몫이라는 것을 말한다', () => {
  it('안 본 계좌가 있으면 보유가 있을 때 그 사실을 적는다', () => {
    const n = bridgeAccountScopeNote(ACCTS, CUR, 3, false)!
    expect(n).not.toBeNull()
    expect(n.empty).toBe(false)
    expect(n.text).toContain('8012345611')
    expect(n.text).toContain('1개')     // 나머지 계좌 수
    expect(n.text).toContain('2개')     // 전체 계좌 수
  })

  it('보유 0 회는 「없다」가 아니라 「이 계좌에 없다」로 갈라 적는다', () => {
    const n = bridgeAccountScopeNote(ACCTS, CUR, 0, false)!
    expect(n.empty).toBe(true)
    expect(n.text).toContain('보유가 없다는 뜻')
    expect(n.text).toContain('나머지 1개')
  })

  it('모르면 아무 말도 하지 않는다 — 목록이 null 이면 null', () => {
    expect(bridgeAccountScopeNote(null, CUR, 3, false)).toBeNull()
  })

  it('모르면 아무 말도 하지 않는다 — 로그인 계좌번호를 모르면 null', () => {
    expect(bridgeAccountScopeNote(ACCTS, null, 3, false)).toBeNull()
  })

  it('계좌가 하나뿐이면 말하지 않는다', () => {
    expect(bridgeAccountScopeNote([CUR], CUR, 3, false)).toBeNull()
    expect(bridgeAccountScopeNote([], CUR, 0, false)).toBeNull()
  })

  it('같은 계좌가 하이픈 표기로 또 실려도 둘로 세지 않는다', () => {
    expect(bridgeAccountScopeNote(['80123456-11', CUR], CUR, 2, false)).toBeNull()
  })

  it('끊긴 회는 「지금」이라 단언하지 않는다', () => {
    const live = bridgeAccountScopeNote(ACCTS, CUR, 3, false)!
    const lost = bridgeAccountScopeNote(ACCTS, CUR, 3, true)!
    expect(live.text).not.toContain('마지막으로')
    expect(lost.text).toContain('마지막으로')
  })

  it('계좌번호를 못 읽어도 계좌 수는 말할 수 있다(번호 자리만 빠진다)', () => {
    // 목록에는 있고 현재 계좌번호가 목록의 원문과 표기만 다른 경우
    const n = bridgeAccountScopeNote(ACCTS, ' 8012345611 ', 1, false)!
    expect(n.text).toContain('8012345611')
  })

  it('보유 유무에 따라 문구가 실제로 다르다', () => {
    const has = bridgeAccountScopeNote(ACCTS, CUR, 3, false)!
    const none = bridgeAccountScopeNote(ACCTS, CUR, 0, false)!
    expect(has.text).not.toBe(none.text)
  })

  it('어느 회에도 「전부」라고 넓혀 말하지 않는다', () => {
    for (const c of [0, 3]) {
      for (const stale of [false, true]) {
        expect(bridgeAccountScopeNote(ACCTS, CUR, c, stale)!.text).not.toContain('전부')
      }
    }
  })
})

describe('bridgeOrderAccountScopeNote — 체결·미체결 표도 키움 계좌 하나 몫이다', () => {
  it('체결이 떠 있을 때도 어느 계좌 것인지 말한다', () => {
    const n = bridgeOrderAccountScopeNote(ACCTS, CUR, 'filled', 'ready', false)!
    expect(n).not.toBeNull()
    expect(n.empty).toBe(false)
    expect(n.text).toContain('8012345611')
    expect(n.text).toContain('2개')   // 전체 계좌 수
    expect(n.text).toContain('1개')   // 나머지 계좌 수
  })

  it('체결 0건 회는 「없다」가 아니라 「이 계좌에 없다」로 갈라 적는다', () => {
    const n = bridgeOrderAccountScopeNote(ACCTS, CUR, 'filled', 'empty', false)!
    expect(n.empty).toBe(true)
    expect(n.text).toContain('당일 체결이 없다는 뜻')
    expect(n.text).toContain('나머지 1개')
  })

  it('미체결 0건 회는 다시 내면 이중주문이 된다는 것을 같이 말한다', () => {
    const n = bridgeOrderAccountScopeNote(ACCTS, CUR, 'pending', 'empty', false)!
    expect(n.empty).toBe(true)
    expect(n.text).toContain('미체결이 없다는 뜻')
    expect(n.text).toContain('이중주문')
  })

  it('미체결이 떠 있는 회는 다른 계좌 주문을 여기서 물릴 수 없다는 것을 말한다', () => {
    const n = bridgeOrderAccountScopeNote(ACCTS, CUR, 'pending', 'ready', false)!
    expect(n.empty).toBe(false)
    expect(n.text).toContain('취소·정정할 수 없습니다')
  })

  it('장부를 아예 못 읽은 회는 범위를 말하지 않는다 — 잰 것이 없다', () => {
    expect(bridgeOrderAccountScopeNote(ACCTS, CUR, 'filled', 'unloaded', false)).toBeNull()
    expect(bridgeOrderAccountScopeNote(ACCTS, CUR, 'pending', 'unloaded', false)).toBeNull()
  })

  it('모르면 아무 말도 하지 않는다 — 목록이 null 이거나 로그인 계좌번호를 모르면 null', () => {
    expect(bridgeOrderAccountScopeNote(null, CUR, 'filled', 'ready', false)).toBeNull()
    expect(bridgeOrderAccountScopeNote(ACCTS, null, 'pending', 'empty', false)).toBeNull()
  })

  it('계좌가 하나뿐이면 말하지 않는다(하이픈 표기 중복도 하나로 센다)', () => {
    expect(bridgeOrderAccountScopeNote([CUR], CUR, 'filled', 'ready', false)).toBeNull()
    expect(bridgeOrderAccountScopeNote(['80123456-11', CUR], CUR, 'pending', 'ready', false)).toBeNull()
  })

  it('끊긴 회는 「지금 로그인해 있다」고 단언하지 않는다', () => {
    for (const t of ['filled', 'pending'] as const) {
      for (const k of ['ready', 'empty'] as const) {
        const live = bridgeOrderAccountScopeNote(ACCTS, CUR, t, k, false)!
        const lost = bridgeOrderAccountScopeNote(ACCTS, CUR, t, k, true)!
        expect(live.text).not.toContain('마지막으로')
        expect(lost.text).toContain('마지막으로')
      }
    }
  })

  it('표마다·회마다 문구가 실제로 다르다 — 한 문장을 돌려 쓰지 않는다', () => {
    const texts = new Set<string>()
    for (const t of ['filled', 'pending'] as const) {
      for (const k of ['ready', 'empty'] as const) {
        texts.add(bridgeOrderAccountScopeNote(ACCTS, CUR, t, k, false)!.text)
      }
    }
    expect(texts.size).toBe(4)
    // 잔고 문구를 그대로 재활용하지도 않았다.
    texts.add(bridgeAccountScopeNote(ACCTS, CUR, 3, false)!.text)
    texts.add(bridgeAccountScopeNote(ACCTS, CUR, 0, false)!.text)
    expect(texts.size).toBe(6)
  })

  it('「전부」라고 넓혀 말하지 않는다 — 브리지 장부 밖(해외·코인)은 이 줄의 범위가 아니다', () => {
    for (const t of ['filled', 'pending'] as const) {
      for (const k of ['ready', 'empty'] as const) {
        const n = bridgeOrderAccountScopeNote(ACCTS, CUR, t, k, false)!
        expect(n.text).not.toContain('전부')
        expect(n.text).not.toContain('모든 주문')
      }
    }
  })

  it('없는 방법을 권하지 않는다 — 다른 계좌를 보는 길은 그 계좌로 로그인하는 것뿐이다', () => {
    for (const t of ['filled', 'pending'] as const) {
      for (const k of ['ready', 'empty'] as const) {
        expect(bridgeOrderAccountScopeNote(ACCTS, CUR, t, k, false)!.text).toContain('로그인')
      }
    }
  })
})

describe('bridgeAdviceAccountScopeNote — AI 조언 카드의 판정이 키움 계좌 하나 몫이라는 것을 말한다', () => {
  it('안 본 계좌가 있고 종목이 판정에 실렸으면 계좌 수와 종목 수를 적는다', () => {
    const t = bridgeAdviceAccountScopeNote(ACCTS, CUR, 12, false)!
    expect(t).not.toBeNull()
    expect(t).toContain('8012345611')
    expect(t).toContain('12개')   // 이 판정에 실린 종목 수
    expect(t).toContain('2개')    // 전체 키움 계좌 수
    expect(t).toContain('1개')    // 안 본 계좌 수
  })

  it('종목이 이 판정에 안 실린 회에는 아무 말도 하지 않는다 — 잰 것이 없다(§178)', () => {
    expect(bridgeAdviceAccountScopeNote(ACCTS, CUR, 0, false)).toBeNull()
    expect(bridgeAdviceAccountScopeNote(ACCTS, CUR, -1, false)).toBeNull()
    expect(bridgeAdviceAccountScopeNote(ACCTS, CUR, NaN, false)).toBeNull()
  })

  it('계좌 목록을 못 읽었거나 계좌가 하나뿐이면 한 글자도 안 말한다', () => {
    expect(bridgeAdviceAccountScopeNote(null, CUR, 5, false)).toBeNull()
    expect(bridgeAdviceAccountScopeNote([], CUR, 5, false)).toBeNull()
    expect(bridgeAdviceAccountScopeNote([CUR], CUR, 5, false)).toBeNull()
    // 로그인 계좌번호를 모르면 어느 것이 «본 계좌» 인지 못 가른다 → 침묵.
    expect(bridgeAdviceAccountScopeNote(ACCTS, null, 5, false)).toBeNull()
  })

  it('같은 계좌를 표기만 달리해 두 번 세지 않는다', () => {
    expect(bridgeAdviceAccountScopeNote(['8012345611', '8012345-611'], CUR, 5, false)).toBeNull()
  })

  it('끊긴 회는 「지금」이라 단언하지 않는다', () => {
    expect(bridgeAdviceAccountScopeNote(ACCTS, CUR, 5, false)).not.toContain('마지막으로')
    expect(bridgeAdviceAccountScopeNote(ACCTS, CUR, 5, true)).toContain('마지막으로')
  })

  it('분산·집중 어느 쪽이라고 방향을 정해 말하지 않는다 — 못 본 계좌가 어느 쪽인지 모른다', () => {
    const t = bridgeAdviceAccountScopeNote(ACCTS, CUR, 5, false)!
    expect(t).toContain('달라질 수 있습니다')
    expect(t).not.toContain('더 분산')
    expect(t).not.toContain('실제로는 안전')
  })

  it('잔고·체결·미체결 문구를 돌려 쓰지 않는다 — 이 카드는 «판정» 을 말한다', () => {
    const t = bridgeAdviceAccountScopeNote(ACCTS, CUR, 5, false)!
    expect(t).toContain('판정')
    expect(t).not.toBe(bridgeAccountScopeNote(ACCTS, CUR, 3, false)!.text)
    expect(t).not.toBe(bridgeOrderAccountScopeNote(ACCTS, CUR, 'filled', 'ready', false)!.text)
    // 주어는 다른 고지와 같은 한 벌이다.
    expect(t).toContain('브리지가 로그인해 있는')
    // 없는 방법을 권하지 않는다.
    expect(t).toContain('로그인해 주세요')
  })
})
