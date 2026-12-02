import { describe, it, expect } from 'vitest'
import { manualOrderFailText } from './manualOrderFailText'
import { orderResultParts } from './orderResultWarning'
import { ORDER_LIST_TAB_LABEL } from './orderListState'

/**
 * ★고정하는 것★ 이 토스트에 도달하는 갈래 넷이 **서로 다른 말**을 한다.
 * 고치기 전에는 넷 다 「증권사 연결을 확인해주세요」였다.
 */
describe('manualOrderFailText', () => {
  it('ⓓ 타임아웃은 「실패」라고 단정하지 않는다 — 접수됐을 수 있다(§178)', () => {
    const t = manualOrderFailText({
      kind: 'all',
      result: null,
      error: new Error('/order/sell → 브리지가 5초 안에 응답하지 않았습니다.'),
    })
    expect(t).toContain('알 수 없습니다')
    // 가리키는 곳은 화면 탭 이름 그대로다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²) — 「체결내역」 은 탭에 없는 말이었다.
    expect(t).toContain('「체결」 표')
    expect(t).toContain('이중 주문')
    expect(t).not.toContain('강제손절 실패')
  })

  it('ⓒ non-2xx 는 상태코드를 말하고 연결 문제가 아니라고 못박는다', () => {
    const t = manualOrderFailText({ kind: 'buy', result: null, error: new Error('/order/buy → 400') })
    expect(t).toContain('HTTP 400')
    expect(t).toContain('연결 문제가 아닙니다')
  })

  it('ⓒ 500 은 브리지 내부 오류로 구분한다', () => {
    const t = manualOrderFailText({ kind: 'half', result: null, error: new Error('/order/sell → 500') })
    expect(t).toContain('브리지 내부 오류')
    expect(t).toContain('HTTP 500')
  })

  it('ⓐ not connected 는 「브리지가 아니라 키움 로그인」이라고 말한다', () => {
    const t = manualOrderFailText({ kind: 'buy', result: { ok: false, error: 'not connected' } })
    expect(t).toContain('로그인')
    expect(t).not.toContain('닿지 못했습니다')
  })

  it('ⓐ mock 모드는 실제 주문이 안 나갔다는 사실을 그대로 말한다', () => {
    const t = manualOrderFailText({ kind: 'all', result: { ok: false, error: 'mock — no real order' } })
    expect(t).toContain('mock')
    expect(t).toContain('실제 주문을 내지 않았습니다')
  })

  it('ⓐ 뜻을 모르는 브리지 사유는 지어내지 않고 원문을 보여 준다', () => {
    const t = manualOrderFailText({ kind: 'buy', result: { ok: false, error: 'qty must be > 0' } })
    expect(t).toContain('qty must be > 0')
  })

  it('ⓑ -301 은 «어디에» 등록하는지까지 말한다 — 사실만 적고 끝내지 않는다', () => {
    const t = manualOrderFailText({ kind: 'buy', result: { ok: false, result: -301 } })
    // 종전에 있던 사실은 그대로 남는다
    expect(t).toContain('계좌 비밀번호')
    expect(t).toContain('코드 -301')
    // ★더한 것 — 어디서 등록하나★ 저장소가 이미 쓰는 낱말이어야 한다
    expect(t).toContain('키움 OpenAPI+')
    // ★고객이 빠지던 함정을 바로잡는다★ 연결 단계 4자리는 키움으로 안 간다
    expect(t).toContain('4자리는 키움으로 전달되지 않습니다')
  })

  it('ⓑ -301 은 등록 창의 «생김새» 를 지어내지 않는다(§178 — 눈으로 못 쟀다)', () => {
    const t = manualOrderFailText({ kind: 'sell', result: { ok: false, result: -301 } })
    for (const invented of ['체크박스', 'AUTO', '탭', '버튼을 누르', '메뉴']) {
      expect(t).not.toContain(invented)
    }
  })

  it('ⓑ -301 밖의 아는 코드는 한 글자도 안 바뀐다', () => {
    // 같은 표의 이웃들 — 이 조각은 -301 한 줄만 건드렸다
    expect(manualOrderFailText({ kind: 'buy', result: { ok: false, result: -300 } }))
      .toContain('입력값 오류')
    expect(manualOrderFailText({ kind: 'buy', result: { ok: false, result: -302 } }))
      .toContain('타인 계좌로는 주문할 수 없습니다')
    expect(manualOrderFailText({ kind: 'buy', result: { ok: false, result: -340 } }))
      .toContain('계좌 정보가 없습니다')
    // -301 의 «어디» 문장이 이웃으로 새지 않는다
    expect(manualOrderFailText({ kind: 'buy', result: { ok: false, result: -340 } }))
      .not.toContain('키움 OpenAPI+')
  })

  it('ⓑ 키움 거절은 아는 코드면 뜻까지, 모르는 코드면 번호만 말한다', () => {
    const known = manualOrderFailText({ kind: 'half', result: { ok: false, result: -308 } })
    expect(known).toContain('과부하')
    expect(known).toContain('코드 -308')

    const unknown = manualOrderFailText({ kind: 'half', result: { ok: false, result: -999 } })
    expect(unknown).toContain('코드 -999')
    expect(unknown).toContain('연결 문제가 아닙니다')
    // 모르는 코드에 뜻을 붙이지 않는다
    expect(unknown).not.toContain(':')
  })

  it('응답이 왔는데 사유가 비면 사유를 지어내지 않는다', () => {
    const t = manualOrderFailText({ kind: 'buy', result: { ok: false } })
    expect(t).toContain('사유를 주지 않았습니다')
  })

  /**
   * ★2026-09-24 · 조각 ᵈʳᵛ-a³ᵃ★ 종전 이 시험은 「기존대로 브리지 실행을 묻는다」였다.
   * 그런데 Chromium 은 ⑴ 브리지가 주문을 받은 뒤 끊긴 회 ⑵ 200 을 주다 본문이 끊긴 회
   * ⑶ 연결 거부(브리지가 안 떠 있다)를 **같은 글자**(`TypeError: Failed to fetch`)로 준다
   * (Electron 31 렌더러로 실측). 그러니 이 자리에서 「실패」도 「닿지 못했다」도 단정할 수 없다.
   */
  it('★§178★ `Failed to fetch` 회는 실패라고 단정하지 않고 이중주문을 막는다', () => {
    const t = manualOrderFailText({ kind: 'buy', result: null, error: new TypeError('Failed to fetch') })
    expect(t).not.toContain('매수 실패')
    expect(t).toContain('연결이 끊겼습니다')
    expect(t).toContain('실패인지 접수인지 알 수 없습니다')
    expect(t).toContain('다시 누르기 전에')
    expect(t).toContain('이중 주문이 될 수 있습니다')
    // 가장 흔한 까닭은 남기되 그렇다고 말하지 않는다
    expect(t).toContain('브리지가 꺼져 있었을 수 있습니다')
  })

  it('취소·정정도 같은 한 벌로 «접수됐는지 모른다»를 말한다', () => {
    const c = manualOrderFailText({ kind: 'cancel', result: null, error: new TypeError('Failed to fetch') })
    expect(c).toContain('취소가 접수됐는지 알 수 없습니다')
    expect(c).toContain('먼저 확인해주세요')
    const m = manualOrderFailText({ kind: 'modify', result: null, error: new TypeError('Failed to fetch') })
    expect(m).toContain('정정이 접수됐는지 알 수 없습니다')
  })

  it('버튼마다 첫머리가 다르다', () => {
    const of = (kind: 'buy' | 'half' | 'all') =>
      manualOrderFailText({ kind, result: { ok: false, result: -300 } })
    expect(of('buy')).toContain('매수 실패')
    expect(of('half')).toContain('분할매도 실패')
    expect(of('all')).toContain('강제손절 실패')
  })
  // ── 조각 ㋔²³ — 같은 갈래 넷을 쓰는 자리가 둘 더 있었다(주문 본진·주문취소) ──

  it('일반 매도(주문 본진)도 첫머리가 「매도」다', () => {
    const t = manualOrderFailText({ kind: 'sell', result: { ok: false, result: -300 } })
    expect(t).toContain('매도 실패')
    expect(t).toContain('입력값 오류')
  })

  it('주문취소의 타임아웃은 「실패」라고 말하지 않고, 볼 곳이 미체결 목록이다', () => {
    const t = manualOrderFailText({
      kind: 'cancel',
      result: null,
      error: new Error('/order/cancel → 브리지가 5초 안에 응답하지 않았습니다.'),
    })
    expect(t).not.toContain('실패')
    expect(t).toContain('알 수 없습니다')
    expect(t).toContain('「미체결」 표')
    // 취소는 이중 주문이 아니라 '이미 취소됐을 수 있다' 가 맞다
    expect(t).not.toContain('이중 주문')
    expect(t).toContain('이미 취소됐을 수 있습니다')
  })

  it('주문취소도 OCX 거절 코드를 버리지 않는다(종전에는 「취소 실패」만 떴다)', () => {
    const t = manualOrderFailText({ kind: 'cancel', result: { ok: false, result: -308 } })
    expect(t).toContain('주문 취소 실패')
    expect(t).toContain('과부하')
    expect(t).toContain('코드 -308')
    // 종전 문구(「증권사 연결을 확인해주세요」)로 뭉개지 않는다 — 연결 문제가 아니다
    expect(t).not.toContain('증권사 연결을 확인')
  })

  it('주문취소의 non-2xx 는 「주문 요청」이 아니라 「취소 요청」이라고 말한다', () => {
    const t = manualOrderFailText({ kind: 'cancel', result: null, error: new Error('/order/cancel → 400') })
    expect(t).toContain('취소 요청을 거절했습니다')
    expect(t).toContain('HTTP 400')
  })
})

describe('정정(modify) 갈래 — 2026-09-07 조각 ⓡ-1', () => {
  it('응답이 없으면 「실패」라고 단정하지 않는다 — 이미 정정됐을 수 있다', () => {
    const t = manualOrderFailText({
      kind: 'modify', result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다'),
    })
    expect(t).toContain('정정이 접수됐는지 알 수 없습니다')
    expect(t).toContain('「미체결」 표')
    expect(t).not.toContain('실패')
  })

  it('브리지가 400 으로 거절하면 「정정 요청을 거절」이라 적는다(주문·취소와 갈린다)', () => {
    const t = manualOrderFailText({
      kind: 'modify', result: null, error: new Error('/order/modify → 400'),
    })
    expect(t).toContain('주문 정정 실패')
    expect(t).toContain('정정 요청을 거절했습니다')
    expect(t).toContain('HTTP 400')
  })

  it('키움이 거절한 코드는 그대로 옮긴다', () => {
    const t = manualOrderFailText({ kind: 'modify', result: { ok: false, result: -308 } })
    expect(t).toContain('주문 정정 실패')
    expect(t).toContain('과부하')
  })
})

/**
 * ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗¹¹ — `debounce timeout` 은 «실패»가 아니라 «모름»이다★
 *
 * 브리지(`bridge_server.py:906`·`:931`)는 100ms 안에 들어온 **동일 주문**을 하나로
 * 합치고, 앞 요청이 1초 안에 안 끝나면 이 사유를 준다. 그때 앞 요청은 아직 도는
 * 중이라 `SendOrder` 가 이미 나갔을 수 있다 — 접수됐을 수 있는 회다.
 * 종전에는 「매수 실패 — …」로 단정했고, 문장에 「알 수 없습니다」가 없어
 * `orderResultParts` 의 빗장에 막혀 경고 강조도 붙지 않았다.
 */
describe('ⓔ 직전 동일 주문과 합쳐진 회 — debounce timeout', () => {
  const merged = (kind: 'buy' | 'half' | 'all' | 'sell') =>
    manualOrderFailText({ kind, result: { ok: false, error: 'debounce timeout' } })

  it('「실패」라고 단정하지 않는다 — 접수됐을 수 있다(§178)', () => {
    const t = merged('all')
    expect(t).not.toContain('실패')
    expect(t).toContain('접수됐는지 알 수 없습니다')
  })

  it('다시 누르기 전에 미체결·체결 두 곳을 보라고, ⓓ 와 같은 한 문장으로 말한다', () => {
    const t = merged('buy')
    expect(t).toContain('다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
  })

  it('무슨 일이 있었는지도 그대로 말한다 — 앞 주문이 아직 안 끝났다', () => {
    expect(merged('half')).toContain('직전 동일 주문과 하나로 합쳐졌')
    expect(merged('half')).toContain('아직 끝나지 않았습니다')
  })

  it('버튼마다 첫머리는 그대로 갈린다', () => {
    expect(merged('buy')).toMatch(/^매수 /)
    expect(merged('half')).toMatch(/^분할매도 /)
    expect(merged('all')).toMatch(/^강제손절 /)
    expect(merged('sell')).toMatch(/^매도 /)
  })

  it('사유 원문(debounce timeout)을 고객에게 그대로 흘리지 않는다', () => {
    expect(merged('buy')).not.toContain('debounce')
  })

  it('다른 브리지 사유는 종전대로 「실패 — …」 그대로다(이 갈래만 갈린다)', () => {
    const t = manualOrderFailText({ kind: 'buy', result: { ok: false, error: 'not connected' } })
    expect(t).toContain('매수 실패')
    expect(t).not.toContain('알 수 없습니다')
  })
})

/**
 * ★조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ(2026-09-19) — «모름» 갈래가 가리키는 곳이 한 곳뿐이었다★
 *
 * 이 파일이 만드는 주문 넷(`buy`·`sell`·`half`·`all`)은 전부 키움 OCX 브리지
 * **국내주식** 주문이다. 접수는 됐는데 아직 체결이 안 된 주문은 「체결」 탭에
 * **한 줄도 안 선다** — 서 있는 곳은 같은 화면의 「미체결」 표다. 그런데 종전
 * 문구는 「체결내역」 하나만 가리켜, 확인하러 간 고객이 「당일 체결내역이
 * 없습니다」를 보고 같은 주문을 한 번 더 냈다(실자금 이중주문).
 *
 * 폰이 같은 병을 같은 이유로 고쳤다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ — `orderCheckLedgerText`).
 */
describe('★«모름» 갈래는 미체결 표까지 가리킨다★ — 접수된 주문이 실제로 서 있는 곳', () => {
  const timeout = (kind: 'buy' | 'sell' | 'half' | 'all') =>
    manualOrderFailText({ kind, result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다') })
  const merged = (kind: 'buy' | 'sell' | 'half' | 'all') =>
    manualOrderFailText({ kind, result: { ok: false, error: 'debounce timeout' } })

  it('주문 넷 모두 — 타임아웃·합쳐짐 두 갈래 다 미체결을 함께 댄다', () => {
    for (const kind of ['buy', 'sell', 'half', 'all'] as const) {
      for (const t of [timeout(kind), merged(kind)]) {
        expect(t).toContain('「미체결」 표와 「체결」 표')
        // 체결내역만 대던 종전 문장은 한 번도 안 남는다.
        expect(t).not.toMatch(/전에 체결내역/)
      }
    }
  })

  it('사유가 비어 온 회(ⓕ)도 같은 두 곳을 댄다 — 나갔는지 모르는 것은 마찬가지다', () => {
    const t = manualOrderFailText({ kind: 'buy', result: { ok: false } })
    expect(t).toContain('「미체결」 표와 「체결」 표를 확인해주세요')
  })

  it('★거절이 «확실한» 회는 글자 하나 안 바뀐다(§178)★', () => {
    // 키움이 코드로 거절했다 — 나간 주문이 없으니 확인하러 보내지 않는다.
    const t = manualOrderFailText({ kind: 'buy', result: { ok: false, result: -308 } })
    expect(t).not.toContain('미체결')
    expect(t).not.toContain('확인해주세요')
  })

  it('취소·정정은 종전 그대로다 — 그 둘은 원래 미체결 목록만 보는 것이 맞다', () => {
    const cancel = manualOrderFailText({ kind: 'cancel', result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다') })
    const modify = manualOrderFailText({ kind: 'modify', result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다') })
    expect(cancel).toContain('「미체결」 표에 그 주문이 남아 있는지 먼저 확인해주세요')
    expect(modify).toContain('「미체결」 표에서 주문가가 바뀌었는지 먼저 확인해주세요')
    expect(cancel).not.toContain('체결내역')
    expect(modify).not.toContain('체결내역')
  })

  it('갈래를 가르는 판정(`orderResultParts`)이 바뀐 문장도 그대로 갈라 낸다', () => {
    const parts = orderResultParts(timeout('buy'))
    expect(parts.warning).toBe('다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    expect(parts.body).not.toContain('다시 누르기 전에')
    // 글자는 하나도 사라지지 않는다.
    expect(`${parts.body} ${parts.warning}`.replace(/\s+/g, '')).toBe(timeout('buy').replace(/\s+/g, ''))
  })
  /**
   * ★이 회차가 못박는 것(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²)★ 문구가 가리키는 두 표는 «화면에
   * 그려지는 탭»이다. 여기서 제 낱말을 지으면 고객이 그 이름의 표를 못 찾는다.
   * 탭 이름을 고친 날 이 문구가 따라오는지를 **값으로** 잰다(글자 대조가 아니다).
   */
  it('가리키는 표 이름은 화면 탭(`ORDER_LIST_TAB_LABEL`)을 그대로 쓴다', () => {
    const t = timeout('buy')
    expect(t).toContain(`「${ORDER_LIST_TAB_LABEL.pending}」 표`)
    expect(t).toContain(`「${ORDER_LIST_TAB_LABEL.filled}」 표`)
    // 화면에 없는 이름은 안 쓴다 — 종전 문구가 쓰던 두 낱말이다.
    expect(t).not.toContain('주문 목록')
    expect(t).not.toContain('체결내역')
  })

  it('취소·정정은 「체결」 표를 안 가리킨다 — 거기 가면 확인할 수 없다', () => {
    for (const kind of ['cancel', 'modify'] as const) {
      const t = manualOrderFailText({ kind, result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다') })
      expect(t).toContain(`「${ORDER_LIST_TAB_LABEL.pending}」 표`)
      expect(t).not.toContain(`「${ORDER_LIST_TAB_LABEL.filled}」 표`)
    }
  })
})
