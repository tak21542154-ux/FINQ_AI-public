import { describe, it, expect } from 'vitest'
import { AUTH_EXPIRED_TEXT, AuthExpiredError, isAuthExpiredError } from './authExpired'

// ★이 표식이 왜 있나 (BACKLOG ᵇ¹²ᵃ¹)★ 실패 자리에서 「아래로 당겨 다시 시도해
// 주세요」를 말해도 되는지는 갈래에 따라 정반대다. 401 로 세션이 끊긴 뒤에는
// 당겨도 영영 안 풀린다 — 그 갈래를 **문장을 읽지 않고** 가를 수 있어야 한다.
describe('isAuthExpiredError', () => {
  it('client.ts 가 401 에 던지는 값은 갈린다', () => {
    expect(isAuthExpiredError(new AuthExpiredError())).toBe(true)
  })

  it('★문구를 한 글자도 안 바꾼다★ 이 글자로 갈리는 자리가 이미 있다(conditionScanErrorText)', () => {
    expect(new AuthExpiredError().message).toBe(AUTH_EXPIRED_TEXT)
    expect(AUTH_EXPIRED_TEXT).toBe('인증 만료')
  })

  it('표식이 없어도 그 글자 그대로면 같은 갈래다 — 예전에 만들어진 값도 놓치지 않는다', () => {
    expect(isAuthExpiredError(new Error('인증 만료'))).toBe(true)
    expect(isAuthExpiredError('인증 만료')).toBe(true)
  })

  it('★당기면 풀리는 갈래를 삼키지 않는다★ 이쪽을 잘못 삼키면 할 말이 사라진다', () => {
    expect(isAuthExpiredError(new Error('API Error: 500'))).toBe(false)
    expect(isAuthExpiredError(new Error('서버가 응답하지 않습니다 (110초 대기).'))).toBe(false)
    expect(isAuthExpiredError(undefined)).toBe(false)
    expect(isAuthExpiredError(null)).toBe(false)
  })

  it('부분 일치로 넓히지 않는다 — 백엔드 detail 에 그 낱말이 섞여 온 회차까지 삼키면 추측이다', () => {
    expect(isAuthExpiredError(new Error('API Error: 400 — 인증 만료된 키입니다'))).toBe(false)
  })
})
