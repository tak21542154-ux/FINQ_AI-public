import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { aiPickLimitCap } from './aiPickLimitCap'

const __dirname = dirname(fileURLToPath(import.meta.url))

/**
 * 조각 `ᵈʳᵛ-ᵉⁿᵛʳᶜᵛˡⁱᵐ` — 환경설정 「추천 종목수 제한」이 ★실제로 걸리는가★.
 *
 * 이 칸은 2026-10-08 까지 ⟪적어도 읽는 자리가 0곳⟫ 이었다(네 화면이 적어 저장하고
 * 백엔드 모델에도 칸이 있는데 읽는 코드가 0건). 아래 시험이 그 0곳을 1곳으로 만든 것을
 * 못박고, 동시에 ★안 고친 고객의 화면이 한 글자도 안 바뀌는지★ 를 센다.
 */
describe('aiPickLimitCap — 「추천 종목수 제한」을 실제로 거는 한 벌', () => {
  it('저장소 기본값 10 · 후보 10개 — 아무것도 안 뺀다(안내 0글자)', () => {
    expect(aiPickLimitCap('10', 10)).toEqual({
      cap: 10, kept: 10, trimmed: 0, note: null,
    })
  })

  it('기본값 10 · 자산군 필터로 5개만 남은 주식 계좌 — 0픽셀', () => {
    const r = aiPickLimitCap('10', 5)
    expect(r.kept).toBe(5)
    expect(r.trimmed).toBe(0)
    expect(r.note).toBeNull()
  })

  it('★5 를 적은 고객은 5장만 받는다 — 읽는 자리가 생겼다★', () => {
    const r = aiPickLimitCap('5', 10)
    expect(r.cap).toBe(5)
    expect(r.kept).toBe(5)
    expect(r.trimmed).toBe(5)
  })

  it('★뺀 것을 침묵으로 두지 않는다★ 몇 개를 왜 뺐는지 적고 되돌릴 길까지 말한다', () => {
    const r = aiPickLimitCap('3', 10)
    expect(r.note).toContain('3개')
    expect(r.note).toContain('7개')
    expect(r.note).toContain('환경설정')
  })

  it('1 — 가장 좁은 한도도 그대로 걸린다(0 으로 떨어지지 않는다)', () => {
    const r = aiPickLimitCap('1', 10)
    expect(r.kept).toBe(1)
    expect(r.trimmed).toBe(9)
  })

  it('★0 을 ⟪무제한⟫ 도 ⟪끄기⟫ 도로 읽지 않는다★ 자르지 않고, 이 칸에서 할 수 있는 일을 적는다', () => {
    const r = aiPickLimitCap('0', 10)
    expect(r.cap).toBeNull()
    expect(r.kept).toBe(10)     // 후보를 숨기지 않는다 — 0장 화면을 만들지 않는다
    expect(r.trimmed).toBe(0)
    expect(r.note).toContain('1 이상')
  })

  /* ★이 시험은 ⟪뒤집혔다⟫ — 가리키던 기능이 생겼기 때문이다(조각 `ᵈʳᵛ-ᵉⁿᵛᵃⁱᵐᵒᵈᵉ`)★
     처음에는 「`aiMode` 를 읽는 코드가 0건이니 그 손잡이를 ★적지 말라★」 를 셌다.
     그 조각이 `lib/aiModeHalt.ts` 로 「정지」를 실제로 멈추게 했으므로 이제는 반대로
     ★그 손잡이를 적는지★ 와 ★그것이 진짜로 결선돼 있는지★ 를 센다 — 둘을 같이 세지
     않으면 안내만 남고 기능이 떨어져도 아무도 모른다(§178). */
  it('★0 을 적은 고객에게 ⟪진짜 끄는 칸⟫ 을 가리킨다 — 그 칸이 실제로 멈추게 된 뒤부터다★', () => {
    for (const raw of ['0', '-5', '-0.5']) {
      const r = aiPickLimitCap(raw, 10)
      expect(r.note, `raw=${raw}`).toContain('AI 모드')
      expect(r.note, `raw=${raw}`).toContain('정지')
    }
  })

  it('음수도 같은 갈래 — 적힌 값을 그대로 보여 준다', () => {
    const r = aiPickLimitCap('-5', 10)
    expect(r.cap).toBeNull()
    expect(r.kept).toBe(10)
    expect(r.note).toContain('-5')
  })

  it('★소수를 말없이 내리지 않는다★ 2.5 → 2 로 보는 것을 적는다(뺀 것이 0개여도)', () => {
    const r = aiPickLimitCap('2.5', 2)
    expect(r.cap).toBe(2)
    expect(r.trimmed).toBe(0)
    expect(r.note).toContain('2.5')
  })

  it('소수인데 실제로 뺐으면 ⟪뺐다⟫ 쪽 문구가 선다', () => {
    const r = aiPickLimitCap('2.9', 10)
    expect(r.cap).toBe(2)
    expect(r.trimmed).toBe(8)
    expect(r.note).toContain('8개')
  })

  it('빈칸·공백·숫자아님 — 한 글자도 말하지 않고 종전 동작(폰·웹 기본값이 빈칸이다)', () => {
    for (const raw of ['', '   ', 'abc', '1e', null, undefined]) {
      const r = aiPickLimitCap(raw, 10)
      expect(r.cap, `raw=${String(raw)}`).toBeNull()
      expect(r.kept).toBe(10)
      expect(r.note).toBeNull()
    }
  })

  it('후보가 0건인 화면에서는 제한 얘기를 꺼내지 않는다(빈 상태 문구가 이미 선다)', () => {
    for (const raw of ['3', '0', '']) {
      const r = aiPickLimitCap(raw, 0)
      expect(r.kept).toBe(0)
      expect(r.note, `raw=${raw}`).toBeNull()
    }
  })

  it('total 이 음수·NaN 이어도 터지지 않는다(아직 못 쟀을 때)', () => {
    expect(aiPickLimitCap('3', -1).kept).toBe(0)
    expect(aiPickLimitCap('3', Number.NaN).kept).toBe(0)
  })

  it('kept + trimmed 는 언제나 total 이다 — 후보를 잃어버리지 않는다', () => {
    for (const total of [1, 2, 5, 10]) {
      for (const raw of ['', '0', '1', '3', '10', '100', '2.5']) {
        const r = aiPickLimitCap(raw, total)
        expect(r.kept + r.trimmed, `${raw}/${total}`).toBe(total)
      }
    }
  })
})

/**
 * ★「읽는 자리 0곳」 이 1곳이 된 것을 ⟪소스로⟫ 못박는다★
 * 나중에 누가 이 결선을 떼면 이 시험이 빨개진다 — 고객이 적은 수가 다시 조용히
 * 무시되는 상태로 돌아가지 못한다.
 */
describe('AIRecommendations 가 그 한 벌을 실제로 부른다', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/trading/AIRecommendations.tsx'), 'utf8',
  )

  it('`aiPickLimitCap` 을 불러 쓴다', () => {
    expect(src).toContain('aiPickLimitCap')
    expect(src).toContain("from '../../lib/aiPickLimitCap'")
  })

  it('환경설정의 `recommendLimit` 을 그 한 벌에 넘긴다', () => {
    expect(src).toContain('recommendLimit')
  })

  it('★폭을 세는 쪽(`aiPickStripFit`)이 ⟪제한 적용 뒤⟫ 개수를 센다★', () => {
    // 제한으로 뺀 후보를 [＋N개 더] 가 다시 꺼내 주면 한도가 거짓이 된다.
    expect(src).toMatch(/aiPickStripFit\(\s*rowPx\s*,\s*cappedItems\.length/)
    expect(src).toMatch(/showAll\s*\?\s*cappedItems\s*:\s*cappedItems\.slice/)
  })
})
