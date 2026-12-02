import { describe, it, expect } from 'vitest'
import { isAuthFailure } from './authFailure'
import { isRetryableHydrateError } from './hydrateRetryPlan'

// ★이 시험이 지키는 것★ 세션이 끊긴 회를 「그냥 오류」로 적지 않는 것.
// 403 을 놓치면 텔레그램 모달이 다시 로그인하면 될 일에 「잠시 후 다시 시도해주세요」
// 라고 말하고, [다시 시도] 는 같은 403 을 영원히 받는다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵈ).
describe('isAuthFailure', () => {
  it('401 — refresh 까지 하고도 실패한 회', () => {
    expect(isAuthFailure(new Error('/api/user/telegram → 401: {"detail":"세션이 만료되었습니다."}'))).toBe(true)
  })

  it('403 — 토큰이 없어 헤더를 안 붙인 회(HTTPBearer 의 Not authenticated)', () => {
    expect(
      isAuthFailure(new Error('/api/user/telegram/link-status → 403: {"detail":"Not authenticated"}')),
    ).toBe(true)
  })

  it('서버 오류·닿지 못한 회는 인증 실패가 아니다', () => {
    expect(isAuthFailure(new Error('/api/user/telegram → 503: {"detail":"…"}'))).toBe(false)
    expect(isAuthFailure(new Error('Failed to fetch'))).toBe(false)
    expect(isAuthFailure(new Error('서버가 20초 안에 응답하지 않았습니다.'))).toBe(false)
  })

  it('본문에 401 이라는 «숫자» 가 들어 있을 뿐인 회를 잡지 않는다', () => {
    expect(isAuthFailure(new Error('/api/user/telegram → 500: {"detail":"작업 401 실패"}'))).toBe(false)
  })

  it('읽을 글자가 없으면 인증 실패라고 말하지 않는다', () => {
    expect(isAuthFailure(null)).toBe(false)
    expect(isAuthFailure(undefined)).toBe(false)
    expect(isAuthFailure({})).toBe(false)
  })

  it('문자열로 던져진 회도 같은 잣대다', () => {
    expect(isAuthFailure('/api/instances → 403: Not authenticated')).toBe(true)
  })
})

// ★가름이 한 글자도 안 바뀌었음을 못 박는다★ `hydrateRetryPlan` 은 이제 같은 판정을
// 부른다 — 인증 실패면 재시도하지 않는다는 종전 계약이 그대로여야 한다.
describe('isRetryableHydrateError 는 isAuthFailure 의 반대다', () => {
  const cases = [
    '/api/instances → 401: {"detail":"세션이 만료되었습니다."}',
    '/api/instances → 403: Not authenticated',
    '/api/instances → 503: <html>…</html>',
    'Failed to fetch',
  ]
  for (const msg of cases) {
    it(msg, () => {
      expect(isRetryableHydrateError(new Error(msg))).toBe(!isAuthFailure(new Error(msg)))
    })
  }
})
