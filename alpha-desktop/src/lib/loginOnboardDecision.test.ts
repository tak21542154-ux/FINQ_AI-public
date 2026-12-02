import { describe, it, expect } from 'vitest'
import { decideAfterLogin, lookupFailureReason } from './loginOnboardDecision'

describe('decideAfterLogin — 조회 성공', () => {
  it('계좌가 있으면 메인으로 가고 로컬 플래그를 남긴다(다른 PC 에서도 유효)', () => {
    expect(decideAfterLogin({ ok: true, count: 2 }, false)).toEqual({
      next: 'main', markOnboarded: true, reason: '',
    })
  })

  it('조회했고 정말 0개면 온보딩이 맞다', () => {
    expect(decideAfterLogin({ ok: true, count: 0 }, false)).toEqual({
      next: 'onboarding', markOnboarded: false, reason: '',
    })
  })

  it('0개여도 이미 온보딩을 마친 기록이 있으면 연동창을 다시 띄우지 않는다', () => {
    expect(decideAfterLogin({ ok: true, count: 0 }, true).next).toBe('main')
  })

  it('조회 0개일 때는 플래그를 새로 저장하지 않는다 — 마쳤다는 근거가 없다', () => {
    expect(decideAfterLogin({ ok: true, count: 0 }, false).markOnboarded).toBe(false)
  })
})

describe('decideAfterLogin — 조회 실패 (조각 ㋕″ 가 고치는 자리)', () => {
  it("★실패를 '계좌 없음' 으로 단정해 온보딩을 띄우지 않는다★", () => {
    const d = decideAfterLogin({ ok: false, reason: '/api/instances → 502: Bad Gateway' }, false)
    expect(d.next).toBe('blocked')
    expect(d.next).not.toBe('onboarding')
  })

  it('사유를 그대로 고객에게 전한다 — 지어내지 않는다', () => {
    expect(decideAfterLogin({ ok: false, reason: '서버가 응답하지 않습니다(140초 대기).' }, false).reason)
      .toBe('서버가 응답하지 않습니다(140초 대기).')
  })

  it('막을 때도 로컬 플래그를 새로 저장하지 않는다', () => {
    expect(decideAfterLogin({ ok: false, reason: 'x' }, false).markOnboarded).toBe(false)
  })

  it('★로컬 플래그는 폴백으로 살아 있다★ 이미 마친 고객은 조회가 실패해도 들어간다', () => {
    const d = decideAfterLogin({ ok: false, reason: 'x' }, true)
    expect(d.next).toBe('main')
    expect(d.reason).toBe('')
  })
})

describe('lookupFailureReason', () => {
  // ★옛 계약을 뒤집었다(조각 ⓜ-1ᵇ‴)★ 예전 이 테스트는 `'/api/instances → 503:'` 이
  // **그대로** 나오는 것을 계약으로 못박고 있었다. 그 문자열은 `LoginScreen.tsx:172`
  // 의 role="alert" 판에 그려진다 — 로그인 직후 고객이 읽는 자리다.
  it('내부 API 경로와 본문 껍데기를 싣지 않고 서버가 준 사유만 쓴다', () => {
    expect(
      lookupFailureReason(new Error('/api/instances → 500: {"detail":"계좌 목록을 읽지 못했습니다"}')),
    ).toBe('계좌 목록을 읽지 못했습니다')
  })

  it('사유 없이 상태코드만 온 실패는 «연결 실패» 라 하지 않고 코드를 남긴다', () => {
    // 503 은 서버에 닿은 것이다 — 「연결하지 못했습니다」라고 하면 거짓이다(§178).
    expect(lookupFailureReason(new Error('/api/instances → 503: '))).toBe(
      '서버가 사유를 주지 않았습니다. (503)',
    )
  })

  it('서버에 닿지도 못한 실패를 영어로 두지 않는다', () => {
    const t = lookupFailureReason(new TypeError('Failed to fetch'))
    expect(t).toContain('서버에 연결하지 못했습니다')
    expect(t).not.toContain('Failed to fetch')
  })

  it('메시지가 비었거나 Error 가 아니면 일반 문구로 대신한다', () => {
    expect(lookupFailureReason(new Error('   '))).toBe('서버에 연결하지 못했습니다.')
    expect(lookupFailureReason(undefined)).toBe('서버에 연결하지 못했습니다.')
    expect(lookupFailureReason({ status: 502 })).toBe('서버에 연결하지 못했습니다.')
  })

  it('문자열로 던진 것도 받는다 — 우리 클라이언트가 지은 한국어는 고쳐 쓰지 않는다', () => {
    expect(lookupFailureReason('network error')).toBe('network error')
    expect(lookupFailureReason('인증이 만료되었습니다.')).toBe('인증이 만료되었습니다.')
  })
})
