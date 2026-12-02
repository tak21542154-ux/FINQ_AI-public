import { describe, expect, it } from 'vitest'
import { stockOrderbookFailCellText } from './stockOrderbookFailText'
import { NETWORK_FAIL_CAUSE } from './apiErrorText'

/**
 * 주식 호가 조회 실패 문구 — **사유마다 다른 조치**를 말하는지 못박는다.
 *
 * ★왜 이 파일이 생겼나★ 멀티호가 주식 셀은 원인이 무엇이든 「시세 연결 안 됨」
 * 한 마디만 했다. 로그인 만료·옛 서버·네트워크 끊김은 고객이 할 일이 서로 다르고,
 * 앞의 둘은 **기다려도 안 풀린다** — 그런데 셀은 기다리라고 읽히는 말을 했다.
 */
describe('stockOrderbookFailCellText', () => {
  it('로그인 만료는 기다려도 안 풀린다 — 브리지를 확인하라고 하지 않는다', () => {
    const t = stockOrderbookFailCellText({ ok: false, reason: 'auth' })
    expect(t.retryHelps).toBe(false)
    expect(t.title).toContain('로그인')
    expect(t.detail).toContain('다시 로그인')
    // 원인이 세션인데 브리지·네트워크를 뒤지게 하면 안 된다.
    expect(`${t.title} ${t.detail}`).not.toContain('브리지')
    expect(`${t.title} ${t.detail}`).not.toContain('네트워크')
  })

  it('옛 서버(404)는 재시도로 안 풀린다', () => {
    const t = stockOrderbookFailCellText({ ok: false, reason: 'not_deployed' })
    expect(t.retryHelps).toBe(false)
    expect(t.detail).toContain('서버 업데이트')
    // '잠시 후 자동 재시도' 라고 말하면 거짓이 된다.
    expect(t.detail).not.toContain('자동 재시도')
  })

  it('서버 오류는 상태코드를 그대로 보여주고 재시도를 말한다', () => {
    const t = stockOrderbookFailCellText({ ok: false, reason: 'server_error', status: 500 })
    expect(t.retryHelps).toBe(true)
    expect(t.title).toContain('500')
  })

  it('연결 실패는 네트워크를 가리킨다', () => {
    const t = stockOrderbookFailCellText({ ok: false, reason: 'unreachable' })
    expect(t.retryHelps).toBe(true)
    // ★조각 ᵈʳᵛ-g⁶ᵃ¹(2026-09-20)★ 종전에는 「네트워크 연결을 확인해 주세요」였다.
    // 닿지 못한 회에 우리가 아는 것은 「요청이 서버까지 가지 못했다」 하나뿐이다 —
    // 고객 인터넷으로 단정하면 서버가 내려간 날 고객이 자기 공유기만 붙잡는다.
    expect(t.detail).not.toContain('네트워크 연결을 확인')
    expect(t.detail).toContain(NETWORK_FAIL_CAUSE)
  })

  it('서버가 만든 사유가 있으면 지어내지 않고 그대로 전한다', () => {
    const t = stockOrderbookFailCellText({
      ok: false, reason: 'unreachable', detail: '서버가 응답하지 않습니다(140초 대기).',
    })
    expect(t.detail).toContain('140초 대기')
  })

  it('503 은 서버가 적어 보낸 사유를 그대로 쓴다', () => {
    const t = stockOrderbookFailCellText({
      ok: false, reason: 'no_source', detail: '시세 데이터 연결 안 됨 (현재가)',
    })
    expect(t.retryHelps).toBe(true)
    expect(t.detail).toContain('시세 데이터 연결 안 됨 (현재가)')
  })

  it('사유가 없으면 없는 대로 둔다 — 원인을 지어내지 않는다', () => {
    const t = stockOrderbookFailCellText({ ok: false, reason: 'no_source' })
    expect(t.detail).toContain('시세를 받지 못했습니다')
  })

  it('네 갈래가 서로 다른 제목이다 — 하나로 뭉뚱그리지 않는다', () => {
    const titles = [
      stockOrderbookFailCellText({ ok: false, reason: 'auth' }).title,
      stockOrderbookFailCellText({ ok: false, reason: 'not_deployed' }).title,
      stockOrderbookFailCellText({ ok: false, reason: 'unreachable' }).title,
      stockOrderbookFailCellText({ ok: false, reason: 'no_source' }).title,
    ]
    expect(new Set(titles).size).toBe(4)
  })
})
