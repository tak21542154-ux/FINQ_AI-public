import { describe, it, expect } from 'vitest'
import {
  isOrderMockFallbackMessage,
  orderAcceptedText,
  orderManageNotice,
  ORDER_NO_NUMBER_TEXT,
  PAPER_ENGINE_SETTLED_TEXT,
  PAPER_ENGINE_CCXT_NO_LEDGER_TEXT,
  paperEngineCcxtFilledText,
} from './orderAcceptedText'
import { orderCheckLedgerNote } from './backendOrderFailText'
import { openOrdersTitle } from './coinOpenOrders'
import { fillQtyText } from './fillAmountText'

describe('isOrderMockFallbackMessage — 밖으로 나가지 않은 회', () => {
  it('alpaca 어댑터가 키 없이 돌려주는 표식을 잡는다', () => {
    // `alpaca_broker._place:158~163` 이 실제로 주는 문장이다.
    expect(isOrderMockFallbackMessage('[mock] buy AAPL 10@mkt')).toBe(true)
    expect(isOrderMockFallbackMessage('[MOCK] cancelled')).toBe(true)
  })
  it('진짜 접수 회의 말은 잡지 않는다', () => {
    expect(isOrderMockFallbackMessage('')).toBe(false)
    expect(isOrderMockFallbackMessage(null)).toBe(false)
    expect(isOrderMockFallbackMessage('부분체결 — 호가 물량이 모자랍니다.')).toBe(false)
    // 「모의투자」는 정상 갈래다 — 표식이 아니다.
    expect(isOrderMockFallbackMessage('모의투자 계좌로 접수했습니다.')).toBe(false)
  })
})

describe('orderAcceptedText — 나가지 않은 주문을 접수라 부르지 않는다', () => {
  const notSent = orderAcceptedText({
    kind: 'buy',
    head: '매수 주문 접수 (AAPL, 10주)',
    message: '[mock] buy AAPL 10@mkt',
    orderId: 'mock-buy-AAPL',
  })
  it('성공(초록)이 아니다', () => {
    expect(notSent.kind).toBe('err')
    expect(notSent.sent).toBe(false)
    expect(notSent.outcome).toBe('not_sent')
  })
  it('나가지 않았다는 사실과 그래서 어디에 안 남는지를 말한다', () => {
    expect(notSent.msg).toContain('나가지 않았습니다')
    expect(notSent.msg).toContain('체결내역에는 아무것도 남지 않습니다')
  })
  it('쓸모없는 흉내 번호를 주문번호라고 적지 않는다', () => {
    expect(notSent.msg).not.toContain('mock-buy-AAPL')
    expect(notSent.msg).not.toContain('주문번호')
  })
  it('코인은 「증권사」가 아니라 「거래소」라고 말한다', () => {
    const coin = orderAcceptedText({ kind: 'sell', venue: 'exchange', message: '[mock] sell BTC' })
    expect(coin.msg).toContain('거래소')
    expect(coin.msg).not.toContain('증권사')
  })
})

describe('orderAcceptedText — 접수된 회', () => {
  it('서버가 접수와 함께 준 말을 버리지 않는다', () => {
    const r = orderAcceptedText({
      kind: 'buy',
      head: '매수 주문 접수 (005930, 10주)',
      message: '부분체결 — 3주만 체결됐습니다.',
      orderId: 'A0001',
    })
    expect(r.kind).toBe('ok')
    expect(r.sent).toBe(true)
    expect(r.outcome).toBe('accepted')
    expect(r.msg).toContain('매수 주문 접수 (005930, 10주)')
    expect(r.msg).toContain('부분체결 — 3주만 체결됐습니다.')
    expect(r.msg).toContain('주문번호 A0001')
  })

  it('★번호와 사유를 고르지 않고 둘 다 적는다★', () => {
    const r = orderAcceptedText({ kind: 'sell', message: '접수됐습니다.', orderId: 12345 })
    expect(r.msg).toContain('접수됐습니다.')
    expect(r.msg).toContain('주문번호 12345')
  })

  it('빈 주문번호(어댑터 기본값)를 `-` 로 덮지 않고 사실과 대처를 말한다', () => {
    // `kis_overseas_broker:181` 등은 ODNO 가 없으면 **빈 문자열**을 싣는다.
    const r = orderAcceptedText({ kind: 'buy', head: '매수 주문 접수', message: '', orderId: '' })
    expect(r.msg).toContain(ORDER_NO_NUMBER_TEXT)
    expect(r.msg).not.toContain('-')
    expect(r.kind).toBe('ok')
  })

  it('order_id 가 아예 없어도 같다', () => {
    const r = orderAcceptedText({ kind: 'buy', orderId: null })
    expect(r.msg).toBe(ORDER_NO_NUMBER_TEXT)
  })

  it('할 말이 없으면 문장을 지어내지 않는다', () => {
    const r = orderAcceptedText({ kind: 'buy', head: '매수 주문 접수', orderId: 'A1' })
    expect(r.msg).toBe('매수 주문 접수 · 주문번호 A1')
  })

  it('화면 라벨(코인 선물의 「매수 · 롱」)이 있으면 그것을 쓴다', () => {
    const r = orderAcceptedText({ kind: 'buy', label: '매수 · 롱', venue: 'exchange', message: '[mock] x' })
    expect(r.msg).toContain('매수 · 롱 주문이 거래소로 나가지 않았습니다')
  })
})

// ── 조각 ᵒᵐᶜ-b¹ᵇ — 되돌릴 곳 ─────────────────────────────────────────────────
// 이 함수를 부르는 세 자리는 전부 `placeInstanceOrder` 갈래다. 그 주문은 화면의
// 「미체결」 표(키움 브리지 국내주식만)에 **구조적으로** 안 뜬다. 종전 문구는 바로
// 그 표를 뒤지라고 시켰다.
describe('ORDER_NO_NUMBER_TEXT — 없는 목록으로 보내지 않는다', () => {
  it('★「미체결 목록에서 찾으라」고 하지 않는다★', () => {
    expect(ORDER_NO_NUMBER_TEXT).not.toContain('미체결 목록')
  })
  it('번호를 못 받았다는 사실과 그 결과는 그대로 말한다', () => {
    expect(ORDER_NO_NUMBER_TEXT).toContain('주문번호를 받지 못했습니다')
    expect(ORDER_NO_NUMBER_TEXT).toContain('정정·취소')
  })
})

describe('orderManageNotice — 실계좌일 때만, 자산군의 말로', () => {
  it('실계좌 코인은 「거래소 앱」이라고 한다', () => {
    const n = orderManageNotice({ venue: 'exchange', isMock: false })
    expect(n).toContain('거래소 앱')
    expect(n).not.toContain('증권사')
    expect(n).toContain('「미체결」 표에 뜨지 않습니다')
  })
  it('실계좌 해외주식은 「증권사 앱」이라고 한다(venue 기본값)', () => {
    expect(orderManageNotice({ isMock: false })).toContain('증권사 앱')
  })
  it('★모의투자에 «칸을 안 물었으면» 아무 말도 안 한다★ 종전 그대로다', () => {
    expect(orderManageNotice({ venue: 'exchange', isMock: true })).toBeNull()
    // 모의 코인처럼 제품 안 가상엔진이 오는 회 — `orderCheckPanelFor` 가 `null` 을 준다.
    expect(orderManageNotice({ venue: 'exchange', isMock: true, openOrdersPanel: null })).toBeNull()
    // 제목이 빈 값이면 «칸이 없다» 와 같다.
    expect(orderManageNotice({ venue: 'exchange', isMock: true, openOrdersPanel: '  ' })).toBeNull()
  })
  it('★실계좌인지 모르면 아무 말도 안 한다(§178)★', () => {
    expect(orderManageNotice({ venue: 'exchange' })).toBeNull()
    expect(orderManageNotice({ venue: 'exchange', isMock: null })).toBeNull()
  })
})

describe('orderAcceptedText — 되돌릴 곳을 접수 문구에 함께 적는다', () => {
  it('번호를 받은 실계좌 회에도 적는다', () => {
    const r = orderAcceptedText({ kind: 'buy', head: '매수 주문 접수', orderId: 'A1', venue: 'exchange', isMock: false })
    expect(r.msg).toBe('매수 주문 접수 · 주문번호 A1 · ' + orderManageNotice({ venue: 'exchange', isMock: false }))
  })
  it('★번호를 못 받은 회에도 빠지지 않는다★ 더 막막한 쪽이다', () => {
    const r = orderAcceptedText({ kind: 'buy', orderId: '', venue: 'exchange', isMock: false })
    expect(r.msg).toContain(ORDER_NO_NUMBER_TEXT)
    expect(r.msg).toContain('거래소 앱')
  })
  it('모의투자 회는 종전과 한 글자도 다르지 않다', () => {
    const r = orderAcceptedText({ kind: 'buy', head: '매수 주문 접수', orderId: 'A1', isMock: true })
    expect(r.msg).toBe('매수 주문 접수 · 주문번호 A1')
  })
  it('나가지도 않은 회(`[mock]`)에는 되돌릴 곳을 말하지 않는다 — 되돌릴 주문이 없다', () => {
    const r = orderAcceptedText({ kind: 'buy', message: '[mock] buy AAPL', venue: 'exchange', isMock: false })
    expect(r.msg).not.toContain('정정·취소')
  })
})

describe('orderManageNotice — 아래 「미체결 주문」 칸까지 가리킨다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²)', () => {
  // ★왜 필요한가 — 소스로 셌다★ 같은 화면의 실패 갈래(`orderCheckLedgerNote`)는
  //   이미 이 칸을 가리키는데 접수 갈래만 침묵했다. 모의 해외주식은 KIS 모의투자
  //   **실제 서버**라(`instance_open_orders.PAPER_ENGINE_ASSET_CLASSES` 에 `us_stock`
  //   이 없다) 그 칸이 바로 그 주문을 그리고 있었다.
  it('★모의 계좌도 «답을 받은 칸» 이 있으면 그리로 보낸다★', () => {
    const n = orderManageNotice({
      isMock: true, openOrdersPanel: { kind: 'ready', title: '증권사 미체결 주문' },
    })
    expect(n).toContain('「증권사 미체결 주문」 칸')
    expect(n).toContain('볼 수 있습니다')
    // ★«없네 = 안 나갔네» 로 읽히지 않게 한계를 같이 적는다(§178)★
    expect(n).toContain('체결된 주문은 그 칸에 없습니다')
    // 모의 계좌에 「증권사 앱에서 해주세요」라고 하지 않는다 — 그쪽은 이 갈래가 아니다.
    expect(n).not.toContain('정정·취소는')
  })
  it('★아직 답을 기다리는 칸은 «있다»고 하지 않는다★ 조회 중이라고만 한다', () => {
    const n = orderManageNotice({
      isMock: true, openOrdersPanel: { kind: 'asking', title: '증권사 미체결 주문' },
    })
    expect(n).toContain('지금 조회하고 있습니다')
    expect(n).not.toContain('볼 수 있습니다')
  })
  it('실계좌 문장은 종전 한 줄을 그대로 두고 칸을 덧붙인다', () => {
    const before = orderManageNotice({ venue: 'exchange', isMock: false })
    const after = orderManageNotice({
      venue: 'exchange', isMock: false, openOrdersPanel: { kind: 'ready', title: '미체결 주문' },
    })
    expect(after).toContain(before as string)
    expect(after).toContain('아직 걸려 있는지는 아래 「미체결 주문」 칸')
  })
  it('★칸을 안 물은 실계좌 회는 한 글자도 안 바뀐다★', () => {
    expect(orderManageNotice({ venue: 'exchange', isMock: false }))
      .toBe('정정·취소는 거래소 앱에서 해주세요 — 이 주문은 이 프로그램 「미체결」 표에 뜨지 않습니다')
  })
  it('★모른다(`null`)면 칸이 있어도 아무 말도 안 한다(§178)★', () => {
    expect(orderManageNotice({
      isMock: null, openOrdersPanel: { kind: 'ready', title: '증권사 미체결 주문' },
    })).toBeNull()
  })
  it('접수 문구가 그 한 줄을 그대로 싣는다 — 모의 계좌도', () => {
    const panel = { kind: 'ready', title: '증권사 미체결 주문' } as const
    const r = orderAcceptedText({
      kind: 'buy', head: '매수 주문 접수 (AAPL, 10주)', orderId: 'A1',
      isMock: true, openOrdersPanel: panel,
    })
    expect(r.msg).toBe(
      '매수 주문 접수 (AAPL, 10주) · 주문번호 A1 · ' + orderManageNotice({ isMock: true, openOrdersPanel: panel }),
    )
  })
})

// ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²² — 제품 안 가상엔진은 «가리킬 칸이 없다» 는 것이 사실이다 ──
//
// ★무엇이 빠져 있었나★ 앞 회차(`4ad9fc17f`)는 **물어봐서 답이 오고 있는 칸**이 있는
//   회만 가리키게 했다. 그래서 모의 코인·현물·선물(제품 안 가상엔진)은 그 칸이
//   `unknown` 이라 접수 문구가 **한 글자도 말하지 않았다** — 실패 갈래
//   (`orderCheckLedgerNote`)는 같은 자리에서 이미 「확인할 곳이 없다」고 말하는데.
describe('orderManageNotice — 제품 안 가상엔진(모의 코인·현물·선물)', () => {
  const paper = { isMock: true as const, venue: 'exchange' as const, brokerType: 'upbit' }

  it('모의 코인은 걸려 있는 주문이 없다는 사실을 말한다', () => {
    const s = orderManageNotice({ ...paper, assetClass: 'crypto' })
    expect(s).toContain('모의 계좌라 거래소 앱에도 없습니다')
    expect(s).toContain(PAPER_ENGINE_SETTLED_TEXT)
  })

  // ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ² — 모의 현물·선물에는 그 말을 할 근거가 없다 ──────
  //
  // ★백엔드 소스로 셌다(2026-09-18)★ `PAPER_ENGINE_SETTLED_TEXT` 는
  //   `MockBroker.modify_order` 의 답을 옮긴 말인데, `spot`·`futures` 의 런타임은
  //   `SpotCCXTAdapter`·`CCXTAdapter(is_mock=True)` 라 그 메서드가 **아예 없고**
  //   선물 모의의 `create_order` 는 `status:"open"` 을 돌려준다. 여태 PC 는 이 둘에
  //   「접수 즉시 체결/미체결이 확정되어 정정·취소할 주문이 없습니다」를 적었다.
  it('모의 현물·선물에는 「즉시 확정」 이라고 말하지 않는다', () => {
    for (const ac of ['spot', 'futures']) {
      const s = orderManageNotice({ ...paper, assetClass: ac })
      expect(s).not.toContain(PAPER_ENGINE_SETTLED_TEXT)
      expect(s).toContain(PAPER_ENGINE_CCXT_NO_LEDGER_TEXT)
    }
  })

  // ★«안 나갔다» 고는 하지 않는다(§178)★ 키가 있고 sandbox 를 지원하면 이 둘은
  //   testnet 으로 **실제 주문을 보낸다**(`ccxt_adapter.py:95`) — 거래소 쪽에 살아
  //   있을 수 있으므로 「거래소 앱에도 없습니다」도 여기서는 말하지 않는다.
  it('모의 현물·선물에 「거래소 앱에도 없다」·「안 나갔다」 고 하지 않는다', () => {
    for (const ac of ['spot', 'futures']) {
      const s = orderManageNotice({ ...paper, assetClass: ac })
      expect(s).not.toContain('앱에도 없습니다')
      expect(s).toContain('안 나갔다는 뜻이 아닙니다')
      // 이 프로그램 「체결」·「미체결」 표 이야기는 그대로 한다 — 그것은 참이다.
      expect(s).toContain('이 프로그램 「체결」·「미체결」 표에 뜨지 않습니다')
    }
  })

  // ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ — 그 칸이 답을 받은 회는 그 칸을 가리킨다 ────────
  //
  // ★근거가 사라진 것을 세어 고친다(2026-09-18 · 백엔드 소스로 셌다)★ 앞 회차가
  //   「칸 상태를 보지 않는다」고 정한 근거는 **「그 칸은 영영 목록을 못 받는다」**
  //   하나였다. `edadc8918` 이 라우트를 고쳐 그 근거가 없어졌다 — 키가 있고 거래소가
  //   sandbox 를 지원하는 모의 현물·선물은 `adapter_is_sandbox` 를 지나 **testnet 에
  //   묻고 목록을 받는다.** 그 회에 「확인할 곳이 없다」는 거짓이다.
  it('모의 현물·선물도 칸이 목록을 받은 회는 그 칸을 가리킨다', () => {
    for (const ac of ['spot', 'futures']) {
      const s = orderManageNotice({
        ...paper, assetClass: ac,
        openOrdersPanel: { kind: 'ready', title: '미체결 주문' },
      })
      expect(s).toContain('아래 「미체결 주문」 칸에서 볼 수 있습니다')
      expect(s).toContain('체결된 주문은 그 칸에 없습니다')
      expect(s).not.toContain(PAPER_ENGINE_CCXT_NO_LEDGER_TEXT)
      expect(s).not.toContain('확인할 곳이 없습니다')
    }
  })

  // ★목록이 왔다는 것 자체가 testnet 이었다는 뜻이다★ 라우트는 sandbox 가 아닌
  //   모의에는 목록을 내주지 않는다(`is_paper and not adapter_is_sandbox` → `mock_adapter`).
  //   그러니 이것은 지어낸 사실이 아니라 **받은 답에서 읽히는** 사실이다.
  it('그 회에는 모의여도 거래소 testnet 으로 나간다는 것까지 말한다', () => {
    const s = orderManageNotice({
      ...paper, assetClass: 'futures',
      openOrdersPanel: { kind: 'ready', title: '미체결 주문' },
    })
    expect(s).toContain('모의투자여도 거래소 testnet 으로 실제 주문이 나갑니다')
  })

  // ★아직 답 전인 순간에는 어느 쪽도 단정하지 않는다(§178)★ 「볼 수 있다」도
  //   「확인할 곳이 없다」도 아직 모른다 — 기다려 보라고만 하고, 사유 문장이 설 수
  //   있다는 것까지 미리 적어 둔다.
  it('칸이 조회 중이면 「확인할 곳이 없다」고도 「볼 수 있다」고도 하지 않는다', () => {
    const s = orderManageNotice({
      ...paper, assetClass: 'spot',
      openOrdersPanel: { kind: 'asking', title: '미체결 주문' },
    })
    expect(s).toContain('아래 「미체결 주문」 칸이 지금 거래소에 묻고 있습니다')
    expect(s).toContain('안 나갔다는 뜻이 아닙니다')
    expect(s).not.toContain('확인할 곳이 없습니다')
    expect(s).not.toContain('볼 수 있습니다')
  })

  // ★답을 못 받은 회(=`mock_adapter` 사유 문장·칸 없음)는 종전 문장 그대로다★
  it('칸이 답을 못 준 회는 종전대로 「확인할 곳이 없다」고 말한다', () => {
    for (const panel of [null, undefined, { kind: 'ready' as const, title: '  ' }]) {
      const s = orderManageNotice({ ...paper, assetClass: 'futures', openOrdersPanel: panel })
      expect(s).toContain(PAPER_ENGINE_CCXT_NO_LEDGER_TEXT)
    }
  })

  // ★모의 코인·증권사 mock 국내주식은 한 글자도 안 바뀐다★ 거기 어댑터는
  //   `MockBroker`(`PaperCryptoBroker` 는 그 상속)라 그 말에 근거가 있다.
  it('모의 코인·mock 국내주식은 종전 문장 그대로다', () => {
    for (const p of [
      { isMock: true, venue: 'exchange' as const, assetClass: 'crypto', brokerType: 'upbit' },
      { isMock: true, venue: 'broker' as const, assetClass: 'stock', brokerType: 'mock' },
    ]) {
      const s = orderManageNotice(p)
      expect(s).toContain(PAPER_ENGINE_SETTLED_TEXT)
      expect(s).not.toContain(PAPER_ENGINE_CCXT_NO_LEDGER_TEXT)
    }
  })

  // ── 조각 ᵈʳᵛ-e — 그 갈래가 «얼마나 체결됐는가» 를 버리고 있었다 ────────────────
  //
  // ★소스로 셌다(2026-09-20)★ 이 갈래의 어댑터(`PaperCryptoBroker` = `MockBroker`
  //   상속 · 증권사 `mock` 국내주식)는 **부분체결을 낸다**(`mock_broker.py:239`).
  //   서버는 `filled`·`filled_price` 를 실어 보내고 화면도 넘기는데
  //   (`CoinOrderPanel:463~470`) 이 갈래만 안 읽어, 10개를 눌러 3개만 체결된 회와
  //   3개가 다 체결된 회가 **같은 글자**였다. 이 프로그램에 그 체결이 뜨는 칸은 0곳이라
  //   여기서 안 말하면 고객은 어디서도 못 본다. 폰은 `e16a3bd80` 이 이미 말한다.
  it('모의 코인은 체결 수량·체결단가를 말한다', () => {
    const s = orderManageNotice({
      ...paper, assetClass: 'crypto', filled: 0.0031, filledPrice: 43210.5, quote: 'KRW',
    })
    expect(s).toContain('이 주문은 접수 즉시 체결됐습니다(체결 수량 0.0031개 · 체결단가 43,210.5 KRW)')
    // 종전 사실은 한 글자도 안 뺐다.
    expect(s).toContain('모의 계좌라 거래소 앱에도 없습니다')
    expect(s).toContain(PAPER_ENGINE_SETTLED_TEXT)
  })

  it('증권사 mock 국내주식도 같은 자리에서 체결 수량을 말한다', () => {
    const s = orderManageNotice({
      isMock: true, venue: 'broker', assetClass: 'stock', brokerType: 'mock',
      filled: 3, filledPrice: 70100, quote: 'KRW',
    })
    expect(s).toContain('체결 수량 3주')
    expect(s).toContain('체결단가 70,100 KRW')
  })

  // ★재지 못한 값은 한 글자도 적지 않는다(§178)★
  it('단가를 못 잰 회는 수량만 적는다', () => {
    const s = orderManageNotice({ ...paper, assetClass: 'crypto', filled: 2, filledPrice: 0 })
    expect(s).toContain('체결 수량')
    expect(s).not.toContain('체결단가')
  })

  it('체결 보고가 없는 회는 종전 문장과 한 글자도 다르지 않다', () => {
    const before = orderManageNotice({ ...paper, assetClass: 'crypto' })
    for (const filled of [null, undefined, 0, NaN]) {
      const s = orderManageNotice({ ...paper, assetClass: 'crypto', filled, filledPrice: 43210.5 })
      expect(s).toBe(before)
      expect(s).not.toContain('접수 즉시 체결됐습니다')
    }
  })

  it('증권사가 mock 인 모의 국내주식도 제품 안 엔진이다', () => {
    const s = orderManageNotice({ isMock: true, venue: 'broker', assetClass: 'stock', brokerType: 'mock' })
    expect(s).toContain('모의 계좌라 증권사 앱에도 없습니다')
  })

  // ★여기서 말하면 거짓이 되는 자리★ KIS 모의투자는 **실제 서버**라 미체결이 실재한다.
  it('모의 해외주식·한투 모의 국내주식에는 「확인할 곳이 없다」고 하지 않는다', () => {
    for (const ac of ['us_stock', 'stock']) {
      const s = orderManageNotice({ isMock: true, assetClass: ac, brokerType: 'hantu' })
      expect(s).not.toContain(PAPER_ENGINE_SETTLED_TEXT)
      expect(s).not.toContain('앱에도 없습니다')
    }
  })

  // ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ² — 못 물어본 회에도 침묵하지 않는다 ────────────────
  //   여태 이 회는 `null`(한 글자도 안 적힘)이었고, 같은 화면의 실패 갈래는
  //   「아래 칸을 다시 보세요」를 말했다 — 한 화면의 두 문구가 갈렸다.
  it('칸을 못 물어본 KIS 모의투자 회도 그 칸을 잠시 뒤 다시 보라고 말한다', () => {
    const s = orderManageNotice({ isMock: true, assetClass: 'us_stock', brokerType: 'kis' })
    expect(s).toContain('모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다')
    expect(s).toContain(`아래 「${openOrdersTitle('us_stock')}」 칸을 잠시 뒤 다시 보세요`)
    expect(s).toContain('체결된 주문은 그 칸에 없습니다')
  })

  // ★접수된 회다★ 나간 것은 아는 사실이라 실패 갈래의 「지금은 확인하지 못했습니다」를
  //   그대로 옮겨 오지 않는다 — 접수 문구에 그 말이 서면 고객은 안 나간 줄로 읽는다.
  it('접수 문구는 「접수됐는지 확인하지 못했다」고 말하지 않는다', () => {
    const s = orderManageNotice({ isMock: true, assetClass: 'us_stock', brokerType: 'kis' })
    expect(s).not.toContain('접수됐는지')
    expect(s).not.toContain('확인하지 못했습니다')
  })

  // ★머리말이 세 갈래에서 같은 사실을 말한다★ 답 받음·조회 중·못 물어봄이 번갈아
  //   다른 말을 하면 한 화면이 스스로 뒤집힌다.
  it('칸을 물은 KIS 모의투자 회도 같은 머리말을 쓴다', () => {
    for (const panel of [
      { kind: 'ready' as const, title: '증권사 미체결 주문' },
      { kind: 'asking' as const, title: '증권사 미체결 주문' },
    ]) {
      const s = orderManageNotice({ isMock: true, assetClass: 'us_stock', brokerType: 'kis', openOrdersPanel: panel })
      expect(s).toContain('모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다')
      expect(s).toContain('증권사 미체결 주문')
    }
  })

  // ★제품 안 엔진은 한 글자도 안 바뀐다★ 거기서는 「확인할 곳이 없다」가 참이다.
  it('제품 안 가상엔진은 어느 갈래도 KIS 모의투자 머리말을 쓰지 않는다', () => {
    for (const p of [
      { isMock: true, venue: 'exchange' as const, assetClass: 'crypto' },
      { isMock: true, venue: 'exchange' as const, assetClass: 'spot' },
      { isMock: true, venue: 'exchange' as const, assetClass: 'futures' },
      { isMock: true, venue: 'broker' as const, assetClass: 'stock', brokerType: 'mock' },
    ]) {
      const s = orderManageNotice(p)
      expect(s).not.toContain('모의투자 서버로 실제 주문이 나갑니다')
      // 「즉시 확정」 은 `MockBroker` 가 오는 회(코인·mock 국내주식)에만 쓴다.
      const ccxt = p.assetClass === 'spot' || p.assetClass === 'futures'
      expect(s?.includes(PAPER_ENGINE_SETTLED_TEXT)).toBe(!ccxt)
    }
  })

  it('자산군을 못 받은 회는 종전처럼 침묵한다', () => {
    expect(orderManageNotice({ isMock: true })).toBeNull()
    expect(orderManageNotice({ isMock: true, assetClass: '' })).toBeNull()
  })

  it('실계좌·모르는 회는 한 글자도 안 바뀐다', () => {
    expect(orderManageNotice({ isMock: false, venue: 'exchange', assetClass: 'crypto' }))
      .toBe('정정·취소는 거래소 앱에서 해주세요 — 이 주문은 이 프로그램 「미체결」 표에 뜨지 않습니다')
    expect(orderManageNotice({ isMock: null, assetClass: 'crypto' })).toBeNull()
  })

  // ★칸이 실제로 서 있는 회는 앞 회차 문구가 이긴다★ 「없다」고 말하면 거짓이다.
  it('물어봐서 답이 온 칸이 있으면 그 칸을 가리킨다(종전 그대로)', () => {
    const s = orderManageNotice({ ...paper, assetClass: 'crypto', openOrdersPanel: '거래소 미체결 주문' })
    expect(s).toContain('「거래소 미체결 주문」 칸')
    expect(s).not.toContain(PAPER_ENGINE_SETTLED_TEXT)
  })

  it('접수 토스트 전체에 그 한 줄이 실린다', () => {
    const r = orderAcceptedText({
      kind: 'buy', venue: 'exchange', head: '매수 주문 접수', orderId: 'p-1',
      isMock: true, assetClass: 'crypto', brokerType: 'upbit',
    })
    expect(r.kind).toBe('ok')
    expect(r.msg).toContain(PAPER_ENGINE_SETTLED_TEXT)
  })
  // ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ — 서버가 **재서 실어 보낸** 값이 있으면 단정한다 ────
  //
  // ★근거(2026-09-18 · 소스로 셌다 · 추측 0건)★ 위 세 갈래는 **칸이 답한 뒤에야**
  //   갈린다. 그런데 접수 토스트가 서는 순간 그 칸은 방금 다시 묻기 시작한 참이라
  //   (`CoinOrderPanel` 이 주문 뒤 목록을 새로 부른다) testnet 에 붙은 고객도
  //   「사유 문장으로 답할 수 있습니다」 라는 **애매한 말**을 들었다 — 폰이 같은
  //   자리에서 겪던 바로 그 결함이다(`50a42c490` 이 폰만 고쳤다).
  //   그 회차가 백엔드 주문 응답에 `sandbox` 한 값을 실어 뒀다
  //   (`instances.py` · `instance_open_orders.adapter_sandbox_state`) — PC 도 그 값을
  //   읽으면 칸의 답을 기다리지 않고 단정할 수 있다(다시 묻는 배선 0곳).
  it('testnet 에 붙은 회는 칸이 조회 중이어도 단정한다', () => {
    for (const ac of ['spot', 'futures']) {
      const s = orderManageNotice({
        ...paper, assetClass: ac, sandbox: true,
        openOrdersPanel: { kind: 'asking', title: '미체결 주문' },
      })
      expect(s).toContain('모의투자여도 거래소 testnet 으로 실제 주문이 나갑니다')
      // ★애매한 말이 사라진다★ 이 회차가 고치려던 바로 그 문장이다.
      expect(s).not.toContain('사유 문장으로 답할 수 있습니다')
      expect(s).not.toContain(PAPER_ENGINE_CCXT_NO_LEDGER_TEXT)
      // 칸은 아직 묻는 중이라는 사실은 그대로 적는다(§178 — 「볼 수 있다」고 하지 않는다).
      expect(s).toContain('아래 「미체결 주문」 칸에서 지금 조회하고 있습니다')
    }
  })

  // ★못 붙은 회도 «둘 중 하나» 라고 하지 않는다★ 그 칸은 이 계좌에 사유 문장만
  //   답한다(라우트의 `is_paper and not adapter_is_sandbox`) — 결과가 정해져 있다.
  it('거래소에 못 붙은 회는 칸이 조회 중이어도 「확인할 곳이 없다」고 말한다', () => {
    for (const ac of ['spot', 'futures']) {
      const s = orderManageNotice({
        ...paper, assetClass: ac, sandbox: false,
        openOrdersPanel: { kind: 'asking', title: '미체결 주문' },
      })
      expect(s).toContain(PAPER_ENGINE_CCXT_NO_LEDGER_TEXT)
      expect(s).not.toContain('사유 문장으로 답할 수 있습니다')
      expect(s).not.toContain('testnet 으로 실제 주문이 나갑니다')
    }
  })

  // ★칸을 못 받았어도 testnet 이라는 사실은 말한다 — 없는 칸을 가리키지는 않는다(§178)★
  it('칸이 없는 회도 testnet 사실만은 적고, 칸은 가리키지 않는다', () => {
    const s = orderManageNotice({ ...paper, assetClass: 'futures', sandbox: true })
    expect(s).toContain('모의투자여도 거래소 testnet 으로 실제 주문이 나갑니다')
    expect(s).not.toContain('아래 「')
    expect(s).not.toContain(PAPER_ENGINE_CCXT_NO_LEDGER_TEXT)
  })

  // ★«모른다» 를 «아니다» 로 적지 않는다(§178)★ KIS·업비트·MockBroker 처럼 그 속성이
  //   없는 어댑터에 서버는 `null` 을 준다 — 그 회는 종전 문장 **글자 그대로**다.
  it('sandbox 를 모르는 회는 한 글자도 안 바뀐다', () => {
    for (const sandbox of [null, undefined]) {
      for (const panel of [
        { kind: 'asking' as const, title: '미체결 주문' },
        null,
      ]) {
        const withVal = orderManageNotice({ ...paper, assetClass: 'spot', sandbox, openOrdersPanel: panel })
        const without = orderManageNotice({ ...paper, assetClass: 'spot', openOrdersPanel: panel })
        expect(withVal).toBe(without)
      }
    }
  })

  // ★제품 안 엔진이 아닌 계좌는 이 값을 보지 않는다★ 실계좌·KIS 모의·모의 코인에
  //   이 값이 섞여 들어와도 문장이 바뀌면 안 된다(서버는 그 회에 `null` 을 주지만,
  //   값이 오더라도 갈래가 열리지 않는다는 것을 못박는다).
  it('실계좌·KIS 모의·모의 코인은 sandbox 값이 와도 안 바뀐다', () => {
    for (const p of [
      { isMock: false as const, venue: 'exchange' as const, assetClass: 'crypto' },
      { isMock: true as const, venue: 'broker' as const, assetClass: 'us_stock', brokerType: 'kis' },
      { isMock: true as const, venue: 'exchange' as const, assetClass: 'crypto', brokerType: 'upbit' },
    ]) {
      expect(orderManageNotice({ ...p, sandbox: true })).toBe(orderManageNotice(p))
      expect(orderManageNotice({ ...p, sandbox: false })).toBe(orderManageNotice(p))
    }
  })

  it('접수 토스트 전체에 그 단정이 실린다', () => {
    const r = orderAcceptedText({
      kind: 'buy', venue: 'exchange', head: '매수 주문 접수', orderId: 'f-1',
      isMock: true, assetClass: 'futures', brokerType: 'binance', sandbox: true,
      openOrdersPanel: { kind: 'asking', title: '미체결 주문' },
    })
    expect(r.kind).toBe('ok')
    expect(r.sent).toBe(true)
    expect(r.msg).toContain('주문번호 f-1')
    expect(r.msg).toContain('모의투자여도 거래소 testnet 으로 실제 주문이 나갑니다')
    expect(r.msg).not.toContain('사유 문장으로 답할 수 있습니다')
  })
})

describe('인메모리 모의가 «이미 체결한» 회 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹', () => {
  const paper = { isMock: true as const, venue: 'exchange' as const, brokerType: 'binance' }

  // ★고객이 겪던 실패★ 인메모리 모의 현물은 접수 즉시 전량 체결인데, 화면은
  //   「접수됐는지 확인할 곳이 없습니다」 로 끝났다 — 빈 미체결 칸을 보고 한 번 더 냈다.
  it('체결 수량을 받은 회는 «이미 체결됐다» 고 말한다', () => {
    const s = orderManageNotice({ ...paper, assetClass: 'spot', sandbox: false, filled: 0.5 })
    expect(s).toContain('접수 즉시 체결했습니다(체결 수량 0.5개)')
    expect(s).toContain('걸려 있는 주문이 아니라 그 칸에 뜨지 않는 것이 맞습니다')
    // 종전의 «덜 말하는» 문장은 이 회에 더 이상 서지 않는다.
    expect(s).not.toContain(PAPER_ENGINE_CCXT_NO_LEDGER_TEXT)
    // ★문장을 여기서 다시 짓지 않는다★ 화면이 쓰는 그 한 벌을 그대로 견준다.
    expect(s).toContain(paperEngineCcxtFilledText(0.5, null, 'spot'))
  })

  // ★«안 나갔다» 로 읽히지 않게 한다★ 이 회는 거래소에 못 닿은 것이 사실이므로
  //   그 사실도 함께 적는다 — 둘 다 참이다(§178).
  it('거래소에 못 닿았다는 사실도 함께 적는다', () => {
    const s = orderManageNotice({ ...paper, assetClass: 'spot', sandbox: false, filled: 2 })
    expect(s).toContain('거래소에 묻지 못했습니다')
  })

  // ★모르는 회를 «체결» 로 적지 않는다(§178)★ 모의 «선물» 은 `filled` 키가 아예 없어
  //   서버가 `null` 을 준다 — 그 회는 종전 문장 **글자 그대로**다.
  it('체결 수량을 모르거나 0 인 회는 한 글자도 안 바뀐다', () => {
    const base = orderManageNotice({ ...paper, assetClass: 'futures', sandbox: false })
    for (const filled of [null, undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const s = orderManageNotice({ ...paper, assetClass: 'futures', sandbox: false, filled })
      expect(s).toBe(base)
      expect(s).toContain(PAPER_ENGINE_CCXT_NO_LEDGER_TEXT)
      expect(s).not.toContain('접수 즉시 체결했습니다')
    }
  })

  // ★testnet 에 붙은 회는 이 말을 하지 않는다★ 그 주문은 거래소에 살아 있고,
  //   그 칸이 진짜 목록으로 답한다 — 「이 프로그램 안에서 체결됐다」는 거짓이다.
  it('testnet 에 붙은 회는 체결 수량이 와도 종전 문장 그대로다', () => {
    const s = orderManageNotice({ ...paper, assetClass: 'spot', sandbox: true, filled: 0.5 })
    expect(s).toContain('모의투자여도 거래소 testnet 으로 실제 주문이 나갑니다')
    expect(s).not.toContain('접수 즉시 체결했습니다')
  })

  // ★sandbox 를 «모르는» 회도 그대로다★ 인메모리인지 testnet 인지 못 갈랐으면
  //   「이 프로그램 안에서 체결됐다」고 단정할 근거가 없다.
  it('sandbox 를 모르는 회는 체결 수량이 와도 종전 문장 그대로다', () => {
    for (const sandbox of [null, undefined]) {
      const withVal = orderManageNotice({ ...paper, assetClass: 'spot', sandbox, filled: 0.5 })
      const without = orderManageNotice({ ...paper, assetClass: 'spot', sandbox })
      expect(withVal).toBe(without)
      expect(withVal).not.toContain('접수 즉시 체결했습니다')
    }
  })

  // ★실계좌는 이 갈래에 들어오지 않는다★ 실계좌 문구는 종전 그대로여야 한다.
  it('실계좌는 체결 수량이 와도 종전 문장 그대로다', () => {
    const withVal = orderManageNotice({ isMock: false, venue: 'exchange', assetClass: 'spot', filled: 3 })
    const without = orderManageNotice({ isMock: false, venue: 'exchange', assetClass: 'spot' })
    expect(withVal).toBe(without)
  })

  it('접수 토스트 전체에 그 단정이 실린다', () => {
    const r = orderAcceptedText({
      kind: 'buy', venue: 'exchange', head: '매수 주문 접수', orderId: 'mock-spot-buy-BTC/USDT',
      isMock: true, assetClass: 'spot', brokerType: 'binance', sandbox: false, filled: 0.5,
    })
    expect(r.kind).toBe('ok')
    expect(r.sent).toBe(true)
    expect(r.msg).toContain('주문번호 mock-spot-buy-BTC/USDT')
    expect(r.msg).toContain('접수 즉시 체결했습니다(체결 수량 0.5개)')
    expect(r.msg).not.toContain('접수됐는지 이 프로그램에서 확인할 곳이 없습니다')
  })
})

describe('그 체결이 «얼마에» 됐는가 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²ᵃ', () => {
  const paper = {
    isMock: true as const, venue: 'exchange' as const, brokerType: 'binance',
    assetClass: 'spot', sandbox: false as const,
  }

  // ★고객이 겪던 실패★ 백엔드는 `104b13a70` 부터 체결단가를 실어 보내는데 PC 화면이
  //   한 곳에서도 안 읽어, 접수 문구는 「체결 수량 0.5」 로 끝났다 — 고객은 방금 체결된
  //   주문이 **얼마에** 됐는지 이 프로그램 어디에서도 볼 수 없었다.
  it('잰 단가가 오면 수량 옆에 단가를 적는다', () => {
    const s = orderManageNotice({ ...paper, filled: 0.5, filledPrice: 27123.45, quote: 'USDT' })
    expect(s).toContain('접수 즉시 체결했습니다(체결 수량 0.5개 · 체결단가 27,123.45 USDT)')
    expect(s).toContain(paperEngineCcxtFilledText(0.5, { price: 27123.45, quote: 'USDT' }, 'spot'))
  })

  // ★단위를 넘겨짚지 않는다(§178)★ 「27,123.45」 를 임의로 원·달러로 읽게 두지 않는다.
  it('단위를 못 받으면 수만 적는다', () => {
    const s = orderManageNotice({ ...paper, filled: 0.5, filledPrice: 27123.45 })
    expect(s).toContain('체결단가 27,123.45)')
    expect(s).not.toContain('USDT')
    expect(s).not.toContain('KRW')
  })

  // ★0 은 «잰 값» 이 아니다★ 백엔드가 이미 같은 기준으로 `null` 을 준다(`104b13a70`).
  //   화면이 0 을 적으면 「0 에 체결됐다」는 거짓말이 된다.
  it('못 잰 회(0·null·NaN)는 종전 문구와 글자까지 같다', () => {
    const base = orderManageNotice({ ...paper, filled: 0.5 })
    expect(base).toContain('접수 즉시 체결했습니다(체결 수량 0.5개)')
    for (const filledPrice of [0, -1, null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(orderManageNotice({ ...paper, filled: 0.5, filledPrice, quote: 'USDT' })).toBe(base)
    }
  })

  // ★코인 단가는 자리를 줄이면 「0」 이 된다★ 0.00001234 USDT 짜리가 실제로 있다.
  it('소수점 아래를 버리지 않는다', () => {
    const s = orderManageNotice({ ...paper, filled: 1000, filledPrice: 0.00001234, quote: 'USDT' })
    expect(s).toContain('체결단가 0.00001234 USDT')
  })

  // ★체결 수량을 모르는 회에는 단가만 따로 적지 않는다★ 그 회는 «이미 체결됐다» 는
  //   갈래 자체가 열리지 않는다(모의 선물 — `filled` 키가 없다).
  it('체결 수량이 없으면 단가가 와도 갈래가 열리지 않는다', () => {
    const base = orderManageNotice({ ...paper, assetClass: 'futures' })
    const s = orderManageNotice({ ...paper, assetClass: 'futures', filledPrice: 27123.45, quote: 'USDT' })
    expect(s).toBe(base)
    expect(s).not.toContain('체결단가')
  })

  // ★testnet 에 붙은 회·실계좌는 이 자리에 오지 않는다★ 종전 문구 그대로여야 한다.
  it('testnet·실계좌는 단가가 와도 종전 문장 그대로다', () => {
    for (const p of [
      { ...paper, sandbox: true as const },
      { isMock: false as const, venue: 'exchange' as const, assetClass: 'spot' },
    ]) {
      const withVal = orderManageNotice({ ...p, filled: 0.5, filledPrice: 27123.45, quote: 'USDT' })
      const without = orderManageNotice({ ...p, filled: 0.5 })
      expect(withVal).toBe(without)
      expect(withVal).not.toContain('체결단가')
    }
  })

  it('접수 토스트 전체에 그 단가가 실린다', () => {
    const r = orderAcceptedText({
      kind: 'buy', venue: 'exchange', head: '매수 주문 접수', orderId: 'mock-spot-buy-BTC/USDT',
      isMock: true, assetClass: 'spot', brokerType: 'binance', sandbox: false,
      filled: 0.5, filledPrice: 27123.45, quote: 'USDT',
    })
    expect(r.kind).toBe('ok')
    expect(r.msg).toContain('체결 수량 0.5개 · 체결단가 27,123.45 USDT')
  })
})

describe('체결 «수량» 에도 단위가 붙는다 — 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵇ¹', () => {
  const paper = {
    isMock: true as const, venue: 'exchange' as const, brokerType: 'binance',
    assetClass: 'spot', sandbox: false as const,
  }

  // ★고객이 겪던 실패★ 폰은 `e16a3bd80` 부터 「3주」·「0.5개」 를 적는데 PC 의 이
  //   자리만 「체결 수량 0.5」 로 끝났다 — 같은 체결을 두 앱으로 본 고객이 한쪽에서만
  //   단위를 읽었고, 3주와 3개가 PC 화면에서 같은 글자였다.
  it('모의 현물 접수 문구가 수량에 단위를 적는다', () => {
    expect(paperEngineCcxtFilledText(0.5, null, 'spot')).toContain('체결 수량 0.5개')
    expect(paperEngineCcxtFilledText(3, null, 'stock')).toContain('체결 수량 3주')
    expect(paperEngineCcxtFilledText(2, null, 'kr_futures')).toContain('체결 수량 2계약')
  })

  // ★모르면 지어내지 않는다(§178)★ 자산군을 못 받은 회에 「개」 를 기본값으로 붙이면
  //   미국주식 3주가 「3개」 가 된다 — `fillQtyText` 가 그 갈래를 가르는 함수다.
  it('자산군을 못 받은 회는 단위 없이 수만 적는다', () => {
    for (const ac of [null, undefined, '', '   ']) {
      expect(paperEngineCcxtFilledText(0.5, null, ac)).toContain('체결 수량 0.5')
      expect(paperEngineCcxtFilledText(0.5, null, ac)).not.toContain('0.5개')
    }
  })

  // ★배선★ 문구를 짓는 곳이 아니라 **부르는 곳**이 자산군을 흘려야 화면이 바뀐다.
  it('접수 갈래가 그 계좌의 자산군을 문구까지 흘린다', () => {
    expect(orderManageNotice({ ...paper, filled: 0.5 }))
      .toContain('접수 즉시 체결했습니다(체결 수량 0.5개)')
    expect(orderManageNotice({ ...paper, assetClass: 'futures', filled: 1 }))
      .toContain('접수 즉시 체결했습니다(체결 수량 1개)')
    // ★이 화면에는 «모르는 회» 가 오지 않는다 — 지어낸 갈래가 아니라 재고 적는다★
    //   `orderManageNotice` 는 자산군이 없으면 문구 자체를 세우지 않는다(`knowsAccount`).
    //   단위 없는 갈래는 함수 쪽 시험이 못질한다(위 «자산군을 못 받은 회»).
    expect(orderManageNotice({ ...paper, assetClass: undefined, filled: 0.5 })).toBeNull()
  })

  // ★PC·폰이 같은 글자를 쓴다★ 표기를 새로 짓지 않고 체결 카드의 한 벌을 그대로
  //   부른다(`check_qty_text_parity.py` 가 두 사본이 갈라지지 않는지 잰다).
  it('체결 카드와 같은 한 벌로 적는다 — 새 표기가 아니다', () => {
    for (const [qty, ac] of [[0.5, 'spot'], [3, 'stock'], [1, 'futures']] as const) {
      expect(paperEngineCcxtFilledText(qty, null, ac)).toContain(`체결 수량 ${fillQtyText(qty, ac)}`)
    }
  })

  // ★안 바뀌는 자리★ 단가 갈래는 앞 회차 글자 그대로다(수량 뒤에만 단위가 붙는다).
  it('단가 문구는 한 글자도 안 바뀐다', () => {
    expect(paperEngineCcxtFilledText(0.5, { price: 27123.45, quote: 'USDT' }, 'spot'))
      .toContain('체결단가 27,123.45 USDT')
    expect(paperEngineCcxtFilledText(0.5, { price: 27123.45 }, 'spot'))
      .toContain('체결단가 27,123.45)')
  })
})

// ── 조각 ᵈʳᵛ-a¹ᶜ (2026-09-20) ────────────────────────────────────────────────
//   Alpaca 모의 해외주식은 **실제 paper 서버로 나가는데** 「증권사 미체결 주문」 칸이
//   `adapter_no_open_orders` 로만 답한다(`items: null`). 여태 이 회는 KIS 모의투자
//   갈래로 떨어져 「그 칸을 잠시 뒤 다시 보세요」를 들었다 — 기다려도 안 뜨는 빈 칸을
//   본 고객이 「안 나갔구나」로 읽고 한 번 더 냈다.
//   ★시험은 «문구» 가 아니라 «주장» 을 잰다★ 가리키지 않는 것과, 나갔다는 사실을
//   여전히 말하는 것을 함께 본다.
describe('Alpaca 모의 해외주식 — 없는 칸으로 고객을 보내지 않는다', () => {
  const alpaca = { isMock: true, assetClass: 'us_stock', brokerType: 'alpaca' as const }

  it('접수 갈래는 그 칸을 «다시 보라» 고 하지 않는다', () => {
    const s = orderManageNotice(alpaca)
    expect(s).not.toContain('잠시 뒤 다시 보세요')
    expect(s).not.toContain('칸에서 볼 수 있습니다')
    expect(s).not.toContain('칸에서 확인해 주세요')
  })

  it('그래도 «나갔다» 는 사실과 «안 나갔다는 뜻이 아니다» 는 함께 말한다', () => {
    const s = orderManageNotice(alpaca)
    expect(s).toContain('모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다')
    expect(s).toContain('미체결 조회가 없어')
    expect(s).toContain('안 나갔다는 뜻이 아닙니다')
  })

  // ★칸이 답을 주는 중이어도 결과는 정해져 있다★ `asking`·`ready` 로도 안 가리킨다.
  it('칸 상태와 무관하게 같은 말을 한다', () => {
    for (const panel of [
      undefined,
      { kind: 'asking' as const, title: '증권사 미체결 주문' },
      { kind: 'ready' as const, title: '증권사 미체결 주문' },
    ]) {
      const s = orderManageNotice({ ...alpaca, openOrdersPanel: panel })
      expect(s).not.toContain('잠시 뒤 다시 보세요')
      expect(s).toContain('미체결 조회가 없어')
    }
  })

  // ★kis_us 는 한 글자도 안 바뀐다★ 그 칸은 진짜로 답한다.
  it('kis_us 모의는 종전 그대로 그 칸을 가리킨다', () => {
    const s = orderManageNotice({ isMock: true, assetClass: 'us_stock', brokerType: 'kis_us' })
    expect(s).toContain(`아래 「${openOrdersTitle('us_stock')}」 칸을 잠시 뒤 다시 보세요`)
  })

  // ★한 화면이 스스로 뒤집히지 않게 실패·모름 갈래도 같은 말을 한다★
  it('실패·모름 갈래(`orderCheckLedgerNote`)도 그 칸을 가리키지 않는다', () => {
    const s = orderCheckLedgerNote(alpaca)
    expect(s).not.toContain('잠시 뒤 다시 보세요')
    expect(s).not.toContain('칸에서 확인해 주세요')
    expect(s).not.toContain('칸에서 지금 조회하고 있습니다')
    expect(s).toContain('모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다')
    expect(s).toContain('안 나갔다는 뜻이 아닙니다')
  })
})
