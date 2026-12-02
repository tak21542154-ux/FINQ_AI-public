import { describe, expect, it } from 'vitest'
import { isColdStartRetrySafe, pathOf } from './coldStartRetrySafe'

const BASE = 'https://api.example.test'

describe('isColdStartRetrySafe — 이중주문 방지 경계', () => {
  it('주문 POST 는 재전송하지 않는다 — 타임아웃은 「받았는지 모른다」는 뜻이다', () => {
    expect(isColdStartRetrySafe(`${BASE}/api/trading/order`, { method: 'POST' })).toBe(false)
  })

  it.each(['PUT', 'PATCH', 'DELETE'])('%s 도 재전송하지 않는다', (method) => {
    expect(isColdStartRetrySafe(`${BASE}/api/thing`, { method })).toBe(false)
  })

  it('허용목록에 없는 인증 POST 도 재전송하지 않는다 — refresh 는 아직 안 셌다', () => {
    expect(isColdStartRetrySafe(`${BASE}/api/auth/refresh`, { method: 'POST' })).toBe(false)
  })

  it('접두사만 같은 경로는 새어 들지 않는다', () => {
    expect(isColdStartRetrySafe(`${BASE}/api/auth/login-and-order`, { method: 'POST' })).toBe(false)
    expect(isColdStartRetrySafe(`${BASE}/api/auth/login/extra`, { method: 'POST' })).toBe(false)
  })

  it('경로를 못 읽는 회는 «안전하지 않다» 쪽으로 떨어진다', () => {
    expect(pathOf('::: not a url :::')).not.toBe('/api/auth/login')
    expect(isColdStartRetrySafe('::: not a url :::', { method: 'POST' })).toBe(false)
  })
})

describe('isColdStartRetrySafe — 서버가 잠든 날에도 열려야 하는 문', () => {
  it('로그인 POST 는 재시도에 태운다 — 두 번 보내도 토큰과 접속 로그뿐이다', () => {
    expect(isColdStartRetrySafe(`${BASE}/api/auth/login`, { method: 'POST' })).toBe(true)
  })

  it('소문자 method 도 같게 본다', () => {
    expect(isColdStartRetrySafe(`${BASE}/api/auth/login`, { method: 'post' })).toBe(true)
  })

  it('질의문자열이 붙어도 같게 본다', () => {
    expect(isColdStartRetrySafe(`${BASE}/api/auth/login?from=desktop`, { method: 'POST' })).toBe(true)
  })

  it.each(['GET', 'HEAD', undefined])('조회(%s)는 종전대로 재시도한다', (method) => {
    expect(isColdStartRetrySafe(`${BASE}/api/thing`, method ? { method } : undefined)).toBe(true)
  })
})

// ★조각 ᵍᵃᵗᵉ-ˢᵍⁱᵈ — 서버가 잠든 날 «무료체험 가입»도 문을 통과해야 한다★
//   이 문은 `trialSignup` 이 `idempotency_key` 를 **언제나** 싣는다는 전제 위에 있다.
//   그 전제는 `trialSignupIdempotency.test.ts` 가 소스로 못박는다.
describe('isColdStartRetrySafe — 무료체험 가입(멱등 키가 받쳐 주는 예외)', () => {
  it('trial-signup POST 는 재전송해도 된다 — 서버가 멱등 키로 두 번 처리하지 않는다', () => {
    expect(isColdStartRetrySafe(`${BASE}/api/auth/trial-signup`, { method: 'POST' })).toBe(true)
  })

  it('경로가 정확히 같아야 한다 — 비슷한 이름이 새어 들지 않는다', () => {
    expect(isColdStartRetrySafe(`${BASE}/api/auth/trial-signup/extra`, { method: 'POST' })).toBe(false)
    expect(isColdStartRetrySafe(`${BASE}/api/auth/trial-signup-and-order`, { method: 'POST' })).toBe(false)
  })

  it('일반 회원가입(`/api/auth/register`)은 열지 않았다 — 멱등 칸이 없다', () => {
    expect(isColdStartRetrySafe(`${BASE}/api/auth/register`, { method: 'POST' })).toBe(false)
  })
})
