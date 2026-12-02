import { describe, it, expect } from 'vitest'
import { riskLevelTone, tendencyTone } from './riskLevelTone'

describe('위험도 배지 색', () => {
  it('★판정 안 함(`-`)이 보통과 같은 색으로 찍히지 않는다★ — 이 회차가 고친 것', () => {
    const dash = riskLevelTone('-')
    const normal = riskLevelTone('보통')
    expect(dash.judged).toBe(false)
    expect(normal.judged).toBe(true)
    expect(dash.className).not.toBe(normal.className)
  })

  it('판정 안 함은 회색이고, 왜 없는지 한 줄이 붙는다', () => {
    const t = riskLevelTone('-')
    expect(t.className).toBe('text-slate-500')
    expect(t.title).toContain('판정하지 않았습니다')
  })

  it('판정값 셋의 색은 종전 그대로다 — 되던 것을 뺏지 않는다', () => {
    expect(riskLevelTone('높음').className).toBe('text-profit')
    expect(riskLevelTone('보통').className).toBe('text-warn')
    expect(riskLevelTone('낮음').className).toBe('text-loss')
    expect(riskLevelTone('높음').title).toBeNull()
  })

  it('빈 값·공백·null 도 판정 안 함으로 본다 — 모르는 값을 보통 색으로 말하지 않는다', () => {
    for (const v of ['', '   ', null, undefined]) {
      expect(riskLevelTone(v as string | null | undefined).judged).toBe(false)
    }
  })

  it('앞뒤 공백이 붙어 와도 판정값은 판정값이다', () => {
    expect(riskLevelTone(' 낮음 ')).toEqual({ className: 'text-loss', judged: true, title: null })
  })

  it('모르는 값이 오면 회색으로 찍고 받은 값을 그대로 밝힌다 — 삼키지 않는다', () => {
    const t = riskLevelTone('매우높음')
    expect(t.judged).toBe(false)
    expect(t.className).toBe('text-slate-500')
    expect(t.title).toContain('매우높음')
  })
})

describe('투자 성향 표시', () => {
  it('★비판정 둘이 실제 성향과 같은 굵기·색으로 서지 않는다★ — 이 회차가 고친 것', () => {
    const real = tendencyTone('공격형')
    for (const v of ['판정 보류', '데이터 부족']) {
      const t = tendencyTone(v)
      expect(t.judged).toBe(false)
      expect(t.className).not.toBe(real.className)
    }
    expect(real.judged).toBe(true)
  })

  it('판정된 성향의 표시는 종전 그대로다 — 되던 것을 뺏지 않는다', () => {
    for (const v of ['공격형', '방어형', '균형형']) {
      expect(tendencyTone(v).className).toBe('text-slate-100 font-bold')
      expect(tendencyTone(v).title).toBeNull()
    }
  })

  it('★모르는 값은 판정으로 본다 — 성향은 열린 집합이다(LLM 갈래)★', () => {
    // 위험도와 규칙이 반대다. LLM 이 새 성향 이름을 내면 멀쩡한 판정인데,
    // 이걸 회색으로 찍으면 '판정 안 함' 으로 잘못 읽힌다.
    const t = tendencyTone('안정추구형')
    expect(t.judged).toBe(true)
    expect(t.className).toBe('text-slate-100 font-bold')
  })

  it('빈 값·공백·null 은 판정 안 함으로 본다', () => {
    for (const v of ['', '   ', null, undefined]) {
      expect(tendencyTone(v as string | null | undefined).judged).toBe(false)
    }
  })

  it('판정 안 함은 옆 위험도 배지와 같은 회색이고, 왜 없는지 한 줄이 붙는다', () => {
    const t = tendencyTone('판정 보류')
    expect(t.className).toContain('text-slate-500')
    expect(t.className).toContain('font-normal')
    expect(t.title).toContain('판정하지 않았습니다')
    // 한 카드 안에서 두 자리가 같은 뜻을 다른 색으로 말하지 않는다
    expect(riskLevelTone('-').className).toContain('text-slate-500')
  })
})
