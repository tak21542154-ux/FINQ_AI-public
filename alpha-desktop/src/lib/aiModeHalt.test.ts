import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { aiModeHalt } from './aiModeHalt'

const __dirname = dirname(fileURLToPath(import.meta.url))

/**
 * 조각 `ᵈʳᵛ-ᵉⁿᵛᵃⁱᵐᵒᵈᵉ` — 환경설정 「AI 모드 = 정지」가 ★실제로 멈추는가★.
 *
 * 이 칸은 2026-10-08 까지 ⟪적어도 읽는 자리가 0곳⟫ 이었다(모달이 적어 저장하고 백엔드
 * 모델에도 있는데 PC 에서 읽는 코드가 0건 — 선언 2줄 + 입력칸 1곳뿐). 아래 시험이
 * 그 0곳을 1곳으로 만든 것을 못박고, ★안 건드린 고객의 화면이 0픽셀인지★ 를 같이 센다.
 */
describe('aiModeHalt — 「AI 모드」의 「정지」를 실제로 멈추는 한 벌', () => {
  it('★「정지」면 멈춘다 — 멈추는 자리가 생겼다★', () => {
    const r = aiModeHalt('정지')
    expect(r.halted).toBe(true)
    expect(r.note).toBeTruthy()
    expect(r.hint).toBeTruthy()
  })

  it('저장소 기본값 「포착」 — 어제와 한 바이트도 같다(안내 0글자)', () => {
    expect(aiModeHalt('포착')).toEqual({ halted: false, note: null, hint: null })
  })

  it('★모르는 값을 ⟪끄기⟫ 로 읽지 않는다★ 옛 저장본·빈칸·영문도 멈추지 않는다', () => {
    for (const raw of ['', '   ', 'stop', 'OFF', '중지', '정지중', '포착정지', null, undefined]) {
      const r = aiModeHalt(raw)
      expect(r.halted, `raw=${String(raw)}`).toBe(false)
      expect(r.note).toBeNull()
    }
  })

  it('앞뒤 공백이 섞인 「 정지 」 는 같은 뜻이다(저장본 들쭉날쭉 대비)', () => {
    expect(aiModeHalt(' 정지 ').halted).toBe(true)
    expect(aiModeHalt('\t정지\n').halted).toBe(true)
  })

  it('★비우고 입을 닫지 않는다★ 사유와 되돌릴 길을 둘 다 적는다(§178)', () => {
    const r = aiModeHalt('정지')
    expect(r.note).toContain('AI 모드')
    expect(r.note).toContain('정지')
    expect(r.hint).toContain('환경설정')
    expect(r.hint).toContain('포착')
  })

  it('★멈추지 ⟪않는⟫ 것도 말한다★ 「전략 정지」로 읽은 고객이 돈 걸린 전략을 멈춘 줄 알면 안 된다', () => {
    const r = aiModeHalt('정지')
    expect(r.hint).toContain('등록된 전략')
    expect(r.hint).toContain('그대로')
  })

  it('금지표현 0건 — 「자동매매」·「수익보장」을 쓰지 않는다(컴플라이언스)', () => {
    const r = aiModeHalt('정지')
    const all = `${r.note} ${r.hint}`
    for (const banned of ['자동매매', '수익보장', '일임', '투자자문']) {
      expect(all, banned).not.toContain(banned)
    }
  })
})

/**
 * ★「읽는 자리 0곳」 이 1곳이 된 것을 ⟪소스로⟫ 못박는다★
 * 나중에 누가 이 결선을 떼면 이 시험이 빨개진다 — 「정지」가 다시 아무것도 끄지 않는
 * 상태로 조용히 돌아가지 못한다.
 */
describe('AIRecommendations 가 그 한 벌을 실제로 부른다', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/trading/AIRecommendations.tsx'), 'utf8',
  )

  it('`aiModeHalt` 를 불러 쓰고 환경설정의 `aiMode` 를 넘긴다', () => {
    expect(src).toContain("from '../../lib/aiModeHalt'")
    expect(src).toMatch(/aiModeHalt\(\s*env\.aiMode\s*\)/)
  })

  it('★멈췄으면 카드를 0장 그린다★ (스트립 대신 사유 줄로 조기 반환)', () => {
    expect(src).toMatch(/if\s*\(halt\.halted\)\s*\{\s*\n\s*return \(/)
  })

  it('★멈췄으면 1분 폴링(`/api/ai/scan`)도 0회다★ — 감추기만 하면 「정지」가 거짓이다', () => {
    expect(src).toMatch(/if\s*\(halt\.halted\)\s*\{\s*setLoading\(false\);\s*return\s*\}/)
    // 「포착」으로 되돌리면 그 effect 가 다시 돌아야 한다 — 의존성에 들어 있는지 센다.
    expect(src).toMatch(/\}, \[retryTick, halt\.halted\]\)/)
  })
})
