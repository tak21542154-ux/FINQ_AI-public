import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ENV_EXIT_PCT, envSentExitPct, envExitPctNotes } from './envExitPctEntry'
import { DEFAULT_ENV_SETTINGS } from '../store/useEnvSettingsStore'

/* 조각 `ᵈʳᵛ-ᵉⁿᵛᵉˣᵗᵖᶜᵗ` — 환경설정 「목표선/손절선 %」 두 칸은 상·하한이 없는데 그 값을
   전략 폼을 거치지 않고 싣는 세 경로가 `clamp(… || 기본값, 0.1, 100)` 로 **말없이 고쳐서**
   등록한다. 이 파일은 ⑴ 우리가 읽는 수가 그 세 경로가 싣는 수와 ★같은지★ ·
   ⑵ 달라질 때만 말하는지 · ⑶ 세 경로의 그 줄이 ★그대로인지★ 를 센다. */

/** 세 경로(`RegisterConfirmModal`·`ImageProposeModal`·`AIRecommendations`)의 식 그대로. */
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const asThreePathsTarget = (raw: unknown) => clamp(Number(raw) || 5, 0.1, 100)
const asThreePathsStopLoss = (raw: unknown) => clamp(Number(raw) || 7, 0.1, 100)

const CASES: unknown[] = [
  '5.0', '7.0', '2', '0.1', '0.05', '0.09', '100', '100.1', '150', '999',
  '0', '0.0', '', '   ', 'abc', '-3', '-0.05', '-100', '-999',
  5, 7, 0, -3, 0.05, 100, 150, NaN, Infinity, -Infinity,
]

describe('envSentExitPct — 세 경로가 싣는 수와 한 글자도 다르지 않다', () => {
  it('목표선: 모든 갈래에서 세 경로의 식과 같은 수다', () => {
    for (const c of CASES) {
      expect(envSentExitPct(c as string, ENV_EXIT_PCT.targetFallback)).toBe(asThreePathsTarget(c))
    }
  })

  it('손절선: 모든 갈래에서 세 경로의 식과 같은 수다', () => {
    for (const c of CASES) {
      expect(envSentExitPct(c as string, ENV_EXIT_PCT.stopLossFallback)).toBe(asThreePathsStopLoss(c))
    }
  })

  it('★0 은 ⟪끄기⟫ 가 아니라 기본값이 된다★ — 이 조각의 핵이다', () => {
    expect(envSentExitPct('0', ENV_EXIT_PCT.targetFallback)).toBe(5)
    expect(envSentExitPct('0', ENV_EXIT_PCT.stopLossFallback)).toBe(7)
    expect(envSentExitPct('', ENV_EXIT_PCT.targetFallback)).toBe(5)
  })

  it('★음수는 기본값으로 안 떨어지고 하한 0.1 이 된다★ — 두 번째 핵이다', () => {
    expect(envSentExitPct('-3', ENV_EXIT_PCT.stopLossFallback)).toBe(0.1)
    expect(envSentExitPct('-3', ENV_EXIT_PCT.targetFallback)).toBe(0.1)
    expect(envSentExitPct('-999', ENV_EXIT_PCT.stopLossFallback)).toBe(0.1)
  })
})

describe('envExitPctNotes — 달라질 때만 말한다', () => {
  it('저장소 기본값(5.0 · 7.0)에서는 0줄이다 — 아무것도 안 고친 고객의 화면은 안 바뀐다', () => {
    expect(envExitPctNotes(DEFAULT_ENV_SETTINGS)).toEqual([])
    expect(envExitPctNotes({ targetPct: '5.0', stopLossPct: '7.0' })).toEqual([])
  })

  it('그대로 실리는 값에서는 0줄이다', () => {
    for (const v of ['0.1', '0.5', '1', '2.5', '50', '99.5', '100']) {
      expect(envExitPctNotes({ targetPct: v, stopLossPct: v })).toEqual([])
    }
  })

  it('모르면 침묵한다 — 칸을 안 넘기면 0줄', () => {
    expect(envExitPctNotes({})).toEqual([])
    expect(envExitPctNotes({ targetPct: null, stopLossPct: undefined })).toEqual([])
  })

  it('0 이면 ⟪켜진다⟫ 고 말한다', () => {
    const n = envExitPctNotes({ targetPct: '0', stopLossPct: '0' })
    expect(n).toHaveLength(2)
    expect(n[0]).toContain('목표선')
    expect(n[0]).toContain('5%')
    expect(n[0]).toContain('**익절이 켜집니다**')
    expect(n[1]).toContain('7%')
    expect(n[1]).toContain('**손절이 켜집니다**')
  })

  it('빈칸도 0 과 같은 말을 한다', () => {
    expect(envExitPctNotes({ targetPct: '' })).toHaveLength(1)
    expect(envExitPctNotes({ targetPct: '' })[0]).toContain('5%')
  })

  it('음수면 ⟪빼기 없이 적는 칸⟫ 이라고 말하고 0.1% 를 적는다', () => {
    const n = envExitPctNotes({ stopLossPct: '-3' })
    expect(n).toHaveLength(1)
    expect(n[0]).toContain('-3%')
    expect(n[0]).toContain('빼기 없이')
    expect(n[0]).toContain('0.1%')
  })

  it('상한을 넘기면 100% 가 실린다고 말한다', () => {
    const n = envExitPctNotes({ targetPct: '150' })
    expect(n).toHaveLength(1)
    expect(n[0]).toContain('150%')
    expect(n[0]).toContain('100%')
    expect(n[0]).toContain('0.1~100%')
  })

  it('하한 미만이면 0.1% 가 실린다고 말한다', () => {
    const n = envExitPctNotes({ stopLossPct: '0.05' })
    expect(n).toHaveLength(1)
    expect(n[0]).toContain('0.05%')
    expect(n[0]).toContain('0.1%')
  })

  it('숫자로 안 읽히면 기본값을 적는다', () => {
    expect(envExitPctNotes({ targetPct: 'abc' })[0]).toContain('숫자로 읽히지 않습니다')
    expect(envExitPctNotes({ targetPct: 'abc' })[0]).toContain('5%')
  })

  it('모든 문장이 ⟪어디에 실리는가⟫ 를 적는다', () => {
    for (const v of ['0', '-3', '150', '0.05', 'abc', '']) {
      for (const n of envExitPctNotes({ targetPct: v, stopLossPct: v })) {
        expect(n).toContain('조건검색식 등록·이미지 제안·AI 추천')
      }
    }
  })
})

describe('★세 경로가 보내는 줄은 한 글자도 안 바뀌었다(§178)★', () => {
  const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8')

  it('조건검색 등록은 종전 `clamp(… || 5|7, 0.1, 100)` 그대로다', () => {
    const src = read('components/condition/RegisterConfirmModal.tsx')
    expect(src).toContain('Number(env.targetPct) || 5')
    expect(src).toContain('Number(env.stopLossPct) || 7')
    expect(src).toContain('0.1, 100)')
  })

  /* ★셋째(AI 포착)는 ⟪같은 식을 한 벌로 옮겼다⟫ — 수는 그대로다(2026-10-12 · 조각
     `ᵈʳᵛ-ᵉⁿᵛʰˢⁿᵒᵗᵉ` ㊁㉠)★ 그 창이 [등록] 전에 ⟪절반익절 트리거⟫ 를 적으려면 그 수를
     그리는 자리에서도 읽어야 해서 `aiPickExitPlan` 으로 떼어 냈다. ⟹ 이 잣대는
     ★같은 사실을 옮겨 간 자리에서 센다★ — 폴백·범위가 한 글자라도 달라지면 빨개진다. */
  /* ★2026-10-12 · 조각 ㊁㉡ — 이미지 배치도 같은 사유로 그 한 벌에 묶였다★ 배치가
     [예] 전에 ⟪절반익절 트리거⟫ 를 적으려면 종목마다의 목표선을 ★그리는 자리에서★
     읽어야 한다. ⟹ 「두 파일 + 한 벌」 이 「한 파일 + 두 화면 + 한 벌」 이 되었다. */
  it('AI 포착·이미지 배치는 그 식을 `aiPickExitPlan` 한 벌에 두고 거기서 받는다', () => {
    for (const p of [
      'components/trading/AIRecommendations.tsx',
      'components/modals/ImageProposeModal.tsx',
    ]) {
      const screen = read(p)
      expect(screen).toContain('aiPickExitPlan({')
      // 화면이 제 자리에서 다시 셈하지 않는다 — 갈라질 자리를 안 남긴다.
      expect(screen).not.toContain('Number(env.targetPct) || 5')
      expect(screen).not.toContain('Number(env.stopLossPct) || 7')
    }

    const lib = read('lib/aiPickOrderPlan.ts')
    expect(lib).toContain('Number(input.envTargetPct) || 5')
    expect(lib).toContain('Number(input.envStopLossPct) || 7')
    expect(lib).toContain('0.1, 100)')
  })

  it('이 파일의 상수가 그 줄의 범위·기본값과 같다', () => {
    expect(ENV_EXIT_PCT.min).toBe(0.1)
    expect(ENV_EXIT_PCT.max).toBe(100)
    expect(ENV_EXIT_PCT.targetFallback).toBe(5)
    expect(ENV_EXIT_PCT.stopLossFallback).toBe(7)
  })

  it('환경설정 모달의 두 칸에 상·하한이 서 있다 — 스피너가 범위를 안 넘는다', () => {
    const src = read('components/modals/EnvSettingsModal.tsx')
    const rows = src.split('\n').filter((l) => /set\('(targetPct|stopLossPct)'/.test(l))
    expect(rows).toHaveLength(2)
    for (const l of rows) {
      expect(l).toMatch(/min=\{0\}/)
      expect(l).toMatch(/max=\{ENV_EXIT_PCT\.max\}/)
    }
  })
})
