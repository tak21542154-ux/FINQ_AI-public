/**
 * 환경설정 「기본설정」 ⟪화면 꼴⟫ 두 행 — 색상모드 배선·글꼴 안내 시험
 * (2026-10-09 · 조각 `ᵈʳᵛ-ᵉⁿᵛᵈⁱˢᵖᶜˡʳ`)
 */
import { describe, it, expect } from 'vitest'
import {
  ENV_DISPLAY_REAL_PATH, envColorModeOf, envColorModeTheme, envFontModeNotes,
} from './envDisplayEntry'
import { DEFAULT_ENV_SETTINGS } from '../store/useEnvSettingsStore'
import { DEFAULT_THEME, THEME_OPTIONS } from '../store/useAccessibilityStore'

describe('색상모드 ↔ 테마 — 1:1 로 포개진다', () => {
  it('두 낱말이 각각 light·dark 로 간다', () => {
    expect(envColorModeTheme('라이트모드')).toBe('light')
    expect(envColorModeTheme('다크모드')).toBe('dark')
  })

  it('★모르면 null 이다 — 테마를 건드리지 않는다(§178)★', () => {
    expect(envColorModeTheme(null)).toBeNull()
    expect(envColorModeTheme(undefined)).toBeNull()
    // 옛 저장본·손으로 고친 localStorage
    expect(envColorModeTheme('밝게' as never)).toBeNull()
  })

  it('거꾸로도 포개진다 — 모달을 열 때 ⟪실제 테마⟫ 로 버튼을 세운다', () => {
    expect(envColorModeOf('light')).toBe('라이트모드')
    expect(envColorModeOf('dark')).toBe('다크모드')
    // 못 읽었으면 기본(다크) — 라이트라고 거짓으로 세우지 않는다
    expect(envColorModeOf(null)).toBe('다크모드')
    expect(envColorModeOf(undefined)).toBe('다크모드')
  })

  it('왕복이 제자리다 — 열었다 [적용]만 눌러도 테마가 안 바뀐다', () => {
    for (const o of THEME_OPTIONS) {
      expect(envColorModeTheme(envColorModeOf(o.value))).toBe(o.value)
    }
  })

  it('환경설정 기본값(다크모드)과 접근성 기본 테마가 어긋나지 않는다', () => {
    expect(envColorModeTheme(DEFAULT_ENV_SETTINGS.colorMode)).toBe(DEFAULT_THEME)
  })
})

describe('글꼴 — 포갤 수 없으므로 배선하지 않고 말한다', () => {
  it('★기본값(선명)인 고객에게는 0픽셀★ 누른 적이 없으면 거짓 기대도 없다', () => {
    expect(envFontModeNotes({ fontMode: '선명' }, 100)).toEqual([])
    expect(envFontModeNotes({ fontMode: DEFAULT_ENV_SETTINGS.fontMode }, 145)).toEqual([])
    expect(envFontModeNotes({}, 100)).toEqual([])
    expect(envFontModeNotes({ fontMode: null }, 100)).toEqual([])
  })

  it('누른 고객에게는 ⟪안 바뀐다⟫ 와 ⟪실제로 바꾸는 자리⟫ 를 적는다', () => {
    for (const m of ['보통', '크게'] as const) {
      const [n] = envFontModeNotes({ fontMode: m }, 115)
      expect(n).toContain(`글꼴 [${m}]`)
      expect(n).toContain('0곳')
      expect(n).toContain(ENV_DISPLAY_REAL_PATH)
      expect(n).toContain('115%')
    }
  })

  it('★못 읽은 배율은 지어내지 않는다(§178)★ 괄호를 아예 안 적는다', () => {
    const [n] = envFontModeNotes({ fontMode: '크게' })
    expect(n).toContain('글꼴 [크게]')
    expect(n).not.toContain('지금')
    expect(n).not.toContain('%)')
  })
})
