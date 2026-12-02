import { describe, it, expect } from 'vitest'
import { orderResultParts } from './orderResultWarning'
import { backendOrderFailText, orderNotSentText } from './backendOrderFailText'
import { manualOrderFailText } from './manualOrderFailText'

// 백엔드 `app/services/order_error_text.py` 의 `ORDER_ERROR_TAIL` 그대로.
// ★한 글자라도 달라지면 이 테스트가 먼저 깨진다★ 그래야 백엔드가 문장을 바꾼 날
// 화면이 조용히 강조를 잃지 않는다.
const BACKEND_TAIL =
  '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
  '같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.'

describe('orderResultParts — 실제 문장을 만드는 자리에서 받아 가른다', () => {
  it('백엔드 타임아웃(HTTP 500 detail) — 행동 절만 떼어 내고 글자는 잃지 않는다', () => {
    const detail = `주문을 보냈지만 증권사·거래소가 제한 시간 안에 답하지 않았습니다. ${BACKEND_TAIL} (오류 종류: ReadTimeout)`
    const msg = backendOrderFailText({
      kind: 'buy',
      error: new Error(`/api/instances/12/order → 500: ${JSON.stringify({ detail })}`),
    })

    const parts = orderResultParts(msg)
    expect(parts.warning).toBe('같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.')
    // 운영자용 참조는 경고가 아니다 — 본문에 남는다.
    expect(parts.warning).not.toContain('오류 종류')
    expect(parts.body).toContain('오류 종류: ReadTimeout')
    expect(parts.body).toContain('나갔는지는 확인되지 않았습니다')
    // 경고를 뗀 자리에 토막(끊긴 줄표·겹친 공백)이 남지 않는다.
    expect(parts.body).not.toMatch(/[—–-]\s{2,}/)
    expect(parts.body).not.toMatch(/\s{2,}/)
  })

  it('백엔드 응답 없음(타임아웃) — 「다시 누르기 전에 …(이중 주문이 될 수 있습니다)」 전체가 경고다', () => {
    const msg = backendOrderFailText({
      kind: 'buy',
      error: new Error('서버가 15초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니…'),
    })

    const parts = orderResultParts(msg)
    expect(parts.warning).toBe('다시 누르기 전에 체결내역을 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    expect(parts.body).toBe('매수 주문의 응답이 오지 않았습니다 — 실패인지 접수인지 알 수 없습니다.')
  })

  it('키움 브리지 타임아웃(매도) — 같은 모양으로 갈린다', () => {
    const msg = manualOrderFailText({ kind: 'sell', result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다') })

    const parts = orderResultParts(msg)
    expect(parts.warning).toBe('다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    expect(parts.body).toContain('실패인지 접수인지 알 수 없습니다')
    expect(parts.body).not.toContain('다시 누르기 전에')
  })

  it('갈라도 글자는 하나도 사라지지 않는다', () => {
    const msg = manualOrderFailText({ kind: 'buy', result: null, error: new Error('응답하지 않았습니다') })
    const parts = orderResultParts(msg)
    const rejoined = `${parts.body} ${parts.warning}`.replace(/\s+/g, '')
    expect(rejoined).toBe(msg.replace(/\s+/g, ''))
  })
})

describe('orderResultParts — 모르면 아무것도 강조하지 않는다(§178)', () => {
  it('증권사가 분명히 거절한 회에는 경고를 씌우지 않는다', () => {
    const msg = manualOrderFailText({ kind: 'buy', result: { ok: false, result: -308 } })
    const parts = orderResultParts(msg)
    expect(parts.warning).toBeNull()
    expect(parts.body).toBe(msg)
  })

  it('주문이 아예 나가지 않은 회(선물옵션 게이트)도 경고가 아니다', () => {
    // ★사본을 적어 두지 않는다★ 종전에는 이 문장을 손으로 베껴 두어, 문구가 바뀌어도
    //   이 시험은 «옛 문장» 으로만 통과했다(2026-09-20 에 실제로 그렇게 낡았다).
    const msg = orderNotSentText({ kind: 'buy' })
    expect(orderResultParts(msg).warning).toBeNull()
  })

  it('접수됐다는 회(성공)는 그대로 둔다', () => {
    const msg = '매수 주문 전송됨 (코드 005930, 10주)'
    expect(orderResultParts(msg)).toEqual({ body: msg, warning: null })
  })

  it('빈 값·null 은 아무 말도 만들지 않는다', () => {
    expect(orderResultParts('')).toEqual({ body: '', warning: null })
    expect(orderResultParts(null)).toEqual({ body: '', warning: null })
    expect(orderResultParts(undefined)).toEqual({ body: '', warning: null })
  })

  it('경고밖에 없는 문장은 빈 상자를 만들지 않는다 — 본문으로 남긴다', () => {
    const only = '다시 누르기 전에 체결내역을 먼저 확인해주세요(이중 주문이 될 수 있습니다)'
    expect(orderResultParts(only)).toEqual({ body: only, warning: null })
  })

  it('사유가 분명한 회의 「확인해주세요」는 경고가 아니다', () => {
    // 브리지가 응답은 했는데 사유가 비었다 — 결과를 «모르는» 회가 아니다.
    const msg = manualOrderFailText({ kind: 'cancel', result: { ok: false } })
    expect(msg).toContain('확인해주세요')
    expect(orderResultParts(msg).warning).toBeNull()
  })
})

// ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗★ 종전에는 이 둘을 **일부러 안 갈랐다**(토스트가 문자열
// 하나만 받아 갈라 그릴 자리가 없었다). 토스트가 두 조각을 받게 되면서 그 계약을
// 뒤집는다 — 취소·정정도 「접수됐는지 모른다」 갈래를 갖고, 한 번 더 누르면
// **두 번 취소·두 번 정정**이다.
describe('orderResultParts — 취소·정정은 「다시 X 전에」 꼴이 아니라 못 갈랐다', () => {
  it('취소 타임아웃 — 확인할 곳을 대는 한 문장이 경고로 갈린다', () => {
    const msg = manualOrderFailText({ kind: 'cancel', result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다') })
    const parts = orderResultParts(msg)
    expect(parts.warning).toBe('「미체결」 표에 그 주문이 남아 있는지 먼저 확인해주세요(이미 취소됐을 수 있습니다)')
    expect(parts.body).toBe('주문 취소 요청의 응답이 오지 않았습니다 — 취소가 접수됐는지 알 수 없습니다.')
  })

  it('정정 타임아웃 — 같은 모양으로 갈린다', () => {
    const msg = manualOrderFailText({ kind: 'modify', result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다') })
    const parts = orderResultParts(msg)
    expect(parts.warning).toBe('「미체결」 표에서 주문가가 바뀌었는지 먼저 확인해주세요(이미 정정됐을 수 있습니다)')
    expect(parts.body).toContain('정정이 접수됐는지 알 수 없습니다')
    expect(parts.body).not.toContain('먼저 확인해주세요')
  })

  it('갈라도 글자는 하나도 사라지지 않는다(취소·정정 둘 다)', () => {
    for (const kind of ['cancel', 'modify'] as const) {
      const msg = manualOrderFailText({ kind, result: null, error: new Error('응답하지 않았습니다') })
      const parts = orderResultParts(msg)
      const rejoined = `${parts.body} ${parts.warning}`.replace(/\s+/g, '')
      expect(rejoined).toBe(msg.replace(/\s+/g, ''))
    }
  })

  it('키움이 분명히 거절한 취소에는 경고를 씌우지 않는다', () => {
    const msg = manualOrderFailText({ kind: 'cancel', result: { ok: false, result: -308 } })
    expect(orderResultParts(msg).warning).toBeNull()
  })

  it('「알 수 없습니다」가 없으면 두 번째 벌을 대지 않는다', () => {
    // ★이 문장은 실제 화면 문구가 아니라 **빗장 자체를 재는 탐침**이다★
    //   (종전에는 `debounce timeout` 갈래의 실제 문구를 여기 썼는데, 그 갈래는
    //    조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗¹¹ 에서 «모름»으로 다시 쓰였다 — 아래 describe.)
    const msg = '주문 취소 실패 — 키움이 거절했습니다. 「미체결」 표를 먼저 확인해주세요'
    expect(orderResultParts(msg).warning).toBeNull()
  })
})

/**
 * ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗¹¹ — 직전 동일 주문과 합쳐진 회도 이제 갈린다★
 *
 * 이 갈래(`debounce timeout`)는 앞 주문이 **아직 도는 중**이라 이중주문 위험이 가장
 * 큰데, 종전 문구에 「알 수 없습니다」가 없어 `UNKNOWN_MARK` 빗장에 막혀
 * `warning=null` 이었다 — 가장 강조가 필요한 자리가 가장 약하게 그려졌다.
 */
describe('직전 동일 주문과 합쳐진 회 — 경고가 갈려 나온다', () => {
  const merged = (kind: 'buy' | 'half' | 'all') =>
    manualOrderFailText({ kind, result: { ok: false, error: 'debounce timeout' } })

  it('강제손절 — 「다시 누르기 전에 …」가 본문에서 떨어져 나온다', () => {
    const parts = orderResultParts(merged('all'))
    expect(parts.warning).toBe('다시 누르기 전에 「미체결」 표와 「체결」 표를 먼저 확인해주세요(이중 주문이 될 수 있습니다)')
    expect(parts.body).toContain('접수됐는지 알 수 없습니다')
    expect(parts.body).not.toContain('다시 누르기 전에')
  })

  it('갈라도 글자는 하나도 사라지지 않는다', () => {
    for (const kind of ['buy', 'half', 'all'] as const) {
      const msg = merged(kind)
      const parts = orderResultParts(msg)
      const rejoined = `${parts.body} ${parts.warning}`.replace(/\s+/g, '')
      expect(rejoined).toBe(msg.replace(/\s+/g, ''))
    }
  })
})
