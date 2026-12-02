/**
 * 환경설정 모달이 ⟪화면 꼴⟫ 두 행을 실제로 배선했는지 — 배선 시험
 * (2026-10-09 · 조각 `ᵈʳᵛ-ᵉⁿᵛᵈⁱˢᵖᶜˡʳ`)
 *
 * ★왜 소스를 읽어 재나★ 순수 시험(`envDisplayEntry.test.ts`)은 함수가 **옳은 값을
 * 내는지**만 본다. 그 함수를 **부르는 곳이 0곳**이어도 전부 초록이다 — 이 조각이 고친
 * 것이 바로 그 꼴이다: `colorMode` 칸은 2026-07 부터 있었는데 그것을 읽는 자리가
 * 저장소 전체에 **0건**이라 [적용]을 눌러도 화면이 한 픽셀도 안 바뀌었다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const modal = readFileSync(resolve(__dirname, '../components/modals/EnvSettingsModal.tsx'), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = modal.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('환경설정 모달 — 「색상모드」가 실제 테마에 닿는다', () => {
  it('한 벌을 부른다 — 모달이 판정을 손으로 베끼지 않는다', () => {
    expect(body).toContain("from '../../lib/envDisplayEntry'")
    expect(body).toContain('envColorModeTheme(')
    expect(body).toContain('envColorModeOf(')
  })

  it('★테마를 실제로 세운다★ 접근성 저장소의 setTheme 을 부른다', () => {
    expect(body).toContain("from '../../store/useAccessibilityStore'")
    expect(body).toContain('setTheme(')
  })

  it('★열 때 ⟪실제 테마⟫ 로 버튼을 세운다★ 그림자 값으로 세우지 않는다', () => {
    expect(body).toContain('colorMode: envColorModeOf(theme)')
  })

  it('★[초기화]도 화면에 닿는다★ 버튼만 다크로 세우고 끝내지 않는다', () => {
    expect(body).toContain('envColorModeTheme(DEFAULT_ENV_SETTINGS.colorMode)')
  })

  it('★모르는 값이면 건드리지 않는다★ null 을 그냥 넘기지 않는다', () => {
    expect(body).toMatch(/if \(nextTheme && nextTheme !== theme\) setTheme\(nextTheme\)/)
  })
})

describe('환경설정 모달 — 「글꼴」은 말로 닫는다', () => {
  it('안내 한 벌을 부르고 ⟪말만 하는 상자⟫ 에 싣는다', () => {
    expect(body).toContain('envFontModeNotes(draft, fontScale)')
    expect(body).toContain('...fontModeNotes')
  })

  it('★글꼴을 배선하지는 않았다 — 포개지지 않는다(§178)★', () => {
    // 1:1 이 아닌 것을 억지로 포개면 같은 낱말이 두 화면에서 다른 수가 된다.
    expect(body).not.toContain('setFontScale(')
  })
})
