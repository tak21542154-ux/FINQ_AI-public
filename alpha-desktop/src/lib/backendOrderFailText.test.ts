import { describe, it, expect } from 'vitest'
import { orderResultParts } from './orderResultWarning'
import { COIN_OPEN_ORDERS_TITLE, openOrdersTitle } from './coinOpenOrders'
import {
  backendOrderFailText,
  backendOrderRejectText,
  isOrderNotSentMessage,
  orderCheckLedgerNote,
  orderCheckPanelFor,
  orderNotSentText,
  LIVE_ORDER_UNKNOWN_HEAD,
  orderReasonSaysUnknown,
  ORDER_UNKNOWN_TAIL,
  MOCK_ORDER_UNKNOWN_TAIL,
  MOCK_ORDER_UNKNOWN_HEAD,
} from './backendOrderFailText'
import { NETWORK_FAIL_CAUSE } from './apiErrorText'

// 실제로 던져지는 문장만 넣는다 — 지어낸 형태로 검사하지 않는다.
// ⓐ apiFetch(api/backend.ts:246): `${path} → ${status}: ${text || statusText}`
// ⓑ timedFetch(api/backend.ts:189): POST 타임아웃 문장
// ⓒ fetch 자체 실패: TypeError('Failed to fetch')

describe('backendOrderFailText — 해외주식 주문 실패 사유', () => {
  it('ⓑ 타임아웃은 「실패」라고 단정하지 않는다 (접수됐을 수 있다)', () => {
    const e = new Error(
      '서버가 5초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.',
    )
    const t = backendOrderFailText({ kind: 'buy', error: e })
    expect(t).toContain('알 수 없습니다')
    expect(t).toContain('체결내역')
    expect(t).toContain('이중 주문')
    expect(t).not.toContain('오류가 발생했습니다')
  })

  it('ⓒ 네트워크 끊김은 증권사가 아니라 핀큐 서버를 가리킨다', () => {
    const t = backendOrderFailText({ kind: 'sell', error: new TypeError('Failed to fetch') })
    expect(t).toContain('핀큐 서버')
    expect(t).toContain('증권사 문제가 아닙니다')
  })

  it('ⓐ 백엔드 detail 을 그대로 보여 준다 (400)', () => {
    const e = new Error('/api/instances/12/order → 400: {"detail":"지정가는 price 필요"}')
    const t = backendOrderFailText({ kind: 'buy', error: e })
    expect(t).toContain('지정가는 price 필요')
    expect(t).toContain('HTTP 400')
  })

  it('ⓐ 500 은 연결 문제가 아님을 밝힌다 — 어댑터 생성 실패 사유 보존', () => {
    const e = new Error(
      '/api/instances/12/order → 500: {"detail":"kis 어댑터 생성 실패 — API 키/Secret 확인 필요 (is_mock=False)"}',
    )
    const t = backendOrderFailText({ kind: 'buy', error: e })
    expect(t).toContain('API 키/Secret 확인 필요')
    expect(t).toContain('연결 문제가 아닙니다')
  })

  it('ⓐ 404 인스턴스 없음도 사유가 남는다', () => {
    const e = new Error('/api/instances/99/order → 404: {"detail":"인스턴스를 찾을 수 없습니다."}')
    expect(backendOrderFailText({ kind: 'sell', error: e })).toContain('인스턴스를 찾을 수 없습니다')
  })

  it('401 은 로그인 만료로 안내한다', () => {
    const e = new Error('/api/instances/12/order → 401: {"detail":"Not authenticated"}')
    const t = backendOrderFailText({ kind: 'buy', error: e })
    expect(t).toContain('로그인이 만료')
  })

  it('detail 이 문자열이 아니면(422 배열) 지어내지 않고 상태코드만 말한다', () => {
    const e = new Error('/api/instances/12/order → 422: {"detail":[{"loc":["body"],"msg":"x"}]}')
    const t = backendOrderFailText({ kind: 'buy', error: e })
    expect(t).toContain('HTTP 422')
    expect(t).not.toContain('undefined')
    expect(t).not.toContain('loc')
  })

  it('HTML 통짜 응답은 사유가 아니다 — 본문을 토스트에 쏟지 않는다', () => {
    const e = new Error('/api/instances/12/order → 502: <html><body>Bad Gateway</body></html>')
    const t = backendOrderFailText({ kind: 'buy', error: e })
    expect(t).toContain('HTTP 502')
    expect(t).not.toContain('<html>')
  })

  it('어느 갈래도 아니면 원문을 살리되 「오류가 발생했습니다」로 덮지 않는다', () => {
    const t = backendOrderFailText({ kind: 'buy', error: new Error('무언가 이상하다') })
    expect(t).toContain('무언가 이상하다')
  })

  it('ⓓ ok:false 인데 message 가 비면 사유를 지어내지 않는다', () => {
    const t = backendOrderRejectText({ kind: 'sell', message: '' })
    expect(t).toContain('사유를 주지 않았습니다')
    expect(t).toContain('체결내역')
  })

  it('ⓓ message 가 있으면 그대로 쓴다', () => {
    expect(backendOrderRejectText({ kind: 'buy', message: '주문가능금액 부족' })).toContain('주문가능금액 부족')
  })
  it('코인(거래소)은 「증권사」가 아니라 「거래소」를 말한다 — 없는 증권사 연결을 찾게 하지 않는다', () => {
    const net = backendOrderFailText({ kind: 'buy', venue: 'exchange', error: new TypeError('Failed to fetch') })
    expect(net).toContain('거래소 문제가 아닙니다')
    expect(net).not.toContain('증권사')

    const rej = backendOrderRejectText({ kind: 'sell', venue: 'exchange', message: '' })
    expect(rej).toContain('거래소 연결 상태')
    expect(rej).not.toContain('증권사')
  })

  it('venue 를 안 주면 종전 해외주식 문구 그대로다(기존 호출부 무변경)', () => {
    expect(backendOrderFailText({ kind: 'buy', error: new TypeError('Failed to fetch') })).toContain('증권사 문제가 아닙니다')
    expect(backendOrderRejectText({ kind: 'sell', message: '' })).toContain('증권사 연결 상태')
  })

  it('label 을 주면 화면 버튼과 같은 말을 쓴다(코인 선물의 「매수 · 롱」)', () => {
    const t = backendOrderFailText({ kind: 'buy', label: '매수 · 롱', error: new Error('/api/instances/12/order → 400: {"detail":"수량 부족"}') })
    expect(t.startsWith('매수 · 롱 실패')).toBe(true)
    expect(t).toContain('수량 부족')
    expect(t).not.toContain('/api/instances')
    expect(t).not.toContain('detail')
  })

  it('label 이 공백뿐이면 기본 라벨로 돌아간다', () => {
    expect(backendOrderFailText({ kind: 'sell', label: '   ', error: new Error('x') }).startsWith('매도 실패')).toBe(true)
  })
})

// ⓔ 국내 선물옵션 — 백엔드가 200 + ok:false 로 「(주문 미전송)」을 준다.
//    원문은 kis_derivatives_broker.py:272~278 이 만드는 그 문장 그대로다.
const NOT_SENT =
  '선물옵션 실주문 미검증 — 실키(선물옵션 계좌)·장중 검증 후 _LIVE_ORDER_ENABLED 활성화 필요. (주문 미전송)'

describe('orderNotSentText — 선물옵션 실주문 게이트', () => {
  it('어댑터가 준 원문을 미전송 갈래로 알아본다', () => {
    expect(isOrderNotSentMessage(NOT_SENT)).toBe(true)
    expect(isOrderNotSentMessage('선물옵션 실주문 경로 비활성(미검증)')).toBe(true)
  })

  it('빈 message 나 다른 사유는 미전송 갈래가 아니다', () => {
    expect(isOrderNotSentMessage('')).toBe(false)
    expect(isOrderNotSentMessage(null)).toBe(false)
    expect(isOrderNotSentMessage('증거금이 부족합니다')).toBe(false)
  })

  it('내부 변수명을 고객 화면에 내지 않는다', () => {
    const t = orderNotSentText({ kind: 'buy', label: '매수 · 진입' })
    expect(t).not.toContain('_LIVE_ORDER_ENABLED')
    expect(t).not.toContain('미검증')
  })

  it('주문이 나가지 않았다고 말하고, 확인할 필요 없는 곳으로 보내지 않는다', () => {
    const t = orderNotSentText({ kind: 'sell', label: '매도 · 진입(숏)' })
    expect(t.startsWith('매도 · 진입(숏) 주문이 전송되지 않았습니다')).toBe(true)
    expect(t).toContain('아무것도 남지 않습니다')
    expect(t).not.toContain('증권사 연결')
  })

  it('label 이 없으면 기본 라벨을 쓴다', () => {
    expect(orderNotSentText({ kind: 'buy' }).startsWith('매수 주문이 전송되지')).toBe(true)
  })

  // ★고객이 «내 키를 넣으면 되겠구나» 로 읽을 말을 남기지 않는다 (2026-09-20)★
  //   막는 것은 `kis_derivatives_broker.py:42` 의 모듈 상수 `_LIVE_ORDER_ENABLED`
  //   이고 `_place()` 는 고객의 키를 한 번도 보지 않는다. 종전 문구
  //   「(실계좌 검증 단계)」는 [매수] 를 방금 누른 사람에게 «내 실계좌가 아직 안
  //   붙어서 그렇다» 로 읽혔고, 그 오해의 대가는 **실계좌 앱키·시크릿 입력**이다.
  it('키를 넣으면 열린다는 뜻으로 읽힐 말을 하지 않는다', () => {
    const t = orderNotSentText({ kind: 'buy' })
    expect(t).not.toContain('실계좌 검증')
    expect(t).not.toContain('실키')
    expect(t).not.toContain('연동 후')
    // 그리고 «연동해도 같다» 는 사실을 그 자리에서 말한다.
    expect(t).toContain('앱키를 연동하셔도 지금은 같습니다')
  })
})

// ────────────────────────────────────────────────────────────────────────────
// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³ — 「체결내역을 확인해주세요」가 가리키던 표에 이 주문은 0건이다.
// 이 파일을 부르는 세 패널은 전부 `placeInstanceOrder`(해외주식·코인·파생) 갈래이고,
// 이 프로그램의 「체결」·「미체결」 표는 키움 브리지 국내주식만 본다
// (`orderListState.ORDER_LIST_SCOPE_NOTE` 가 같은 사실을 적는다).
// ────────────────────────────────────────────────────────────────────────────

const TIMEOUT_ERR = new Error(
  '서버가 5초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.',
)

describe('orderCheckLedgerNote — 어디서 확인하나', () => {
  it('모르면 아무 말도 하지 않는다(종전 호출부 무변경)', () => {
    expect(orderCheckLedgerNote({})).toBeNull()
    expect(orderCheckLedgerNote({ isMock: null })).toBeNull()
  })

  it('실계좌는 밖(증권사·거래소 앱)을 가리키고, 이 프로그램 표에는 없다고 말한다', () => {
    const t = orderCheckLedgerNote({ isMock: false })!
    expect(t).toContain('증권사 앱의 체결내역')
    expect(t).toContain('이 프로그램 「체결」·「미체결」 표에 뜨지 않습니다')

    const coin = orderCheckLedgerNote({ venue: 'exchange', isMock: false })!
    expect(coin).toContain('거래소 앱의 체결내역')
    expect(coin).not.toContain('증권사')
  })

  it('모의 계좌는 밖에도 없다 — 없는 곳으로 보내지 않는다(§178)', () => {
    const t = orderCheckLedgerNote({ venue: 'exchange', isMock: true })!
    expect(t).toContain('확인할 곳이 없습니다')
    expect(t).toContain('안 나갔다는 뜻이 아닙니다') // 「안 나갔다」고 단정하지 않는다
    expect(t).not.toContain('거래소 앱의 체결내역에서 해주세요')
  })
})

describe('backendOrderFailText / backendOrderRejectText — 죽은 장부로 보내지 않는다', () => {
  it('ⓑ 타임아웃(이중 주문을 막는 자리)은 실계좌면 증권사 앱을 가리킨다', () => {
    const t = backendOrderFailText({ kind: 'buy', error: TIMEOUT_ERR, isMock: false })
    expect(t).toContain('이중 주문이 될 수 있습니다')
    expect(t).toContain('증권사 앱의 체결내역')
    expect(t).toContain('이 프로그램 「체결」·「미체결」 표에 뜨지 않습니다')
  })

  it('ⓑ 타임아웃 · 모의 계좌는 확인할 곳이 없다고 말한다', () => {
    const t = backendOrderFailText({ kind: 'buy', venue: 'exchange', error: TIMEOUT_ERR, isMock: true })
    expect(t).toContain('이중 주문이 될 수 있습니다')
    expect(t).toContain('확인할 곳이 없습니다')
  })

  it('ⓐ 사유 없는 HTTP 도 같은 곳을 가리킨다', () => {
    // 사유가 «구조적으로 없는» 형태 — FastAPI 422 의 배열형 detail (문자열이 아니다).
    const e = new Error('/api/instances/12/order → 500: {"detail":[]}')
    const t = backendOrderFailText({ kind: 'sell', error: e, isMock: false })
    expect(t).toContain('HTTP 500')
    expect(t).toContain('증권사 앱의 체결내역')
  })

  it('사유를 아는 회에는 한 글자도 안 붙인다 — 답이 나온 자리다', () => {
    const e = new Error('/api/instances/12/order → 400: {"detail":"지정가는 price 필요"}')
    const known = backendOrderFailText({ kind: 'buy', error: e, isMock: false })
    expect(known).toContain('지정가는 price 필요')
    expect(known).not.toContain('이 프로그램 「체결」')

    const rej = backendOrderRejectText({ kind: 'buy', message: '주문가능금액 부족', isMock: false })
    expect(rej).toBe('매수 실패 — 주문가능금액 부족')
  })

  it('ⓓ 모의 계좌에는 「연결 상태를 확인하라」고 하지 않는다 — 그런 연결이 없다', () => {
    const t = backendOrderRejectText({ kind: 'sell', venue: 'exchange', message: '', isMock: true })
    expect(t).toContain('사유를 주지 않았습니다')
    expect(t).toContain('확인할 곳이 없습니다')
    expect(t).not.toContain('연결 상태')
  })

  it('ⓓ 실계좌는 연결 상태와 «어디서 보나» 를 같이 말한다', () => {
    const t = backendOrderRejectText({ kind: 'sell', venue: 'exchange', message: '', isMock: false })
    expect(t).toContain('거래소 연결 상태')
    expect(t).toContain('거래소 앱의 체결내역')
  })

  it('isMock 을 안 주면 네 갈래 모두 종전 문장 글자 그대로다', () => {
    expect(backendOrderFailText({ kind: 'buy', error: TIMEOUT_ERR })).toContain(
      '다시 누르기 전에 체결내역을 먼저 확인해주세요(이중 주문이 될 수 있습니다)',
    )
    expect(
      backendOrderFailText({ kind: 'sell', error: new Error('/api/instances/1/order → 500: {"detail":[]}') }),
    ).toContain('체결내역을 확인해주세요')
    expect(backendOrderFailText({ kind: 'buy', error: new Error('') })).toContain(
      '사유를 알 수 없습니다. 체결내역을 먼저 확인해주세요',
    )
    expect(backendOrderRejectText({ kind: 'sell', message: '' })).toContain(
      '체결내역과 증권사 연결 상태를 확인해주세요',
    )
  })
})

// ────────────────────────────────────────────────────────────────────────────
// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³⁴ — 바로 아래 칸이 답을 들고 있는데 「확인할 곳이 없다」고 말하던 자리.
//
// ★근거★ 주식 모의투자는 KIS 모의투자 **실제 서버**라 미체결이 실재하고 서버가
// 진짜로 답한다(`services/instance_open_orders.PAPER_ENGINE_ASSET_CLASSES` 에
// `stock`·`us_stock` 이 없다). 그 화면에는 「증권사 미체결 주문」 칸이 이미 서서
// 그 주문을 그리고 있었는데, 실패 토스트는 「이 프로그램에서 확인할 곳이
// 없습니다」로 끝났다 — 고객은 같은 주문을 한 번 더 낸다.
// ★칸이 «있다» 가 아니라 «물어봤다» 일 때만 가리킨다★ 폰 ᶜᵖⁿ-b⁶ᵃ¹ 과 같은 규칙.
// ────────────────────────────────────────────────────────────────────────────
describe('orderCheckLedgerNote — 아래 칸이 답을 들고 있으면 앱 밖으로만 내보내지 않는다', () => {
  it('모의 계좌 · 칸이 섰으면 「확인할 곳이 없다」고 하지 않는다', () => {
    const t = orderCheckLedgerNote({ isMock: true, openOrdersPanel: '증권사 미체결 주문' })!
    expect(t).toContain('아래 「증권사 미체결 주문」 칸')
    expect(t).not.toContain('확인할 곳이 없습니다')
    // 모의라 밖에는 없다는 사실은 그대로 남는다.
    expect(t).toContain('모의 계좌라 증권사 앱에도 없습니다')
    // ★체결까지 답하는 칸이 아니다★ 그 한계를 같이 적는다(§178).
    expect(t).toContain('체결된 주문은 그 칸에 없습니다')
  })

  it('실계좌 · 칸이 섰으면 «걸려 있는지» 는 여기서 본다고 덧붙인다', () => {
    const t = orderCheckLedgerNote({ venue: 'exchange', isMock: false, openOrdersPanel: '미체결 주문' })!
    // 체결 확인은 여전히 거래소 앱이다 — 종전 문장이 통째로 남는다.
    expect(t).toContain('거래소 앱의 체결내역에서 해주세요')
    expect(t).toContain('아래 「미체결 주문」 칸')
    expect(t).toContain('체결된 주문은 그 칸에 없습니다')
  })

  it('칸이 없거나 못 물어본 회는 종전 문장 글자 그대로다', () => {
    expect(orderCheckLedgerNote({ isMock: true, openOrdersPanel: null }))
      .toBe(orderCheckLedgerNote({ isMock: true }))
    expect(orderCheckLedgerNote({ isMock: true, openOrdersPanel: '  ' }))
      .toBe(orderCheckLedgerNote({ isMock: true }))
    expect(orderCheckLedgerNote({ isMock: false, openOrdersPanel: '' }))
      .toBe(orderCheckLedgerNote({ isMock: false }))
  })

  it('모의인지 실계좌인지 모르면 칸이 서 있어도 아무 말도 하지 않는다(§178)', () => {
    expect(orderCheckLedgerNote({ openOrdersPanel: '증권사 미체결 주문' })).toBeNull()
    expect(orderCheckLedgerNote({ isMock: null, openOrdersPanel: '미체결 주문' })).toBeNull()
  })

  it('ⓑ 타임아웃 — 이중 주문을 막는 그 한 줄은 그대로 있고, 뒤에 칸을 가리킨다', () => {
    const t = backendOrderFailText({
      kind: 'buy', error: TIMEOUT_ERR, isMock: true, openOrdersPanel: '증권사 미체결 주문',
    })
    expect(t).toContain('다시 누르기 전에 결과를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    expect(t).toContain('아래 「증권사 미체결 주문」 칸')
    expect(t).not.toContain('확인할 곳이 없습니다')
  })

  it('ⓓ 사유 없는 ok:false — 모의는 「연결 상태」를 말하지 않는 규약이 그대로다', () => {
    const t = backendOrderRejectText({
      kind: 'sell', venue: 'exchange', message: '', isMock: true, openOrdersPanel: '미체결 주문',
    })
    expect(t).toContain('아래 「미체결 주문」 칸')
    expect(t).not.toContain('연결 상태')
  })

  it('★경고 절 가르기가 뒤집히지 않는다★ 덧붙인 문장은 그 절을 가져가지 않는다', () => {
    const t = backendOrderFailText({
      kind: 'buy', venue: 'exchange', error: TIMEOUT_ERR, isMock: false,
      openOrdersPanel: '미체결 주문',
    })
    const parts = orderResultParts(t)
    expect(parts.warning).toContain('다시 누르기 전에 결과를 먼저 확인해주세요')
    expect(parts.warning).not.toContain('미체결 주문」 칸')
    expect(parts.body).toContain('아래 「미체결 주문」 칸')
  })
})

// ────────────────────────────────────────────────────────────────────────────
// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³⁴³ — «아직 답이 안 온» 회를 «확인할 곳이 없는» 회와 뭉치지 않는다.
//
// ★그 틈은 순간이 아니다(2026-09-18 · 소스로 쟀다)★ 이 칸의 조회는 `timedFetch` 를
// 타므로 평시 최대 20초(`API_TIMEOUT_MS`), 서버가 자고 있으면 콜드스타트 재시도까지
// 최대 140초다(`COLD_START_TIMEOUT_MS=120_000` · 그 파일이 2026-08-23 실측 64.6초를
// 적어 두었다). 게다가 `loading` 은 화면을 열거나 계좌·자산군을 바꾼 직후 서는
// 상태라 — 막 열고 첫 주문을 내는 바로 그 순간이 이 틈이다.
// 폰은 이 자리를 이미 갈랐다(`pendingOrdersView.pendingScopeAskingTail`).
// ────────────────────────────────────────────────────────────────────────────
describe('orderCheckPanelFor — 칸의 상태를 문구가 쓸 값으로', () => {
  it('답을 받은 회(`list`)는 `ready` 다 — 0건도 답이다', () => {
    expect(orderCheckPanelFor({ kind: 'list', rows: [] }, '증권사 미체결 주문'))
      .toEqual({ kind: 'ready', title: '증권사 미체결 주문' })
  })

  it('기다리는 회(`loading`)는 `asking` 이다', () => {
    expect(orderCheckPanelFor({ kind: 'loading' }, '미체결 주문'))
      .toEqual({ kind: 'asking', title: '미체결 주문' })
  })

  it('못 물어본 회(`unknown`)·칸이 없는 회(`idle`·null)는 가리키지 않는다(§178)', () => {
    expect(orderCheckPanelFor({ kind: 'unknown', note: '모의 계좌입니다' }, '미체결 주문')).toBeNull()
    expect(orderCheckPanelFor({ kind: 'idle' }, '미체결 주문')).toBeNull()
    expect(orderCheckPanelFor(null, '미체결 주문')).toBeNull()
    expect(orderCheckPanelFor(undefined, '미체결 주문')).toBeNull()
  })
})

describe('orderCheckLedgerNote — 답을 기다리는 동안 앱 밖으로 내보내지 않는다', () => {
  it('모의 계좌 · 조회 중이면 「확인할 곳이 없다」고 하지 않는다', () => {
    const t = orderCheckLedgerNote({
      isMock: true, openOrdersPanel: { kind: 'asking', title: '증권사 미체결 주문' },
    })!
    expect(t).not.toContain('확인할 곳이 없습니다')
    expect(t).toContain('아래 「증권사 미체결 주문」 칸에서 지금 조회하고 있습니다')
    // ★그래도 «걸려 있다»고는 안 한다(§178)★ 조회 중이라는 사실만 말한다.
    expect(t).not.toContain('확인해 주세요')
    expect(t).not.toContain('볼 수 있습니다')
    // 모의라 밖에는 없다는 사실은 그대로 남는다.
    expect(t).toContain('모의 계좌라 증권사 앱에도 없습니다')
    expect(t).toContain('체결된 주문은 그 칸에 없습니다')
  })

  it('실계좌 · 조회 중이면 «지금 조회하고 있다»고 적는다 — 체결은 여전히 밖이다', () => {
    const t = orderCheckLedgerNote({
      venue: 'exchange', isMock: false,
      openOrdersPanel: { kind: 'asking', title: '미체결 주문' },
    })!
    expect(t).toContain('거래소 앱의 체결내역에서 해주세요')
    expect(t).toContain('아래 「미체결 주문」 칸에서 지금 조회하고 있습니다')
    expect(t).not.toContain('볼 수 있습니다')
  })

  it('`ready` 와 종전 문자열은 한 글자도 다르지 않다', () => {
    expect(orderCheckLedgerNote({ isMock: true, openOrdersPanel: { kind: 'ready', title: '미체결 주문' } }))
      .toBe(orderCheckLedgerNote({ isMock: true, openOrdersPanel: '미체결 주문' }))
    expect(orderCheckLedgerNote({ isMock: false, openOrdersPanel: { kind: 'ready', title: '미체결 주문' } }))
      .toBe(orderCheckLedgerNote({ isMock: false, openOrdersPanel: '미체결 주문' }))
  })

  it('제목이 빈 `asking` 은 칸이 없는 회와 같다 — 이름 없는 칸을 가리키지 않는다', () => {
    expect(orderCheckLedgerNote({ isMock: true, openOrdersPanel: { kind: 'asking', title: '  ' } }))
      .toBe(orderCheckLedgerNote({ isMock: true }))
    expect(orderCheckLedgerNote({ isMock: false, openOrdersPanel: { kind: 'asking', title: '' } }))
      .toBe(orderCheckLedgerNote({ isMock: false }))
  })

  it('모의인지 실계좌인지 모르면 조회 중이어도 아무 말도 하지 않는다(§178)', () => {
    expect(orderCheckLedgerNote({ openOrdersPanel: { kind: 'asking', title: '미체결 주문' } })).toBeNull()
  })

  it('ⓑ 타임아웃 — 이중 주문을 막는 그 한 줄은 그대로 있고, 뒤에 «조회 중» 이 붙는다', () => {
    const t = backendOrderFailText({
      kind: 'buy', error: TIMEOUT_ERR, isMock: true,
      openOrdersPanel: { kind: 'asking', title: '증권사 미체결 주문' },
    })
    expect(t).toContain('다시 누르기 전에 결과를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    expect(t).toContain('지금 조회하고 있습니다')
    expect(t).not.toContain('확인할 곳이 없습니다')
  })

  it('★경고 절 가르기가 뒤집히지 않는다★ «조회 중» 문장은 그 절을 가져가지 않는다', () => {
    const t = backendOrderFailText({
      kind: 'buy', venue: 'exchange', error: TIMEOUT_ERR, isMock: false,
      openOrdersPanel: { kind: 'asking', title: '미체결 주문' },
    })
    const parts = orderResultParts(t)
    expect(parts.warning).toContain('다시 누르기 전에 결과를 먼저 확인해주세요')
    expect(parts.warning).not.toContain('미체결 주문」 칸')
    expect(parts.body).toContain('지금 조회하고 있습니다')
  })

  it('ⓓ 사유 없는 ok:false 도 같은 갈래를 탄다', () => {
    const t = backendOrderRejectText({
      kind: 'sell', venue: 'exchange', message: '', isMock: true,
      openOrdersPanel: { kind: 'asking', title: '미체결 주문' },
    })
    expect(t).toContain('지금 조회하고 있습니다')
    expect(t).not.toContain('연결 상태')
  })
})

// ── ⓓ 가 «거절» 이 아닌 회 (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ¹) ──────────────────────
//
// 폰이 먼저 고친 자리(`57c5fd4d5`)의 **글자 그대로 같은** 자리가 PC 에 있었다.
// `ok:false` 인데 서버가 보낸 사유는 「나갔는지는 확인되지 않았습니다」인 회 —
// 그런데 이 함수는 사유가 있으면 무조건 「매수 실패 — …」 로 단정했다.
describe('backendOrderRejectText — 서버가 «모른다» 고 적어 보낸 회는 「실패」가 아니다', () => {
  // 백엔드 `order_error_text.py:57` `ORDER_ERROR_TAIL` 그대로.
  const BACKEND_TAIL =
    '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
    '같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.'

  it('★상수가 백엔드 원문과 글자까지 같다★ 백엔드가 문장을 바꾼 날 여기가 먼저 깨진다', () => {
    expect(ORDER_UNKNOWN_TAIL).toBe(BACKEND_TAIL)
  })

  it('꼬리를 문 사유만 «모름» 으로 읽는다 — 빈 사유·모르는 사유는 아니다', () => {
    expect(orderReasonSaysUnknown(`주문을 보냈지만 답이 없습니다. ${BACKEND_TAIL} (HTTP 502)`)).toBe(true)
    expect(orderReasonSaysUnknown('주문가능금액이 부족합니다')).toBe(false)
    expect(orderReasonSaysUnknown('')).toBe(false)
    expect(orderReasonSaysUnknown(null)).toBe(false)
    expect(orderReasonSaysUnknown(undefined)).toBe(false)
  })

  // ★실계좌 코인 회의 꼬리는 «뒤 마디» 가 다르다(2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹)★
  //   백엔드 `live_order_error_tail('crypto')` 원문 그대로. 이 회를 못 물면
  //   `CoinOrderPanel` 이 다시 「매수 실패」로 단정하고 `outcome:'rejected'` 로 돈다.
  const LIVE_COIN_TAIL =
    '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
    '같은 주문을 다시 내기 전에 걸려 있는지를 ' +
    '「거래소 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요' +
    '(체결된 주문은 그 칸에 없습니다). ' +
    '앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다.'

  it('★칸을 짚는 새 꼬리도 «모름» 으로 읽는다★ 앞 마디 한 벌로 문다', () => {
    expect(orderReasonSaysUnknown(`증권사·거래소가 요청을 처리하지 못했습니다. ${LIVE_COIN_TAIL} (HTTP 502)`)).toBe(true)
    // 두 꼬리가 나눠 쓰는 앞 마디 — 백엔드 `LIVE_ORDER_UNKNOWN_HEAD` 그대로다.
    expect(BACKEND_TAIL.startsWith(LIVE_ORDER_UNKNOWN_HEAD)).toBe(true)
    expect(LIVE_COIN_TAIL.startsWith(LIVE_ORDER_UNKNOWN_HEAD)).toBe(true)
    // 거절이 확실한 회는 한 글자도 안 바뀐다.
    expect(orderReasonSaysUnknown('증권사·거래소가 주문을 거절했습니다. (HTTP 400)')).toBe(false)
  })

  it('★그 회의 첫머리도 「실패」가 아니다★', () => {
    const t = backendOrderRejectText({
      kind: 'buy', venue: 'exchange', message: `증권사·거래소가 요청을 처리하지 못했습니다. ${LIVE_COIN_TAIL} (HTTP 502)`,
    })
    expect(t.startsWith('매수 주문 결과 확인 필요 —')).toBe(true)
    expect(t).not.toContain('매수 실패')
    expect(t).toContain('「거래소 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요')
  })

  it('그 회의 첫머리가 「실패」가 아니라 「주문 결과 확인 필요」다', () => {
    const t = backendOrderRejectText({
      kind: 'buy', venue: 'exchange', message: `증권사·거래소가 오류를 돌려줬습니다. ${BACKEND_TAIL} (HTTP 502)`,
    })
    expect(t.startsWith('매수 주문 결과 확인 필요 —')).toBe(true)
    expect(t).not.toContain('매수 실패')
  })

  it('★서버 문장은 한 글자도 안 고친다(§178)★ 받은 사유가 그대로 실린다', () => {
    const msg = `증권사·거래소가 오류를 돌려줬습니다. ${BACKEND_TAIL} (HTTP 502, 오류 종류: ServerError)`
    expect(backendOrderRejectText({ kind: 'sell', message: msg })).toContain(msg)
  })

  it('가리킬 곳이 «확인된» 회에는 어디서 보는지를 덧붙인다', () => {
    const t = backendOrderRejectText({
      kind: 'buy', venue: 'exchange', message: `답이 없습니다. ${BACKEND_TAIL}`,
      isMock: false, openOrdersPanel: '거래소 미체결 주문',
    })
    expect(t).toContain('아래 「거래소 미체결 주문」 칸')
  })

  it('모르면 서버 문장 그대로 끝난다 — 없는 자리를 가리키지 않는다', () => {
    const msg = `답이 없습니다. ${BACKEND_TAIL}`
    const t = backendOrderRejectText({ kind: 'buy', venue: 'exchange', message: msg })
    expect(t).toBe(`매수 주문 결과 확인 필요 — ${msg}`)
  })

  it('★거절이 «확실한» 회는 한 글자도 안 바뀐다★ 사유를 아는 회·사유가 빈 회 모두 종전 그대로', () => {
    expect(backendOrderRejectText({ kind: 'buy', message: '주문가능금액이 부족합니다' }))
      .toBe('매수 실패 — 주문가능금액이 부족합니다')
    expect(backendOrderRejectText({ kind: 'sell', message: '' })).toContain('매도 실패 — 서버가 사유를 주지 않았습니다')
  })

  it('★이중 주문을 막는 그 한 줄이 ⚠️ 로 갈린다★ 덧붙인 문장이 그 절을 가져가지 않는다', () => {
    const t = backendOrderRejectText({
      kind: 'buy', venue: 'exchange', message: `답이 없습니다. ${BACKEND_TAIL}`,
      isMock: false, openOrdersPanel: '거래소 미체결 주문',
    })
    const parts = orderResultParts(t)
    expect(parts.warning).toBe('같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.')
    expect(parts.body).toContain('매수 주문 결과 확인 필요')
    expect(parts.body).toContain('아래 「거래소 미체결 주문」 칸')
    expect(parts.body).not.toContain('실패')
  })
})


/* ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ¹ᵅ · 예외로 끝난 회(HTTP 500)의 «모른다» ─────────────────
 *
 * ★지어낸 갈래가 아니다 — 소스로 셌다(2026-09-18). 추측 0건.★
 *   주문 라우트의 마지막 `except` 는 **모든** 주문 예외를
 *   `raise HTTPException(500, order_error_message(e, is_mock=inst.is_mock))` 로 내보낸다
 *   (`alpha-backend/app/api/routes/instances.py:1008`). 그 문장은 세 갈래
 *   (timeout·connection·unknown) 어디서나 꼬리가 「… 나갔는지는/접수됐는지는 확인되지
 *   않았습니다」다 — 즉 `detail` 자체가 **접수됐을 수 있다**고 말한다.
 *
 * ★그때 PC 가 하던 말★ `backendOrderFailText` 의 ⓐ 갈래는 `detail` 이 있으면 무조건
 *   「매수 실패 — <detail> (HTTP 500). 연결 문제가 아닙니다」였다. 한 상자 안에서
 *   첫머리는 「실패」, 본문은 「나갔는지 모른다」다(§178). 앞 회차(`465e33c0c`)가 고친
 *   것은 `ok:false` 갈래(`backendOrderRejectText`)라 **예외로 끝난 회는 그 함수를 지나지
 *   않는다.** 폰은 같은 자리를 `ACTION_CLAUSE` 정규식으로 이미 갈라 그린다
 *   (`orderResultWarning.orderErrorAlert`) — PC 만 남아 있었다.
 */
describe('backendOrderFailText — 예외로 끝난 회(HTTP 500)도 「실패」라고 단정하지 않는다', () => {
  // 백엔드 `order_error_text.py` 원문 그대로. 여기를 지어내면 시험이 헛돈다.
  const LIVE_TAIL =
    '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
    '같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.'
  const MOCK_TAIL =
    '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ' +
    '같은 주문을 다시 내기 전에 체결·미체결 내역과 잔고를 반드시 확인해 주세요.'
  // `_MOCK_HEAD_BY_KIND['timeout']` · `_HEAD_BY_KIND['connection']` 그대로.
  const MOCK_HEAD = '주문을 보냈지만 제한 시간 안에 답을 받지 못했습니다.'
  const LIVE_HEAD = '증권사·거래소에 연결하지 못했습니다.'

  /** `apiFetch` 가 실제로 던지는 꼴: `${path} → ${status}: ${text}` */
  const thrown = (detail: string, status = 500) =>
    new Error(`/api/instances/12/order → ${status}: ${JSON.stringify({ detail })}`)

  it('★상수가 백엔드 원문과 글자까지 같다★ 백엔드가 문장을 바꾼 날 여기가 먼저 깨진다', () => {
    expect(MOCK_ORDER_UNKNOWN_TAIL).toBe(MOCK_TAIL)
    // 두 꼬리는 서로 다른 문장이다 — 같아지면 가를 이유가 없어진다.
    expect(MOCK_ORDER_UNKNOWN_TAIL).not.toBe(ORDER_UNKNOWN_TAIL)
  })

  it('모의 계좌의 꼬리도 이제 «모름» 으로 읽는다 (종전에는 실계좌 꼬리 하나만 봤다)', () => {
    expect(orderReasonSaysUnknown(`${MOCK_HEAD} ${MOCK_TAIL} (오류 종류: ReadTimeout)`)).toBe(true)
    expect(orderReasonSaysUnknown(`${LIVE_HEAD} ${LIVE_TAIL} (오류 종류: ConnectError)`)).toBe(true)
  })

  it('실계좌 — 첫머리가 「매수 실패」가 아니라 「매수 주문 결과 확인 필요」다', () => {
    const t = backendOrderFailText({
      kind: 'buy',
      error: thrown(`${LIVE_HEAD} ${LIVE_TAIL} (오류 종류: ConnectError)`),
      isMock: false,
      openOrdersPanel: '미체결 주문',
    })
    expect(t.startsWith('매수 주문 결과 확인 필요 —')).toBe(true)
    expect(t).not.toContain('매수 실패')
    // 서버 문장은 한 글자도 안 고친다.
    expect(t).toContain(LIVE_TAIL)
    // ★「연결 문제가 아닙니다」를 붙이지 않는다★ 바로 앞 문장이 연결 실패다.
    expect(t).not.toContain('연결 문제가 아닙니다')
    // 답이 위에 없는 회다 — 어디서 보는지를 말해야 한다.
    expect(t).toContain('미체결 주문')
  })

  it('모의 계좌 — 「모의주문 실패」로 단정하지 않고 모의 장부를 가리킨다', () => {
    const t = backendOrderFailText({
      kind: 'sell',
      error: thrown(`${MOCK_HEAD} ${MOCK_TAIL} (오류 종류: ReadTimeout)`),
      isMock: true,
      openOrdersPanel: '미체결 주문',
    })
    expect(t.startsWith('매도 주문 결과 확인 필요 —')).toBe(true)
    expect(t).not.toContain('매도 실패')
    expect(t).toContain(MOCK_TAIL)
    // 모의 갈래는 「증권사 앱에서 보세요」로 끝나면 안 된다.
    expect(t).toContain('모의 계좌라')
  })

  it('★가리킬 곳을 모르는 회에는 아무것도 덧붙이지 않는다(§178)★', () => {
    const t = backendOrderFailText({
      kind: 'buy',
      error: thrown(`${LIVE_HEAD} ${LIVE_TAIL} (오류 종류: ConnectError)`),
      // isMock 을 안 넘긴 회 — `orderCheckLedgerNote` 가 `null` 이다.
    })
    expect(t).toBe(`매수 주문 결과 확인 필요 — ${LIVE_HEAD} ${LIVE_TAIL} (오류 종류: ConnectError) (HTTP 500)`)
  })

  it('★사유를 «아는» 회는 한 글자도 안 바뀐다★ 거절·검증 실패는 종전 그대로 「실패」다', () => {
    const rejected = backendOrderFailText({
      kind: 'buy', error: thrown('증권사·거래소가 주문을 거절했습니다. (HTTP 400, 오류 종류: HTTPStatusError)', 400),
      isMock: false, openOrdersPanel: '미체결 주문',
    })
    expect(rejected.startsWith('매수 실패 —')).toBe(true)
    expect(rejected).not.toContain('확인 필요')

    const validation = backendOrderFailText({ kind: 'buy', error: thrown('지정가는 price 필요', 400) })
    expect(validation).toBe('매수 실패 — 지정가는 price 필요 (HTTP 400)')

    // 꼬리가 없는 500 도 종전 문장 그대로다(「연결 문제가 아닙니다」 포함).
    const plain500 = backendOrderFailText({ kind: 'sell', error: thrown('핀큐 서버가 주문 저장에 실패했습니다') })
    expect(plain500).toBe('매도 실패 — 핀큐 서버가 주문 저장에 실패했습니다 (HTTP 500). 연결 문제가 아닙니다')
  })

  it('401/403 은 이 갈래보다 먼저다 — 로그인 만료는 «모름» 이 아니다', () => {
    const t = backendOrderFailText({ kind: 'buy', error: thrown(`${LIVE_HEAD} ${LIVE_TAIL}`, 401) })
    expect(t).toContain('로그인이 만료됐습니다')
  })
})

describe('orderCheckLedgerNote — 모의 계좌라고 다 같은 모의가 아니다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ)', () => {
  // 화면이 그 칸에 실제로 적는 제목과 **같은 함수**로 잰다 — 두 곳에서 따로 지으면
  // 문구가 화면에 없는 칸 이름을 가리킨다(`OrderPanel:709` 도 이 함수를 쓴다).
  const usStockTitle = openOrdersTitle('us_stock')

  it('모의 해외주식에서 칸이 답을 못 준 회는 「확인할 곳이 없다」고 말하지 않는다', () => {
    const t = orderCheckLedgerNote({ isMock: true, assetClass: 'us_stock' })!
    // ★여기가 고친 거짓말이다★ 그 계좌의 미체결은 KIS 모의투자 서버에 실재한다.
    expect(t).not.toContain('확인할 곳이 없습니다')
    expect(t).not.toContain('증권사 앱에도 없습니다')
    expect(t).toContain('지금은 확인하지 못했습니다')
    expect(t).toContain('안 나갔다는 뜻이 아닙니다')
    // 어디를 보라고 말한다 — 그 칸은 `us_stock` 이면 늘 화면에 서 있다
    // (`stockOpenOrdersAskable('us_stock') === true` · 15초마다 스스로 다시 묻는다).
    expect(t).toContain(`「${usStockTitle}」`)
    // 이 프로그램 「체결」·「미체결」 표에 없다는 사실은 그대로 남는다.
    expect(t).toContain('이 프로그램 「체결」·「미체결」 표에 뜨지 않습니다')
  })

  it('모의 코인·현물·선물(제품 안 가상엔진)은 종전 문장 그대로다', () => {
    for (const ac of ['crypto', 'spot', 'futures']) {
      const t = orderCheckLedgerNote({ venue: 'exchange', isMock: true, assetClass: ac })!
      expect(t).toBe(orderCheckLedgerNote({ venue: 'exchange', isMock: true })!)
      expect(t).toContain('확인할 곳이 없습니다')
    }
    // 국내주식은 «증권사가 mock» 일 때만 제품 안 엔진이다(백엔드 `is_paper_instance` 와 같은 벌).
    expect(orderCheckLedgerNote({ isMock: true, assetClass: 'stock', brokerType: 'mock' })!)
      .toBe(orderCheckLedgerNote({ isMock: true })!)
    // 한투 모의 국내주식은 KIS 모의투자 실제 서버다 — 갈라야 한다.
    expect(orderCheckLedgerNote({ isMock: true, assetClass: 'stock', brokerType: 'hantu' })!)
      .toContain('지금은 확인하지 못했습니다')
  })

  it('자산군을 못 받은 회는 한 글자도 안 바뀐다 — 기존 호출부 무변경', () => {
    const before = orderCheckLedgerNote({ isMock: true })!
    expect(orderCheckLedgerNote({ isMock: true, assetClass: null })).toBe(before)
    expect(orderCheckLedgerNote({ isMock: true, assetClass: '  ' })).toBe(before)
    expect(orderCheckLedgerNote({ isMock: true, brokerType: 'hantu' })).toBe(before)
    // 실계좌·모름 갈래도 자산군과 무관하게 종전 그대로다.
    expect(orderCheckLedgerNote({ isMock: false, assetClass: 'us_stock' }))
      .toBe(orderCheckLedgerNote({ isMock: false }))
    expect(orderCheckLedgerNote({ isMock: null, assetClass: 'us_stock' })).toBeNull()
  })

  it('칸이 답을 들고 있는 회는 그 칸을 가리키되, 머리말이 뒤집히지 않는다', () => {
    const ready = orderCheckLedgerNote({
      isMock: true, assetClass: 'us_stock', openOrdersPanel: usStockTitle,
    })!
    // 같은 화면에서 「증권사 앱에도 없습니다」와 「증권사 모의투자 서버로 나갑니다」가
    // 번갈아 뜨면 안 된다 — 두 갈래의 머리말이 같은 사실을 말한다.
    expect(ready).toContain('모의투자 서버로 실제 주문이 나갑니다')
    expect(ready).not.toContain('증권사 앱에도 없습니다')
    expect(ready).toContain(`아래 「${usStockTitle}」 칸에서 확인해 주세요`)

    const asking = orderCheckLedgerNote({
      isMock: true, assetClass: 'us_stock',
      openOrdersPanel: { kind: 'asking', title: usStockTitle },
    })!
    expect(asking).toContain('지금 조회하고 있습니다')
    expect(asking).not.toContain('증권사 앱에도 없습니다')
  })

  it('실패 문구 두 벌(예외·ok:false)이 같은 값을 넘겨받아 같은 말을 한다', () => {
    const account = { isMock: true, assetClass: 'us_stock', brokerType: 'hantu' } as const
    const failed = backendOrderFailText({ kind: 'buy', error: TIMEOUT_ERR, ...account })
    expect(failed).toContain('지금은 확인하지 못했습니다')
    expect(failed).not.toContain('확인할 곳이 없습니다')

    const rejected = backendOrderRejectText({ kind: 'sell', message: '', ...account })
    expect(rejected).toContain('지금은 확인하지 못했습니다')
    expect(rejected).not.toContain('확인할 곳이 없습니다')

    // 안 넘긴 회는 둘 다 종전 문장 그대로다.
    expect(backendOrderFailText({ kind: 'buy', error: TIMEOUT_ERR, isMock: true }))
      .toContain('확인할 곳이 없습니다')
    expect(backendOrderRejectText({ kind: 'sell', message: '', isMock: true }))
      .toContain('확인할 곳이 없습니다')
  })
})


// ── 모의 «모른다» 꼬리는 넷이다 (2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²‴) ────────────────
//
// ★지어낸 문제가 아니다 — 소스로 셌다. 추측 0건.★ 백엔드 `order_error_message` 는
// 모의 계좌의 꼬리를 **넷 중 하나**로 고른다(`order_error_text.py` 의 `if mock:` 갈래):
// 도는 제품 안 가상엔진 → `MOCK_RUNNING_…` · KIS 모의투자 → `KIS_PAPER_…` ·
// 멎은 가상엔진 → `MOCK_STOPPED_…` · 그 밖 → `MOCK_ORDER_ERROR_TAIL`.
// 그런데 `orderReasonSaysUnknown` 은 **맨 마지막 한 벌을 통째로** 물고 있어 앞의 셋을
// 한 번도 못 잡았다 — 그 회의 고객은 첫머리 「매수 실패 —」 바로 뒤에 「접수됐는지는
// 확인되지 않았습니다」 를 읽었다(§178). 모의투자는 고객이 전략을 재는 자리라, 이중으로
// 들어간 주문이 섞인 잔고가 그대로 실계좌 설정의 근거가 된다.
describe('orderReasonSaysUnknown — 모의 꼬리 넷을 앞 마디 한 벌로 문다', () => {
  // 백엔드 `order_error_text.py` 원문 그대로. 여기를 지어내면 시험이 헛돈다.
  const MOCK_RUNNING_TAIL =
    '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ' +
    '같은 주문을 다시 내기 전에 ' +
    '「계좌 → 체결」(폰 앱에 있습니다 — PC 프로그램에는 이 목록이 없습니다)' +
    '에서 확인해 주세요. ' +
    '아직 체결되지 않은 모의 주문은 그 목록에 없습니다(안 나갔다는 뜻이 아닙니다).'
  const MOCK_STOPPED_TAIL =
    '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ' +
    '이 계좌가 멎어 있어 이 주문은 앱 「계좌 → 체결」 에도 「미체결」 목록에도 남지 않습니다' +
    '(안 나갔다는 뜻이 아닙니다). ' +
    '같은 주문을 다시 내기 전에, 그 두 목록이 비어 있는 것이 «안 나갔다»는 뜻은 아니라는 점을 ' +
    '확인해 주세요. ' +
    '계좌를 [시작] 한 뒤 낸 주문부터 ' +
    '「계좌 → 체결」(폰 앱에 있습니다 — PC 프로그램에는 이 목록이 없습니다) 에 뜹니다.'
  const KIS_PAPER_TAIL =
    '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ' +
    '이 계좌는 모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다. ' +
    '같은 주문을 다시 내기 전에 걸려 있는지를 ' +
    '「증권사 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요' +
    '(체결된 주문은 그 칸에 없습니다). ' +
    '앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다.'
  // `_MOCK_HEAD_BY_KIND['timeout']` 그대로.
  const MOCK_HEAD = '주문을 보냈지만 제한 시간 안에 답을 받지 못했습니다.'

  const thrown = (detail: string, status = 500) =>
    new Error(`/api/instances/12/order → ${status}: ${JSON.stringify({ detail })}`)

  it('★상수가 백엔드 원문과 글자까지 같다★ 넷이 이 마디로 시작한다', () => {
    expect(MOCK_ORDER_UNKNOWN_HEAD).toBe('이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ')
    for (const tail of [MOCK_ORDER_UNKNOWN_TAIL, MOCK_RUNNING_TAIL, MOCK_STOPPED_TAIL, KIS_PAPER_TAIL]) {
      expect(tail.startsWith(MOCK_ORDER_UNKNOWN_HEAD)).toBe(true)
    }
    // 실계좌 마디와 섞이지 않는다.
    expect(MOCK_ORDER_UNKNOWN_HEAD.includes(LIVE_ORDER_UNKNOWN_HEAD)).toBe(false)
  })

  it('★여태 못 잡던 셋도 «모름» 으로 읽는다★', () => {
    expect(orderReasonSaysUnknown(`${MOCK_HEAD} ${MOCK_RUNNING_TAIL} (오류 종류: ReadTimeout)`)).toBe(true)
    expect(orderReasonSaysUnknown(`${MOCK_HEAD} ${MOCK_STOPPED_TAIL} (오류 종류: ReadTimeout)`)).toBe(true)
    expect(orderReasonSaysUnknown(`${MOCK_HEAD} ${KIS_PAPER_TAIL} (오류 종류: ReadTimeout)`)).toBe(true)
  })

  it('종전에 물던 회의 판정은 한 글자도 안 바뀐다', () => {
    expect(orderReasonSaysUnknown(`${MOCK_HEAD} ${MOCK_ORDER_UNKNOWN_TAIL} (오류 종류: ReadTimeout)`)).toBe(true)
    expect(orderReasonSaysUnknown(`증권사·거래소가 요청을 처리하지 못했습니다. ${ORDER_UNKNOWN_TAIL} (HTTP 502)`)).toBe(true)
    // 거절이 «확실한» 회는 종전 그대로 「실패」다.
    expect(orderReasonSaysUnknown('주문가능금액이 부족합니다')).toBe(false)
    expect(orderReasonSaysUnknown('증권사·거래소가 주문을 거절했습니다. (HTTP 400)')).toBe(false)
    expect(orderReasonSaysUnknown('')).toBe(false)
    expect(orderReasonSaysUnknown(null)).toBe(false)
  })

  it('★고객이 읽는 첫머리가 「실패」가 아니다★ 도는 모의 계좌(HTTP 500)', () => {
    const t = backendOrderFailText({
      kind: 'buy',
      error: thrown(`${MOCK_HEAD} ${MOCK_RUNNING_TAIL} (오류 종류: ReadTimeout)`),
      isMock: true,
      openOrdersPanel: '미체결 주문',
    })
    expect(t.startsWith('매수 주문 결과 확인 필요 —')).toBe(true)
    expect(t).not.toContain('매수 실패')
    // 서버 문장은 한 글자도 안 고친다.
    expect(t).toContain(MOCK_RUNNING_TAIL)
  })

  it('★KIS 모의투자·멎은 계좌도 마찬가지다★', () => {
    for (const tail of [KIS_PAPER_TAIL, MOCK_STOPPED_TAIL]) {
      const t = backendOrderFailText({
        kind: 'sell',
        error: thrown(`${MOCK_HEAD} ${tail} (오류 종류: ReadTimeout)`),
        isMock: true,
        openOrdersPanel: '미체결 주문',
      })
      expect(t.startsWith('매도 주문 결과 확인 필요 —')).toBe(true)
      expect(t).not.toContain('매도 실패')
      expect(t).toContain(tail)
    }
  })

  it('`ok:false` 갈래도 같이 갈린다 — 「실패」로 단정하지 않는다', () => {
    const t = backendOrderRejectText({
      kind: 'buy', message: `${MOCK_HEAD} ${KIS_PAPER_TAIL} (오류 종류: ReadTimeout)`, isMock: true,
    })
    expect(t.startsWith('매수 주문 결과 확인 필요 —')).toBe(true)
    expect(t).not.toContain('매수 실패')
  })
})

describe('orderCheckLedgerNote — testnet 에 붙은 모의 현물·선물에 「확인할 곳이 없다」고 하지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵞ)', () => {
  // 화면이 그 칸에 실제로 적는 제목 한 벌 — 문구가 화면에 없는 칸을 가리키지 않게.
  const coinTitle = COIN_OPEN_ORDERS_TITLE
  const ready = { kind: 'ready', title: coinTitle } as const

  it('칸이 목록을 받은 회 — 그것 자체가 sandbox 였다는 뜻이다', () => {
    for (const ac of ['spot', 'futures']) {
      const t = orderCheckLedgerNote({
        venue: 'exchange', isMock: true, assetClass: ac, openOrdersPanel: ready,
      })!
      // ★여기가 고친 거짓말이다★ 그 주문은 거래소 testnet 에 진짜로 걸려 있다.
      expect(t).not.toContain('확인할 곳이 없습니다')
      expect(t).not.toContain('거래소 앱에도 없습니다')
      expect(t).toContain('모의투자여도 거래소 testnet 으로 실제 주문이 나갑니다')
      expect(t).toContain(`아래 「${coinTitle}」 칸에서 확인해 주세요`)
      // 이 프로그램 「체결」·「미체결」 표에 없다는 사실은 그대로 남는다.
      expect(t).toContain('이 프로그램 「체결」·「미체결」 표에 뜨지 않습니다')
    }
  })

  it('서버가 실어 보낸 `sandbox: true` 만으로도 가른다 — 칸의 답을 안 기다린다', () => {
    const t = orderCheckLedgerNote({
      venue: 'exchange', isMock: true, assetClass: 'futures', sandbox: true,
    })!
    expect(t).not.toContain('확인할 곳이 없습니다')
    expect(t).toContain('모의투자여도 거래소 testnet 으로 실제 주문이 나갑니다')
    // ★가리킬 칸을 못 받았으면 가리키지 않는다(§178)★ 사실 하나만 적는다.
    expect(t).not.toContain('아래 「')
  })

  it('조회 중인 칸은 «지금 조회하고 있다» 고만 말한다', () => {
    const t = orderCheckLedgerNote({
      venue: 'exchange', isMock: true, assetClass: 'spot', sandbox: true,
      openOrdersPanel: { kind: 'asking', title: coinTitle },
    })!
    expect(t).toContain('모의투자여도 거래소 testnet 으로 실제 주문이 나갑니다')
    expect(t).toContain('지금 조회하고 있습니다')
    expect(t).not.toContain('확인할 곳이 없습니다')
  })

  it('붙지 못했다고 어댑터가 **스스로 적은** 회는 종전 문장 그대로다', () => {
    const before = orderCheckLedgerNote({ venue: 'exchange', isMock: true })!
    expect(orderCheckLedgerNote({
      venue: 'exchange', isMock: true, assetClass: 'futures', sandbox: false,
    })).toBe(before)
    // 모르는 회(`null`·생략)도 한 글자도 안 바뀐다.
    expect(orderCheckLedgerNote({
      venue: 'exchange', isMock: true, assetClass: 'spot', sandbox: null,
    })).toBe(before)
    expect(orderCheckLedgerNote({ venue: 'exchange', isMock: true, assetClass: 'spot' })).toBe(before)
  })

  it('CCXT 가 아닌 계좌에는 이 갈래가 안 열린다 — 모의 코인·해외주식·실계좌', () => {
    // 모의 «코인» 은 제품 안 가상엔진(`PaperCryptoBroker`)이라 testnet 이 없다.
    expect(orderCheckLedgerNote({
      venue: 'exchange', isMock: true, assetClass: 'crypto', sandbox: true, openOrdersPanel: ready,
    })!).not.toContain('testnet')
    // 모의 해외주식은 KIS 모의투자 실제 서버다 — 종전 머리말 그대로.
    expect(orderCheckLedgerNote({
      isMock: true, assetClass: 'us_stock', sandbox: true,
    })!).not.toContain('testnet')
    // 실계좌는 `sandbox` 를 봐도 갈래가 안 열린다.
    expect(orderCheckLedgerNote({
      venue: 'exchange', isMock: false, assetClass: 'futures', sandbox: true,
    })).toBe(orderCheckLedgerNote({ venue: 'exchange', isMock: false }))
  })

  it('실패 문구 두 벌(예외·ok:false)이 같은 계좌에 같은 말을 한다', () => {
    const account = { venue: 'exchange', isMock: true, assetClass: 'futures' } as const
    const failed = backendOrderFailText({ kind: 'buy', error: TIMEOUT_ERR, ...account, openOrdersPanel: ready })
    const rejected = backendOrderRejectText({
      kind: 'buy', message: `${MOCK_ORDER_UNKNOWN_HEAD}같은 주문을 다시 내기 전에 확인해 주세요`,
      ...account, sandbox: true,
    })
    for (const t of [failed, rejected]) {
      expect(t).toContain('모의투자여도 거래소 testnet 으로 실제 주문이 나갑니다')
      expect(t).not.toContain('확인할 곳이 없습니다')
    }
  })
})

describe('backendOrderFailText — 서버가 «답한» 회를 「닿지 못했다」로 삼키지 않는다(조각 ᵈʳᵛ-a³)', () => {
  /** `apiFetch` 가 실제로 던지는 꼴: `${path} → ${status}: ${text}` */
  const thrown = (detail: string, status = 500) =>
    new Error(`/api/instances/12/order → ${status}: ${JSON.stringify({ detail })}`)

  // 백엔드 `order_error_text.py` 원문 그대로. `ref = type(exc).__name__` 이 꼬리에 붙는다.
  const LIVE_TAIL =
    '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
    '같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.'
  const LIVE_HEAD = '증권사·거래소에 연결하지 못했습니다.'

  // ★이 클래스 이름은 지어낸 것이 아니다★ `ccxt/base/errors.py:176 class NetworkError`
  //   이고, `ccxt/base/exchange.py:726` 이 **`ConnectionResetError`**(= 주문을 보낸 뒤
  //   연결이 끊긴 회)에 그것을 던진다. 코인 주문 라우트의 `except` 가 그 예외를
  //   `order_error_message(e)` 로 감싸 `(오류 종류: NetworkError)` 로 내보낸다.
  const CCXT_RESET = thrown(`${LIVE_HEAD} ${LIVE_TAIL} (오류 종류: NetworkError)`)

  it('★거래소 연결이 끊긴 회에 「핀큐 서버에 닿지 못했다」고 하지 않는다★', () => {
    const t = backendOrderFailText({
      kind: 'buy', venue: 'exchange', error: CCXT_RESET,
      isMock: false, openOrdersPanel: '거래소 미체결 주문',
    })
    // 서버는 답했다(HTTP 500) — 「닿지 못했다」는 거짓이다.
    expect(t).not.toContain('핀큐 서버에 닿지 못했습니다')
    expect(t).not.toContain('인터넷 연결을 확인해주세요')
    // 끊긴 곳이 바로 거래소다 — 「거래소 문제가 아닙니다」는 정반대다.
    expect(t).not.toContain('거래소 문제가 아닙니다')
  })

  it('★그 회는 실패가 아니라 «모름» 이다 — 서버가 적어 보낸 경고를 그대로 싣는다★', () => {
    const t = backendOrderFailText({
      kind: 'buy', venue: 'exchange', error: CCXT_RESET,
      isMock: false, openOrdersPanel: '거래소 미체결 주문',
    })
    expect(t.startsWith('매수 주문 결과 확인 필요 —')).toBe(true)
    expect(t).not.toContain('매수 실패')
    // 이중주문을 막는 그 한 줄이 살아 있어야 한다.
    expect(t).toContain(LIVE_TAIL)
    expect(t).toContain('거래소 미체결 주문')
  })

  it('사유 문장 안에 든 영어를 «닿지 못한 회» 로 읽지 않는다 — 상태코드 갈래로 간다', () => {
    const t = backendOrderFailText({
      kind: 'sell', error: thrown('업비트가 응답을 거절했습니다 (upstream load failed)', 400),
    })
    expect(t).not.toContain('닿지 못했습니다')
    expect(t).toContain('업비트가 응답을 거절했습니다 (upstream load failed)')
    expect(t).toContain('HTTP 400')
  })

  it('진짜로 닿지 못한 회(런타임 세 문장)는 «어디에» 못 닿았는지를 그대로 말한다', () => {
    for (const m of [
      'Failed to fetch',
      'NetworkError when attempting to fetch resource.',
      'Load failed',
    ]) {
      const t = backendOrderFailText({ kind: 'buy', error: new TypeError(m) })
      expect(t).toContain('핀큐 서버에 닿지 못했습니다')
      expect(t).toContain('증권사 문제가 아닙니다')
    }
  })

  // ★조각 ᵈʳᵛ-g⁶(2026-09-20)★ 종전에는 그 뒤에 「인터넷 연결을 확인해주세요」가 붙어,
  //   Render 가 내려간 날 고객이 **멀쩡한 공유기를 껐다 켜며** 주문을 못 냈다.
  it('★닿지 못한 회에 고객 탓으로 단정하지 않는다★', () => {
    for (const m of [
      'Failed to fetch',
      'NetworkError when attempting to fetch resource.',
      'Load failed',
    ]) {
      const t = backendOrderFailText({ kind: 'buy', error: new TypeError(m) })
      expect(t).not.toContain('인터넷 연결을 확인')
      // 제품이 이미 쓰는 한 벌을 가리킨다 — 새 어휘가 아니다.
      expect(t).toContain(NETWORK_FAIL_CAUSE)
      expect(NETWORK_FAIL_CAUSE).toBe('인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다')
    }
  })

  // ★주문 자리라 「다시 시도해 주세요」를 붙이지 않는다★ `Failed to fetch` 는 요청이
  //   나가다 끊긴 회도 삼킨다 — 다시 누르면 이중 주문이 된다.
  it('★이 갈래는 다시 누르라고 하지 않는다★', () => {
    const t = backendOrderFailText({ kind: 'buy', error: new TypeError('Failed to fetch') })
    expect(t).not.toContain('다시 시도')
  })

  /* ── 조각 ᵈʳᵛ-j (2026-09-20) ─────────────────────────────────────────────
   * 바로 위 두 시험이 「고객 탓으로 단정하지 않는다」·「다시 시도하라고 하지
   * 않는다」까지 못 박아 두었는데, **첫머리는 여전히 「매수 실패 —」였다.**
   * 같은 상자 안에서 「실패했다」와 「나갔는지 모른다」가 서로를 뒤집었고,
   * 이 갈래에만 이중 주문을 막는 그 한 줄이 **아예 없었다**(타임아웃 갈래에는 있다).
   */
  it('★닿지 못한 회를 「실패」로 단정하지 않는다 — 요청이 나가다 끊겼을 수 있다★', () => {
    for (const m of ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed']) {
      const t = backendOrderFailText({ kind: 'buy', error: new TypeError(m) })
      expect(t).not.toContain('매수 실패')
      expect(t.startsWith('매수 주문 결과 확인 필요 —')).toBe(true)
    }
  })

  it('★닿지 못한 회에도 이중 주문을 막는 한 줄이 선다 — 타임아웃 갈래와 같은 한 벌★', () => {
    const net = backendOrderFailText({ kind: 'buy', error: new TypeError('Failed to fetch') })
    expect(net).toContain('다시 누르기 전에 체결내역을 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    // 가리킬 곳이 «확인된» 회에는 타임아웃 갈래와 글자까지 같은 꼬리가 붙는다.
    const args = {
      kind: 'buy' as const, venue: 'exchange' as const, isMock: false,
      openOrdersPanel: '거래소 미체결 주문', assetClass: 'crypto', brokerType: 'upbit',
    }
    const netWhere = backendOrderFailText({ ...args, error: new TypeError('Failed to fetch') })
    const timeoutWhere = backendOrderFailText({ ...args, error: new Error('서버가 110초 안에 응답하지 않았습니다.') })
    const clause = /다시 누르기 전에[\s\S]*$/
    expect(clause.exec(netWhere)?.[0]).toBe(clause.exec(timeoutWhere)?.[0])
    expect(netWhere).toContain('거래소 미체결 주문')
  })

  it('★결과창이 그 한 줄을 ⚠️ 로 갈라 낸다 — 강조를 잃지 않는다★', () => {
    const t = backendOrderFailText({ kind: 'buy', error: new TypeError('Failed to fetch') })
    const parts = orderResultParts(t)
    expect(parts.warning).toBe('다시 누르기 전에 체결내역을 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    // 아는 사실(어디에 못 닿았나)은 본문에 그대로 남는다 — 사라지는 글자가 없다.
    expect(parts.body).toContain('핀큐 서버에 닿지 못했습니다')
    expect(parts.body).toContain(NETWORK_FAIL_CAUSE)
  })
})
