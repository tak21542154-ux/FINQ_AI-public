import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { envSentSplitCount, envSplitCountNotes } from './envSplitCountEntry'
import { FORM_SAVE_SPLIT_COUNT, formSentSplitCount } from './scheduledEntry'

/* 조각 `ᵈʳᵛ-ᵉⁿᵛˢᵖᶜⁿᵗ` — 환경설정 「분할매수/분할매도 N회」 두 칸은 상·하한이 없는데
   그 값을 전략 폼을 거치지 않고 싣는 세 경로가 `clamp(…, 1, 20)` 로 **말없이 고쳐서**
   등록한다. 이 파일은 ⑴ 우리가 읽는 수가 그 세 경로가 싣는 수와 ★같은지★ 와
   ⑵ 달라질 때만 말하는지를 센다. */

/** 세 경로(`RegisterConfirmModal`·`ImageProposeModal`·`AIRecommendations`)의 식 그대로. */
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const asThreePathsSend = (raw: unknown) => clamp(Math.round(Number(raw) || 1), 1, 20)

describe('envSentSplitCount — 세 경로가 싣는 수와 한 글자도 다르지 않다', () => {
  it('모든 갈래에서 세 경로의 식과 같은 수다', () => {
    const cases: unknown[] = [
      '1', '2', '20', '21', '50', '999', '0', '', '   ', 'abc', '-5', '-0.4',
      '2.5', '2.4', '0.4', '0.6', '19.5', '20.4', '20.6', 1, 20, 50, 0, -3, 2.5, NaN,
    ]
    for (const c of cases) {
      expect(envSentSplitCount(c as string)).toBe(asThreePathsSend(c))
    }
  })

  it('전략 폼이 쓰는 식 한 벌을 그대로 쓴다 — 새 판정 틀이 아니다', () => {
    for (const c of ['1', '50', '0', '2.5', '-5', 'abc', '']) {
      expect(envSentSplitCount(c)).toBe(formSentSplitCount(c))
    }
  })

  it('범위는 백엔드와 같은 한 곳에서만 읽는다', () => {
    expect(FORM_SAVE_SPLIT_COUNT).toEqual({ min: 1, max: 20, fallback: 1 })
    expect(envSentSplitCount('999')).toBe(FORM_SAVE_SPLIT_COUNT.max)
    expect(envSentSplitCount('-999')).toBe(FORM_SAVE_SPLIT_COUNT.min)
  })
})

describe('envSplitCountNotes — 적은 값과 실리는 값이 다를 때만 말한다', () => {
  it('저장소 기본값(1회)과 범위 안의 정수는 0픽셀이다', () => {
    expect(envSplitCountNotes({ splitBuyCount: '1', splitSellCount: '1' })).toEqual([])
    for (let n = 1; n <= 20; n++) {
      expect(envSplitCountNotes({ splitBuyCount: String(n), splitSellCount: String(n) })).toEqual([])
    }
  })

  it('칸을 안 넘기면 아무 말도 안 한다 — 모르면 침묵한다', () => {
    expect(envSplitCountNotes({})).toEqual([])
    expect(envSplitCountNotes({ splitBuyCount: undefined, splitSellCount: null })).toEqual([])
  })

  it('상한을 넘긴 값은 ⟪실리는 수⟫ 와 ⟪범위⟫ 를 함께 적는다', () => {
    const notes = envSplitCountNotes({ splitBuyCount: '50', splitSellCount: '1' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('분할매수 횟수')
    expect(notes[0]).toContain('50회')
    expect(notes[0]).toContain('20회')
    expect(notes[0]).toContain('1~20회')
  })

  it('값이 실리는 화면 셋을 이름으로 적는다 — 어디가 달라지는지 알아야 고친다', () => {
    for (const n of envSplitCountNotes({ splitBuyCount: '50', splitSellCount: '0' })) {
      expect(n).toContain('조건검색식 등록')
      expect(n).toContain('이미지 제안')
      expect(n).toContain('AI 추천')
    }
  })

  it('빈칸·0 은 ⟪기본값 1회가 실린다⟫ 로 말한다', () => {
    for (const v of ['', '   ', '0', '0.4', '-5']) {
      const notes = envSplitCountNotes({ splitBuyCount: v })
      expect(notes).toHaveLength(1)
      expect(notes[0]).toContain('1회')
    }
    expect(envSplitCountNotes({ splitBuyCount: '' })[0]).toContain('0(빈칸 포함)')
  })

  it('숫자로 읽히지 않는 값은 그 사실을 말한다', () => {
    const notes = envSplitCountNotes({ splitSellCount: 'abc' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('분할매도 횟수')
    expect(notes[0]).toContain('숫자로 읽히지 않습니다')
  })

  it('소수는 반올림만 일어난다는 것을 말한다', () => {
    const notes = envSplitCountNotes({ splitBuyCount: '2.5' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('2.5회')
    expect(notes[0]).toContain('3회')
    expect(notes[0]).toContain('한 번 단위로만')
  })

  it('두 칸이 같이 틀리면 두 줄이다', () => {
    expect(envSplitCountNotes({ splitBuyCount: '50', splitSellCount: '0' })).toHaveLength(2)
  })

  it('적은 문장은 ⟪실리는 수⟫ 를 거짓으로 말하지 않는다', () => {
    for (const v of ['50', '0', '2.5', 'abc', '-5', '21']) {
      const sent = envSentSplitCount(v)
      const notes = envSplitCountNotes({ splitBuyCount: v })
      expect(notes).toHaveLength(1)
      expect(notes[0]).toContain(`**${sent}회**`)
    }
  })
})

describe('환경설정 모달이 그 말을 ★막지 않고★ 띄운다', () => {
  const modal = readFileSync(resolve(__dirname, '../components/modals/EnvSettingsModal.tsx'), 'utf-8')

  it('두 칸에 min·max 가 섰다 — 종전엔 0건이었다', () => {
    const rows = modal.match(/draft\.split(Buy|Sell)Count/g) ?? []
    expect(rows).toHaveLength(2)
    for (const key of ['splitBuyCount', 'splitSellCount']) {
      const line = modal.split('\n').find((l) => l.includes(`draft.${key}`))
      expect(line).toBeTruthy()
      expect(line).toContain('min={FORM_SAVE_SPLIT_COUNT.min}')
      expect(line).toContain('max={FORM_SAVE_SPLIT_COUNT.max}')
    }
  })

  it('[적용]을 막는 것은 ⟪서버 거절⟫ 하나뿐이다 — 횟수 안내는 안 막는다', () => {
    expect(modal).toContain('const countNotes = envSplitCountNotes(draft)')
    /* 조각 `ᵈʳᵛ-ᵉⁿᵛᵉˣᵗᵖᶜᵗ`(2026-10-08) 부터 ⟪말만 하는⟫ 줄은 목표선·손절선 안내와 함께
       `silentNotes` 한 상자로 모였고, 조각 `ᵈʳᵛ-ᵉⁿᵛᵗᵒᵗᶜᵃᵖ`(같은 날) 이 「총 매수금액
       제한」 안내를 그 상자 맨 앞에 보탰다 — ★막지 않는다는 사실은 그대로다★.
       ⟪횟수 안내가 그 상자에 들어 있다⟫ 는 것만 못박는다(앞에 무엇이 더 붙는지는
       이 조각의 일이 아니다 — 매번 이 줄을 고치게 되면 걸개가 아니라 짐이다). */
    expect(modal).toMatch(/const silentNotes = \[[^\]]*\.\.\.countNotes[^\]]*\]/)
    expect(modal).toContain('{silentNotes.length > 0 && (')
    // 막는 판정·disabled 는 간격(서버 422) 상자만 본다.
    expect(modal).toMatch(/disabled=\{rejectNotes\.length > 0\}/)
    expect(modal).not.toContain('countNotes.length > 0 ? ')
    expect(modal).not.toMatch(/if \(countNotes\.length > 0\)/)
  })

  it('세 경로의 전송식은 한 글자도 안 바꿨다(§178 — 어제와 같은 값이 실린다)', () => {
    for (const rel of [
      '../components/condition/RegisterConfirmModal.tsx',
      '../components/modals/ImageProposeModal.tsx',
      '../components/trading/AIRecommendations.tsx',
    ]) {
      const src = readFileSync(resolve(__dirname, rel), 'utf-8')
      expect(src).toContain('split_buy_count: clamp(Math.round(Number(env.splitBuyCount) || 1), 1, 20)')
      expect(src).toContain('split_sell_count: clamp(Math.round(Number(env.splitSellCount) || 1), 1, 20)')
    }
  })
})
