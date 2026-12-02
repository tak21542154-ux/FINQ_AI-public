import { describe, it, expect } from 'vitest'
import { licenseBadge } from './licenseBadge'

describe('licenseBadge — 모르면 아무 말도 하지 않는다(§178)', () => {
  it('응답이 없으면 그리지 않는다', () => {
    expect(licenseBadge(null)).toBeNull()
    expect(licenseBadge(undefined)).toBeNull()
  })

  it('ok 가 true 가 아니면 그리지 않는다', () => {
    expect(licenseBadge({ ok: false, days_left: 5 })).toBeNull()
    expect(licenseBadge({ days_left: 5 })).toBeNull()
  })

  it('남은 일수를 모르고 has_license 도 안 오면 있다고도 없다고도 하지 않는다', () => {
    // 옛 서버·부분 응답
    expect(licenseBadge({ ok: true })).toBeNull()
    expect(licenseBadge({ ok: true, days_left: null })).toBeNull()
    expect(licenseBadge({ ok: true, days_left: NaN })).toBeNull()
  })
})

describe('licenseBadge — 라이센스가 없을 때(이 조각이 고친 자리)', () => {
  // 백엔드 account.py:236 이 실제로 주는 모양
  const noLicense = {
    ok: true,
    has_license: false,
    license_type: 'trial',
    license_label: '🎯 무료체험',
    days_left: null,
    end_date: null,
  }

  it('999 일 남았다고 하지 않는다 — 없다고 적는다', () => {
    const b = licenseBadge(noLicense)!
    expect(b.tone).toBe('none')
    expect(b.label).toBe('라이센스 없음')
    expect(b.label).not.toContain('999')
    expect(b.title).not.toContain('999')
  })

  it('초록 ✅ 로 안심시키지 않는다', () => {
    expect(licenseBadge(noLicense)!.icon).not.toBe('✅')
  })

  it('한도가 사라졌다고 넓혀 말하지 않는다 — 기본 한도로 동작한다고 적는다', () => {
    expect(licenseBadge(noLicense)!.title).toContain('기본 한도')
  })
})

describe('licenseBadge — 남은 일수 갈래', () => {
  const at = (days_left: number) =>
    licenseBadge({ ok: true, has_license: true, license_label: '🥇 골드', days_left })!

  it('만료 당일은 「오늘 만료」다 — 종전엔 이 갈래가 죽어 「만료 +0일」이었다', () => {
    expect(at(0).label).toBe('오늘 만료')
    expect(at(0).tone).toBe('urgent')
  })

  it('지났으면 지난 날수를 적는다', () => {
    expect(at(-3).label).toBe('만료 +3일')
    expect(at(-3).tone).toBe('expired')
    expect(at(-3).icon).toBe('🔴')
  })

  it('남았으면 D-N 이다', () => {
    expect(at(1).label).toBe('D-1 만료')
    expect(at(45).label).toBe('D-45 만료')
  })

  it('경계값 — 3/7/30 에서 색이 갈린다', () => {
    expect(at(3).tone).toBe('urgent')
    expect(at(4).tone).toBe('warn')
    expect(at(7).tone).toBe('warn')
    expect(at(8).tone).toBe('soon')
    expect(at(30).tone).toBe('soon')
    expect(at(31).tone).toBe('ok')
  })

  it('소수는 버린다(서버가 정수를 주지만 방어)', () => {
    expect(at(2.9).label).toBe('D-2 만료')
  })
})

describe('licenseBadge — 등급 이름을 지어내지 않는다', () => {
  it('서버가 쓴 이름을 그대로 옮긴다', () => {
    const b = licenseBadge({ ok: true, has_license: true, license_label: '💎 다이아', days_left: 10 })!
    expect(b.title).toContain('💎 다이아')
  })

  it('label 이 없으면 type 을 쓴다', () => {
    const b = licenseBadge({ ok: true, has_license: true, license_type: 'pro', days_left: 10 })!
    expect(b.title).toContain('pro')
  })

  it('둘 다 없으면 「라이센스」로만 적는다 — undefined 를 찍지 않는다', () => {
    const b = licenseBadge({ ok: true, has_license: true, days_left: 10 })!
    expect(b.title).not.toContain('undefined')
    expect(b.title).toBe('라이센스 · D-10 만료')
  })
})
