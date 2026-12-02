import { describe, it, expect } from 'vitest'
import { shouldRestoreMainScreen } from './sessionRestore'

describe('shouldRestoreMainScreen — 토큰이 없으면 무조건 로그인 화면(§178)', () => {
  it('sessionActive·autoLogin 이 둘 다 true 여도 토큰이 없으면 false', () => {
    expect(
      shouldRestoreMainScreen({ hasToken: false, sessionActive: true, autoLogin: true }),
    ).toBe(false)
  })

  it('sessionActive 만 true, 토큰 없음 → false', () => {
    expect(
      shouldRestoreMainScreen({ hasToken: false, sessionActive: true, autoLogin: false }),
    ).toBe(false)
  })

  it('autoLogin 만 true, 토큰 없음 → false', () => {
    expect(
      shouldRestoreMainScreen({ hasToken: false, sessionActive: false, autoLogin: true }),
    ).toBe(false)
  })

  it('셋 다 false → false', () => {
    expect(
      shouldRestoreMainScreen({ hasToken: false, sessionActive: false, autoLogin: false }),
    ).toBe(false)
  })
})

describe('shouldRestoreMainScreen — 토큰이 있을 때: 둘 중 하나만 서도 복원한다', () => {
  it('★버그1★ 같은 실행 내 새로고침(sessionActive) — autoLogin 과 무관하게 true', () => {
    expect(
      shouldRestoreMainScreen({ hasToken: true, sessionActive: true, autoLogin: false }),
    ).toBe(true)
  })

  it('★버그2★ 완전 재시작인데 "자동 로그인"을 켜고 로그인했다(autoLogin) — true', () => {
    expect(
      shouldRestoreMainScreen({ hasToken: true, sessionActive: false, autoLogin: true }),
    ).toBe(true)
  })

  it('둘 다 서면(같은 실행에서 자동 로그인도 켬) 당연히 true', () => {
    expect(
      shouldRestoreMainScreen({ hasToken: true, sessionActive: true, autoLogin: true }),
    ).toBe(true)
  })

  it('토큰은 있는데 둘 다 안 섰다 — 완전 재시작 + 자동 로그인 꺼짐 → 로그인 화면이 맞다', () => {
    expect(
      shouldRestoreMainScreen({ hasToken: true, sessionActive: false, autoLogin: false }),
    ).toBe(false)
  })
})
