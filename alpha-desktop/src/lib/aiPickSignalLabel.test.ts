/**
 * aiPickSignalLabel 시험 — 판정 + 배선 + ★폰 대조★.
 *
 * 순수함수만 세면 자리가 다시 빠져도 초록이라, 화면 소스와 ★폰 소스★ 를 읽어
 * ⒜ PC 카드가 이 한 벌을 부르는가 ⒝ `%` 를 되살리지 않았는가 ⒞ 폰이 쓰는
 * 낱말과 갈리지 않았는가 를 함께 못박는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { aiPickSignalLabel, AI_PICK_SIGNAL_PREFIX } from './aiPickSignalLabel'

const PC_SRC = readFileSync(
  resolve(__dirname, '../components/trading/AIRecommendations.tsx'),
  'utf-8',
)
const PHONE_SRC = readFileSync(
  resolve(__dirname, '../../../alpha-mobile/app/ai-picks.tsx'),
  'utf-8',
)

describe('aiPickSignalLabel — 판정', () => {
  it('점수가 있으면 「신호 NN」 — 100 을 곱해 반올림한 정수다', () => {
    expect(aiPickSignalLabel(0.43)).toBe('신호 43')
    expect(aiPickSignalLabel(1)).toBe('신호 100')
    expect(aiPickSignalLabel(0.005)).toBe('신호 1')
  })

  it('★`%` 를 한 글자도 적지 않는다★ — 그 글자가 이 수를 확률로 읽히게 했다', () => {
    for (const s of [0.1, 0.43, 0.77, 1]) {
      expect(aiPickSignalLabel(s)).not.toContain('%')
    }
  })

  it('★모르면 침묵한다★ — 없음·숫자 아님·NaN·Infinity·음수는 빈 문자열', () => {
    expect(aiPickSignalLabel(undefined)).toBe('')
    expect(aiPickSignalLabel(null)).toBe('')
    expect(aiPickSignalLabel('0.43')).toBe('')
    expect(aiPickSignalLabel(Number.NaN)).toBe('')
    expect(aiPickSignalLabel(Number.POSITIVE_INFINITY)).toBe('')
    expect(aiPickSignalLabel(Number.NEGATIVE_INFINITY)).toBe('')
    expect(aiPickSignalLabel(-0.2)).toBe('')
  })

  it('★⟪잰 0⟫ 은 적는다 — 「신호 0」★ 침묵하면 ⟪못 쟀다⟫ 와 구별이 0개다(§178)', () => {
    expect(aiPickSignalLabel(0)).toBe('신호 0')
    // 반올림으로 0 이 되는 양수도 같다 — 폰과 같은 셈이라 같은 글자가 나온다.
    expect(aiPickSignalLabel(0.004)).toBe('신호 0')
  })

  it('★⟪잰 값⟫ 과 ⟪아닌 것⟫ 만 가른다 — 0 은 적고, 숫자가 아닌 것만 침묵한다', () => {
    // 이 회차가 ★일부러 바꾼 자리★ 다. 종전은 `s > 0` 이라 0 도 침묵했다.
    const shows = (s: unknown) => typeof s === 'number' && Number.isFinite(s) && s >= 0
    for (const s of [undefined, null, '0.43', Number.NaN, -1, 0, 0.001, 0.43, 1]) {
      expect(aiPickSignalLabel(s) !== '').toBe(shows(s))
    }
  })

  it('반올림 경계 — 0.435 는 44, 0.434 는 43', () => {
    expect(aiPickSignalLabel(0.435)).toBe('신호 44')
    expect(aiPickSignalLabel(0.434)).toBe('신호 43')
  })
})

describe('aiPickSignalLabel — 폰 대조(같은 수를 두 기기가 다르게 읽지 않는다)', () => {
  it('폰 카드도 같은 낱말을 쓴다 — 「신호」', () => {
    expect(AI_PICK_SIGNAL_PREFIX).toBe('신호')
    expect(PHONE_SRC).toContain('신호 <Text')
  })

  it('폰도 같은 셈이다 — `Math.round(score * 100)`', () => {
    expect(PHONE_SRC).toMatch(/Math\.round\(item\.score \* 100\)/)
  })

  it('★폰은 `score 0` 도 조건 없이 적는다 — PC 가 그 자리만 침묵하고 있었다★', () => {
    // 폰 `ai-picks.tsx` 의 그 토막에는 `score > 0` 꼴의 문이 ★0개★ 다.
    const at = PHONE_SRC.indexOf('신호 <Text')
    expect(at).toBeGreaterThan(-1)
    const head = PHONE_SRC.slice(at - 120, at + 220)
    expect(head).not.toMatch(/score\s*[>!]==?\s*0|score\s*>\s*0/)
    // 그래서 PC 도 0 을 적어야 두 기기가 같은 말을 한다.
    expect(aiPickSignalLabel(0)).toBe('신호 0')
  })

  it('폰 카드는 그 수에 `%` 를 붙이지 않는다 — PC 만 붙이고 있었다', () => {
    const head = PHONE_SRC.slice(
      PHONE_SRC.indexOf('신호 <Text'),
      PHONE_SRC.indexOf('신호 <Text') + 220,
    )
    expect(head).not.toContain('%')
  })
})

describe('aiPickSignalLabel — 배선(PC 카드)', () => {
  it('PC 카드가 이 한 벌을 부른다', () => {
    expect(PC_SRC).toContain("from '../../lib/aiPickSignalLabel'")
    expect(PC_SRC).toMatch(/const conf = aiPickSignalLabel\(r\.score\)/)
  })

  it('★`%` 를 손으로 다시 짓지 않는다★ — 되돌아오면 이 시험이 빨강이다', () => {
    expect(PC_SRC).not.toMatch(/Math\.round\(r\.score \* 100\)/)
    expect(PC_SRC).not.toContain('${Math.round(r.score * 100)}%')
  })

  it('그 토막은 종전 그 자리(1줄 오른쪽 끝)에 종전 그 조건으로 선다', () => {
    // `conf &&` 가 빠지면 빈 문자열이 자리를 차지해 레이아웃이 밀린다.
    expect(PC_SRC).toMatch(/\{conf && <span className="ml-auto font-mono opacity-70">\{conf\}<\/span>\}/)
  })
})
