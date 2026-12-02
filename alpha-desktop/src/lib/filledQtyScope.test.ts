import { describe, it, expect } from 'vitest'
import {
  filledQtyScopeAlive,
  filledQtyScopeSurvivesOrder,
  stockBalanceBasisKey,
  stockPctNoteAboutBalance,
  stockPctNoteAliveOnBalance,
  type FilledQtyScope,
  type OrderSendOutcome,
  type StockBalanceBasis,
} from './filledQtyScope'
import {
  NO_STOCK_NOTE,
  STOCK_PCT_NO_PRICE_NOTE,
  US_STOCK_BUY_NOTE,
  US_STOCK_SELL_NOTE,
  stockPctQty,
} from './stockPctQty'

// 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ — % 버튼 설명줄이 **어느 종목·어느 가격**에 대한 말이었는지.
// 수량 판정(`filledQtyNoteText`)과 함께 걸려야 그 줄이 지금 화면의 설명이 된다.
describe('filledQtyScopeAlive (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ)', () => {
  const filled: FilledQtyScope = { code: '005930', price: '71900' }

  it('버튼을 안 눌렀으면 서 있을 줄이 없다', () => {
    expect(filledQtyScopeAlive(null, { code: '005930', price: '71900' })).toBe(false)
  })

  it('같은 종목·같은 가격 칸이면 그때 한 말이 아직 참이다', () => {
    expect(filledQtyScopeAlive(filled, { code: '005930', price: '71900' })).toBe(true)
  })

  it('★종목을 바꾸면 그 설명은 사라진다★ — A종목 주수를 B종목 잔고 기준이라 말하지 않는다', () => {
    expect(filledQtyScopeAlive(filled, { code: '066570', price: '71900' })).toBe(false)
  })

  it('★가격 칸을 고치면 사라진다★ — 그 주수는 고치기 전 가격으로 센 것이다', () => {
    expect(filledQtyScopeAlive(filled, { code: '005930', price: '72000' })).toBe(false)
  })

  it('호가단위 ▲▼ 로 한 단계만 움직여도 사라진다(같은 자리다)', () => {
    expect(filledQtyScopeAlive(filled, { code: '005930', price: '71800' })).toBe(false)
  })

  it('가격 칸을 비워도 사라진다', () => {
    expect(filledQtyScopeAlive(filled, { code: '005930', price: '' })).toBe(false)
  })

  it('되돌리면 문장도 돌아온다 — 참인 말을 숨기지 않는다', () => {
    expect(filledQtyScopeAlive(filled, { code: '005930', price: '72000' })).toBe(false)
    expect(filledQtyScopeAlive(filled, { code: '005930', price: '71900' })).toBe(true)
  })

  it('종목이 사라진 회(선택 해제)에도 사라진다', () => {
    expect(filledQtyScopeAlive(filled, { code: undefined, price: '71900' })).toBe(false)
    expect(filledQtyScopeAlive(filled, { code: null, price: '71900' })).toBe(false)
  })

  it('공백뿐인 종목코드는 「없음」과 같게 본다(`orderPriceSeed` 와 같은 규칙)', () => {
    const noCode: FilledQtyScope = { code: null, price: '' }
    expect(filledQtyScopeAlive(noCode, { code: '   ', price: '' })).toBe(true)
    expect(filledQtyScopeAlive(noCode, { code: '005930', price: '' })).toBe(false)
  })

  it('가격 칸은 문자열 그대로 본다 — 71900 과 71900.0 은 다른 회다', () => {
    expect(filledQtyScopeAlive(filled, { code: '005930', price: '71900.0' })).toBe(false)
  })
})

// 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ — 주문을 낸 뒤에도 그 줄이 설 것인가.
// 「위 「…」 값을 기준으로 셌다」의 그 상자는 1초마다 다시 읽히는 살아 있는 값이라,
// 접수된 뒤에는 계산에 쓴 값이 더는 거기 없다.
describe('filledQtyScopeSurvivesOrder (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹)', () => {
  it('접수가 확인된 회에는 거둔다 — 그 잔고는 방금 낸 주문만큼 줄어든 뒤다', () => {
    expect(filledQtyScopeSurvivesOrder('accepted')).toBe(false)
  })

  it('되돌아온(거부) 회에는 그대로 둔다 — 잔고가 그대로라 그 말은 아직 참이다', () => {
    expect(filledQtyScopeSurvivesOrder('rejected')).toBe(true)
  })

  it('접수됐는지 모르는 회(타임아웃)에는 지우지 않는다 — 모르는 것을 근거로 삼지 않는다', () => {
    expect(filledQtyScopeSurvivesOrder('unknown')).toBe(true)
  })

  it('아예 보내지 못한 회(로그인·계좌 없음)에는 그대로 둔다', () => {
    expect(filledQtyScopeSurvivesOrder('not_sent')).toBe(true)
  })

  it('거두는 갈래는 「접수」 하나뿐이다 — 네 갈래를 전부 센다', () => {
    const all: OrderSendOutcome[] = ['not_sent', 'accepted', 'rejected', 'unknown']
    expect(all.filter((o) => !filledQtyScopeSurvivesOrder(o))).toEqual(['accepted'])
  })
})


// 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹ᵢ — 주문을 안 내도 잔고는 **1초마다** 다시 읽힌다.
// 「예수금을 아직 불러오지 못했습니다 — 증권사 연결 상태를 확인해 주세요」가 선 다음
// 순간 값이 들어와도 그 줄이 그대로 서서, 고객을 **멀쩡한 연결**을 고치러 보냈다.
describe('stockBalanceBasisKey (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹ᵢ)', () => {
  const loaded: StockBalanceBasis = {
    depositLoaded: true,
    deposit: 3_120_000,
    depositField: '주문가능금액',
    unloadedReason: null,
    marketClosed: false,
    depositUpdatedAt: 1_757_000_000_000,
    heldQty: 10,
    sellableQty: 10,
  }

  it('같은 잔고를 다시 읽은 회는 같은 근거다 — 참인 안내가 1초마다 깜빡이지 않는다', () => {
    expect(stockBalanceBasisKey(loaded)).toBe(stockBalanceBasisKey({ ...loaded }))
  })

  it('★매초 갱신되는 시각만 달라진 회를 「달라졌다」로 보지 않는다★', () => {
    // `setDeposit` 이 1초마다 `depositUpdatedAt: Date.now()` 를 함께 넣는다.
    // 이것을 그냥 굳히면 참인 안내가 1초 만에 사라진다.
    expect(stockBalanceBasisKey({ ...loaded, depositUpdatedAt: 1_757_000_001_000 })).toBe(
      stockBalanceBasisKey(loaded),
    )
  })

  it('예수금 칸이 빠진 회에는 그 시각도 근거다 — 문장이 그 시각을 말하기 때문이다', () => {
    const missing: StockBalanceBasis = { ...loaded, unloadedReason: 'deposit_missing' }
    expect(stockBalanceBasisKey({ ...missing, depositUpdatedAt: 1_757_000_600_000 })).not.toBe(
      stockBalanceBasisKey(missing),
    )
  })

  it('예수금 값이 바뀌면 근거가 달라진다', () => {
    expect(stockBalanceBasisKey({ ...loaded, deposit: 0 })).not.toBe(stockBalanceBasisKey(loaded))
  })

  it('★못 읽은 것(null)과 읽어 보니 0원인 것을 같은 글자로 만들지 않는다★', () => {
    const unread = stockBalanceBasisKey({ ...loaded, depositLoaded: false, deposit: null })
    const zero = stockBalanceBasisKey({ ...loaded, deposit: 0 })
    expect(unread).not.toBe(zero)
  })

  it('못 읽은 사정이 바뀌면(연결 끊김 → 응답 대기) 근거가 달라진다 — 할 일이 다른 말이다', () => {
    const down = stockBalanceBasisKey({ ...loaded, unloadedReason: 'bridge_down' })
    const noData = stockBalanceBasisKey({ ...loaded, unloadedReason: 'no_data' })
    expect(down).not.toBe(noData)
  })

  it('칸 이름표가 바뀌면 근거가 달라진다 — 사유 문장이 그 이름으로 값을 부른다', () => {
    expect(stockBalanceBasisKey({ ...loaded, depositField: null })).not.toBe(
      stockBalanceBasisKey(loaded),
    )
  })

  it('장 마감 표식이 바뀌면 근거가 달라진다 — 「장중 마지막으로 읽은 값」이 그때 붙는다', () => {
    expect(stockBalanceBasisKey({ ...loaded, marketClosed: true })).not.toBe(
      stockBalanceBasisKey(loaded),
    )
  })

  it('고른 종목의 보유·매매가능이 바뀌면 근거가 달라진다', () => {
    expect(stockBalanceBasisKey({ ...loaded, heldQty: 3 })).not.toBe(stockBalanceBasisKey(loaded))
    expect(stockBalanceBasisKey({ ...loaded, sellableQty: 0 })).not.toBe(
      stockBalanceBasisKey(loaded),
    )
  })

  it('보유를 못 읽은 회(null)와 0주인 회는 다른 사실이다', () => {
    expect(stockBalanceBasisKey({ ...loaded, heldQty: null })).not.toBe(
      stockBalanceBasisKey({ ...loaded, heldQty: 0 }),
    )
  })
})

describe('stockPctNoteAboutBalance (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹ᵢ)', () => {
  it('★잔고와 무관한 사유는 잔고가 바뀌어도 참이다 — 넷을 상수로 견준다★', () => {
    for (const note of [NO_STOCK_NOTE, STOCK_PCT_NO_PRICE_NOTE, US_STOCK_BUY_NOTE, US_STOCK_SELL_NOTE]) {
      expect(stockPctNoteAboutBalance(note)).toBe(false)
    }
  })

  it('잔고 값을 실은 사유는 잔고 이야기다', () => {
    expect(
      stockPctNoteAboutBalance('예수금을 아직 불러오지 못했습니다. 증권사 연결 상태를 확인해 주세요.'),
    ).toBe(true)
    expect(
      stockPctNoteAboutBalance('증권사가 알려준 주문가능금액 값이 0원이라 매수 수량을 계산할 수 없습니다.'),
    ).toBe(true)
  })

  it('모르는 문장은 잔고 이야기로 본다 — 옛 숫자를 남겨 두는 쪽이 더 나쁘다', () => {
    expect(stockPctNoteAboutBalance('아직 없는 새 사유 문장')).toBe(true)
  })

  it('빈 줄은 서 있을 줄이 아니다', () => {
    expect(stockPctNoteAboutBalance('')).toBe(false)
  })

  it('★`stockPctQty` 가 실제로 내는 문장으로 못박는다 — 문구를 고쳐도 갈라지지 않는다★', () => {
    const base = { pct: 100, price: 71_900, hasStock: true, isUsStock: false } as const
    // 잔고를 못 읽은 회 → 잔고 이야기다(1초 뒤 값이 들어오면 거둬야 한다).
    const unread = stockPctQty({
      ...base, side: 'buy', deposit: 0, depositLoaded: false, depositField: null,
      heldQty: null, sellableQty: null, unloadedReason: 'no_data',
    })
    expect(unread.kind).toBe('notice')
    if (unread.kind === 'notice') expect(stockPctNoteAboutBalance(unread.note)).toBe(true)
    // 종목을 안 고른 회 → 잔고와 무관하다.
    const noStock = stockPctQty({
      ...base, side: 'buy', hasStock: false, deposit: 1, depositLoaded: true,
      depositField: null, heldQty: null, sellableQty: null,
    })
    expect(noStock.kind).toBe('notice')
    if (noStock.kind === 'notice') expect(stockPctNoteAboutBalance(noStock.note)).toBe(false)
  })
})

describe('stockPctNoteAliveOnBalance (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹ᵢ)', () => {
  const BALANCE_NOTE = '예수금을 아직 불러오지 못했습니다. 증권사 연결 상태를 확인해 주세요.'

  it('근거가 그대로면 사유도 아직 참이다 — 1초마다 깜빡이지 않는다', () => {
    expect(stockPctNoteAliveOnBalance(BALANCE_NOTE, 'k1', 'k1')).toBe(true)
  })

  it('★근거가 달라진 회에 거둔다★ — 값이 들어온 뒤 「연결을 확인하라」고 하지 않는다', () => {
    expect(stockPctNoteAliveOnBalance(BALANCE_NOTE, 'k1', 'k2')).toBe(false)
  })

  it('잔고와 무관한 사유는 잔고가 바뀌어도 그대로 선다 — 참인 안내를 지우지 않는다', () => {
    expect(stockPctNoteAliveOnBalance(STOCK_PCT_NO_PRICE_NOTE, 'k1', 'k2')).toBe(true)
  })

  it('되돌아오면 문장도 돌아온다 — 손댄 이력으로 참인 말을 숨기지 않는다', () => {
    expect(stockPctNoteAliveOnBalance(BALANCE_NOTE, 'k1', 'k2')).toBe(false)
    expect(stockPctNoteAliveOnBalance(BALANCE_NOTE, 'k1', 'k1')).toBe(true)
  })

  it('근거를 안 쥔 채 선 줄은 지금 잔고의 설명이라 말할 수 없다', () => {
    expect(stockPctNoteAliveOnBalance(BALANCE_NOTE, null, 'k1')).toBe(false)
  })

  it('서 있는 줄이 없으면 그릴 것도 없다', () => {
    expect(stockPctNoteAliveOnBalance(null, 'k1', 'k1')).toBe(false)
    expect(stockPctNoteAliveOnBalance('', 'k1', 'k1')).toBe(false)
  })
})
