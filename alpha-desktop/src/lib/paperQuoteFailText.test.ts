/**
 * PC 모의투자 「시세」 칸이 **사유를 버리지 않는지** 고정한다 (조각 ᵈʳᵛ-h⁴ᵐ).
 *
 * 던지는 형식은 지어낸 것이 아니라 `src/api/backend.ts` 의 `apiFetch` 그대로다 —
 *   `throw new Error(`${path} → ${res.status}: ${text || res.statusText}`)`
 * 본문 예시는 백엔드가 실제로 내는 FastAPI `{"detail": …}` 꼴이다
 * (401 셋은 `app/api/deps.py` 에서 전부 한국어다).
 */
import { describe, expect, it } from 'vitest'
import { NETWORK_FAIL_TEXT, NOT_LOGGED_IN_ACTION_TEXT } from './apiErrorText'
import { PAPER_QUOTE_FAIL_FALLBACK, paperQuoteFailReason } from './paperQuoteFailText'

const thrown = (status: number, body: string) =>
  new Error(`/api/paper-trading/quote?code=005930 → ${status}: ${body}`)

describe('사유를 아는 회에는 그 사유를 말한다', () => {
  it('세션이 끝난 회 — 「다시 로그인」을 화면이 말한다', () => {
    const e = thrown(401, '{"detail":"세션이 만료되었습니다. 다시 로그인해주세요."}')
    // 수정 전: 늘 '시세를 불러오지 못했습니다.' 한 줄뿐이었다.
    expect(paperQuoteFailReason(e)).toBe('세션이 만료되었습니다. 다시 로그인해주세요.')
  })

  it('아직 로그인하지 않은 회 — 영어(Not authenticated)를 안 싣는다', () => {
    const e = thrown(403, '{"detail":"Not authenticated"}')
    expect(paperQuoteFailReason(e)).toBe(NOT_LOGGED_IN_ACTION_TEXT)
    expect(/[A-Za-z]/.test(paperQuoteFailReason(e))).toBe(false)
  })

  it('서버에 닿지도 못한 회 — 「Failed to fetch」 라는 영어를 안 싣는다', () => {
    expect(paperQuoteFailReason(new TypeError('Failed to fetch'))).toBe(NETWORK_FAIL_TEXT)
  })

  it('서버가 제 말로 알려 준 사유는 그대로 싣는다', () => {
    const e = thrown(400, '{"detail":"지원하지 않는 종목입니다."}')
    expect(paperQuoteFailReason(e)).toBe('지원하지 않는 종목입니다.')
  })
})

describe('사유를 못 얻은 회는 종전과 글자 하나 다르지 않다', () => {
  it('본문이 비면 종전 문장 + 상태코드(문의 단서)', () => {
    expect(paperQuoteFailReason(thrown(502, ''))).toBe(`${PAPER_QUOTE_FAIL_FALLBACK} (502)`)
  })

  it('예외가 아닌 것을 받아도 지어내지 않는다', () => {
    expect(paperQuoteFailReason(null)).toBe(PAPER_QUOTE_FAIL_FALLBACK)
    expect(paperQuoteFailReason(undefined)).toBe(PAPER_QUOTE_FAIL_FALLBACK)
  })

  it('종전 문장은 화면이 여태 쓰던 그 글자다', () => {
    expect(PAPER_QUOTE_FAIL_FALLBACK).toBe('시세를 불러오지 못했습니다.')
  })
})
