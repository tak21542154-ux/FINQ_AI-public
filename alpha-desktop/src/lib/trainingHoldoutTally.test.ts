// @vitest-environment node
// ↑ 이 시험의 전이 폐포에 DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { holdoutOverPeriod, HOLDOUT_GAP_PP, type HoldoutState } from './backtestHoldout'
import {
  trainingHoldoutTally,
  trainingHoldoutVerdict,
  TRAINING_HOLDOUT_TALLY_SCOPE,
} from './trainingHoldoutTally'

/** 앞 구간 n건(전부 이김/짐) · 뒤 구간 m건을 만든 실제 판정. */
function state(frontWins: number, frontLoss: number, backWins: number, backLoss: number): HoldoutState {
  const start = '2026-01-01'
  const end = '2026-01-11' // 앞 70% = 1/1 ~ 1/8 직전
  const trades: { entry_date: string; pnl_pct: number }[] = []
  for (let i = 0; i < frontWins; i++) trades.push({ entry_date: '2026-01-02', pnl_pct: 1 })
  for (let i = 0; i < frontLoss; i++) trades.push({ entry_date: '2026-01-02', pnl_pct: -1 })
  for (let i = 0; i < backWins; i++) trades.push({ entry_date: '2026-01-10', pnl_pct: 1 })
  for (let i = 0; i < backLoss; i++) trades.push({ entry_date: '2026-01-10', pnl_pct: -1 })
  return holdoutOverPeriod(start, end, trades)
}

describe('trainingHoldoutVerdict — 잣대가 compareNote 와 같은 갈래를 탄다', () => {
  it('뒤 구간 승률이 문턱 넘게 떨어지면 worse', () => {
    // 앞 10건 전승(100%) · 뒤 10건 전패(0%)
    expect(trainingHoldoutVerdict(state(10, 0, 0, 10))).toBe('worse')
  })

  it('뒤 구간 승률이 문턱 넘게 오르면 better — 좋아진 쪽도 같은 잣대로 센다', () => {
    expect(trainingHoldoutVerdict(state(0, 10, 10, 0))).toBe('better')
  })

  it('차이가 문턱 미만이면 flat', () => {
    // 앞 10건 중 5승(50%) · 뒤 10건 중 5승(50%) → 0%p
    const v = trainingHoldoutVerdict(state(5, 5, 5, 5))
    expect(v).toBe('flat')
    expect(HOLDOUT_GAP_PP).toBe(10)
  })

  it('한쪽 표본이 하한 미만이면 thin — 단정하지 않는다', () => {
    // 뒤 구간 3건(5건 미만)
    expect(trainingHoldoutVerdict(state(10, 0, 0, 3))).toBe('thin')
  })

  it('한쪽 구간에 거래가 0건이면 unmeasured — 0% 로 읽어 떨어졌다고 세지 않는다', () => {
    expect(trainingHoldoutVerdict(state(10, 0, 0, 0))).toBe('unmeasured')
  })

  it('못 갈랐으면 unmeasured', () => {
    expect(trainingHoldoutVerdict(holdoutOverPeriod(null, null, []))).toBe('unmeasured')
    expect(trainingHoldoutVerdict(null)).toBe('unmeasured')
    expect(trainingHoldoutVerdict(undefined)).toBe('unmeasured')
  })
})

describe('trainingHoldoutTally', () => {
  it('종목이 0개면 null — 그 화면은 이미 결과 없음을 말한다', () => {
    expect(trainingHoldoutTally([])).toBeNull()
    expect(trainingHoldoutTally(null)).toBeNull()
  })

  it('떨어진 종목과 올라간 종목을 함께 센다', () => {
    const t = trainingHoldoutTally([
      state(10, 0, 0, 10), // worse
      state(10, 0, 0, 10), // worse
      state(0, 10, 10, 0), // better
      state(5, 5, 5, 5), // flat
    ])
    expect(t).not.toBeNull()
    expect(t!.total).toBe(4)
    expect(t!.worse).toBe(2)
    expect(t!.better).toBe(1)
    expect(t!.flat).toBe(1)
    expect(t!.compared).toBe(4)
    expect(t!.note).toBe(
      '종목 4개 중 뒤 구간에서 승률이 떨어진 종목 2개 · 올라간 종목 1개 · 차이가 10%p 미만인 종목 1개입니다.',
    )
  })

  it('못 견준 종목이 있으면 그 수와 사유를 함께 적는다 — 나머지가 괜찮다고 읽히지 않게', () => {
    const t = trainingHoldoutTally([
      state(10, 0, 0, 10), // worse
      state(10, 0, 0, 3), // thin
      state(10, 0, 0, 0), // unmeasured
    ])!
    expect(t.thin).toBe(1)
    expect(t.unmeasured).toBe(1)
    expect(t.note).toContain('나머지 2개는 견주지 않았습니다(표본이 작음 1개 · 구간을 가르지 못함 1개).')
  })

  it('0인 칸은 사유에 아예 안 적는다', () => {
    const t = trainingHoldoutTally([state(10, 0, 0, 10), state(10, 0, 0, 3)])!
    expect(t.note).toContain('나머지 1개는 견주지 않았습니다(표본이 작음 1개).')
    expect(t.note).not.toContain('구간을 가르지 못함')
  })

  it('견줄 수 있는 종목이 하나도 없으면 숫자를 내지 않는다 — 「떨어진 종목 0개」는 전부 괜찮다로 읽힌다', () => {
    const t = trainingHoldoutTally([state(10, 0, 0, 0), state(2, 0, 2, 0)])!
    expect(t.compared).toBe(0)
    expect(t.note).toBe('종목 2개 모두 앞·뒤 구간 승률을 견주지 못했습니다(표본이 작음 1개 · 구간을 가르지 못함 1개).')
    expect(t.note).not.toContain('떨어진 종목')
  })

  it('무엇을 센 값인지 늘 밝히고, 위 4칸과 다른 셈이라는 것도 적는다', () => {
    expect(TRAINING_HOLDOUT_TALLY_SCOPE).toContain('종목마다 따로')
    expect(TRAINING_HOLDOUT_TALLY_SCOPE).toContain('위 4칸은 전 구간을 뭉친 값')
  })

  it('비중·매매를 권하지 않는다(컴플라이언스)', () => {
    const t = trainingHoldoutTally([state(10, 0, 0, 10)])!
    for (const banned of ['추천', '권장', '매수하', '매도하', '자동매매', '수익보장']) {
      expect(t.note).not.toContain(banned)
      expect(TRAINING_HOLDOUT_TALLY_SCOPE).not.toContain(banned)
    }
  })
})

// ★배선 세 줄은 vitest 가 렌더로 못 본다 — 소스로 못박는다★ 가운데 한 곳만 끊겨도
// 화면은 **아무 소리 없이** 종전(요약 4칸만)으로 돌아가고 `tsc` 도 통과한다.
describe('TrainingSystem 배선', () => {
  const src = readFileSync(resolve(__dirname, '../screens/TrainingSystem.tsx'), 'utf-8')

  it('종목마다 갈라 둔 판정을 그대로 세어 넘긴다(표 전체를 한 날짜로 가르지 않는다)', () => {
    expect(src).toContain("trainingHoldoutTally(results.map((r) => r.holdout))")
  })

  it('센 문장과 무엇을 센 값인지를 둘 다 그린다', () => {
    expect(src).toContain('{holdoutTally.note}')
    expect(src).toContain('{TRAINING_HOLDOUT_TALLY_SCOPE}')
  })
})
