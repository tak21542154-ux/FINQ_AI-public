import { describe, it, expect } from 'vitest'
import {
  QUICK_SELL_ALL_ASK_BODY,
  quickBuyAskBody,
  quickBuyAllConfirmText,
  quickSellAllConfirmText,
  quickSellAllLockedNote,
  type QuickSellAllRow,
} from './quickActionConfirm'
import {
  ORDER_ACCOUNT_BRIDGE_REAL_NOTE,
  ORDER_ACCOUNT_BRIDGE_MOCK_NOTE,
  ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_NOTE,
  ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE,
  ORDER_ACCOUNT_BRIDGE_REAL_STALE_NOTE,
  ORDER_ACCOUNT_BRIDGE_DOWN_SEND_NOTE,
} from './orderAccountLine'

const STOCK = { name: '삼성전자', code: '005930' }

describe('빠른실행 확인창 — 종전 문장을 한 글자도 바꾸지 않는다', () => {
  it('[동시매입] 문장이 맨 끝에 그대로 있다', () => {
    const t = quickBuyAllConfirmText(STOCK, { bridgeAccountNo: null })
    expect(quickBuyAskBody(STOCK)).toBe('삼성전자(005930) 시장가 매수 (예수금의 5%) 를 진행할까요?')
    expect(t.endsWith(quickBuyAskBody(STOCK))).toBe(true)
  })

  it('[잔고일괄매도] 문장이 맨 끝에 그대로 있다', () => {
    const t = quickSellAllConfirmText({ bridgeAccountNo: null })
    expect(QUICK_SELL_ALL_ASK_BODY).toBe('보유종목 전체를 시장가로 일괄 매도하시겠습니까?')
    expect(t.endsWith(QUICK_SELL_ALL_ASK_BODY)).toBe(true)
  })

  it('계좌 칸이 **먼저** 온다 — 수량·가격을 아무리 봐도 계좌는 여기서만 잡힌다', () => {
    const t = quickSellAllConfirmText({ bridgeAccountNo: '8012345611' })
    expect(t.indexOf('8012345611')).toBeLessThan(t.indexOf(QUICK_SELL_ALL_ASK_BODY))
  })
})

describe('빠른실행 확인창 — 모의투자 서버인지 실서버인지 말한다', () => {
  it('브리지가 실서버면 실제 자금이 나간다고 적는다', () => {
    const t = quickSellAllConfirmText({ bridgeAccountNo: '8012345611', bridgeServerKind: 'real' })
    expect(t).toContain(ORDER_ACCOUNT_BRIDGE_REAL_NOTE)
  })

  it('브리지가 모의투자 서버면 그대로 적는다', () => {
    const t = quickBuyAllConfirmText(STOCK, { bridgeAccountNo: '8012345611', bridgeServerKind: 'mock' })
    expect(t).toContain(ORDER_ACCOUNT_BRIDGE_MOCK_NOTE)
  })

  it('★탭은 모의인데 브리지는 실서버인 회를 경고한다 — 돈이 실제로 나가는 쪽이다★', () => {
    const t = quickSellAllConfirmText({
      account: { name: '키움 모의', accountNo: '8012345611', isMock: true },
      bridgeAccountNo: '8012345611',
      bridgeServerKind: 'real',
    })
    expect(t).toContain(ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_NOTE)
  })

  it('모르는 회는 안심시키지 않는다 — 브리지 로그인이 정한다고 적는다', () => {
    const t = quickBuyAllConfirmText(STOCK, {
      account: { name: '키움 모의', accountNo: '8012345611', isMock: true },
      bridgeAccountNo: '8012345611',
      bridgeServerKind: null,
    })
    expect(t).toContain(ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE)
  })
})

describe('빠른실행 확인창 — 브리지에 못 닿는 회', () => {
  it('마지막으로 본 값임을 과거형으로 말하고, 눌러도 안 나갈 수 있다고 적는다', () => {
    const t = quickSellAllConfirmText({
      bridgeAccountNo: '8012345611',
      bridgeServerKind: 'real',
      balanceUnloadedReason: 'bridge_down',
    })
    expect(t).toContain(ORDER_ACCOUNT_BRIDGE_REAL_STALE_NOTE)
    expect(t).toContain(ORDER_ACCOUNT_BRIDGE_DOWN_SEND_NOTE)
    // 종전 문장은 그래도 맨 끝이다.
    expect(t.endsWith(QUICK_SELL_ALL_ASK_BODY)).toBe(true)
  })
})

describe('[잔고일괄매도] — 묶인 수량을 «누르기 전에» 말한다 (조각 ᵈʳᵛ-ˢᵉˡˡᵃˡˡˡᵏ)', () => {
  const row = (o: Partial<QuickSellAllRow> = {}): QuickSellAllRow =>
    ({ code: '005930', name: '삼성전자', quantity: 10, ...o })

  it('매매가능수량이 보유보다 적으면 종목수·보유·매도가능을 함께 적는다', () => {
    const n = quickSellAllLockedNote([row({ sellableQty: 4 })], true)
    expect(n).not.toBeNull()
    expect(n).toContain('1종목')
    expect(n).toContain('삼성전자 보유 10주 · 매도가능 4주')
    expect(n).toContain('증권사가 알려준 매매가능수량')
  })

  it('★단정하지 않는다(§178)★ 「되돌아온다」가 아니라 「되돌아올 수 있습니다」다', () => {
    const n = quickSellAllLockedNote([row({ sellableQty: 4 })], true) as string
    expect(n).toContain('되돌아올 수 있습니다')
    expect(n).not.toContain('되돌아옵니다')
  })

  it('★되는 길을 같이 적는다★ 주문창 매도 [100%] 를 가리킨다', () => {
    const n = quickSellAllLockedNote([row({ sellableQty: 4 })], true) as string
    expect(n).toContain('매도 [100%]')
  })

  it('매매가능수량 칸이 없는 줄은 세지 않는다 — «묶였는지 모른다» 다', () => {
    expect(quickSellAllLockedNote([row()], true)).toBeNull()
    expect(quickSellAllLockedNote([row({ sellableQty: null })], true)).toBeNull()
  })

  it('전량 팔 수 있으면 아무 말도 안 한다(같거나 더 큰 회)', () => {
    expect(quickSellAllLockedNote([row({ sellableQty: 10 })], true)).toBeNull()
    expect(quickSellAllLockedNote([row({ sellableQty: 12 })], true)).toBeNull()
  })

  it('★0 은 «묶였다» 다 — 「보유가 없다」로 둔갑시키지 않는다★', () => {
    const n = quickSellAllLockedNote([row({ sellableQty: 0 })], true) as string
    expect(n).toContain('매도가능 0주')
  })

  it('잔고를 못 읽은 회에는 한 글자도 안 말한다(§178)', () => {
    expect(quickSellAllLockedNote([row({ sellableQty: 4 })], false)).toBeNull()
    expect(quickSellAllLockedNote(null, true)).toBeNull()
    expect(quickSellAllLockedNote([], true)).toBeNull()
  })

  it('이름이 없으면 종목코드로 말한다 — 빈 이름을 만들지 않는다', () => {
    const n = quickSellAllLockedNote([row({ name: null, sellableQty: 1 })], true) as string
    expect(n).toContain('005930 보유 10주 · 매도가능 1주')
  })

  it('세 종목 이상이면 둘만 적고 「외 N종목」으로 접는다(대화상자가 잘린다)', () => {
    const n = quickSellAllLockedNote([
      row({ code: 'A', name: '가', quantity: 10, sellableQty: 1 }),
      row({ code: 'B', name: '나', quantity: 20, sellableQty: 2 }),
      row({ code: 'C', name: '다', quantity: 30, sellableQty: 3 }),
      row({ code: 'D', name: '라', quantity: 40, sellableQty: 4 }),
    ], true) as string
    expect(n).toContain('4종목')
    expect(n).toContain('가 보유 10주')
    expect(n).toContain('나 보유 20주')
    expect(n).toContain('외 2종목')
    expect(n).not.toContain('다 보유')
  })

  it('확인창은 경고를 **질문 앞**에 세우고, 질문으로 끝난다', () => {
    const locked = quickSellAllLockedNote([row({ sellableQty: 4 })], true)
    const t = quickSellAllConfirmText({ bridgeAccountNo: '8012345611' }, locked)
    expect(t.endsWith(QUICK_SELL_ALL_ASK_BODY)).toBe(true)
    expect(t.indexOf('매매가능수량')).toBeLessThan(t.indexOf(QUICK_SELL_ALL_ASK_BODY))
    // 계좌 칸은 여전히 맨 앞이다.
    expect(t.indexOf('8012345611')).toBeLessThan(t.indexOf('매매가능수량'))
  })

  it('경고가 없는 회의 확인창은 종전과 **한 글자도 같다**', () => {
    const before = quickSellAllConfirmText({ bridgeAccountNo: '8012345611' })
    expect(quickSellAllConfirmText({ bridgeAccountNo: '8012345611' }, null)).toBe(before)
    expect(quickSellAllConfirmText(
      { bridgeAccountNo: '8012345611' },
      quickSellAllLockedNote([row({ sellableQty: 10 })], true),
    )).toBe(before)
  })
})
