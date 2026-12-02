import { describe, it, expect } from 'vitest'
import { splitFactInterp, hasFactInterpLabel } from './factInterpBlocks'

describe('splitFactInterp', () => {
  it('백엔드 summary 실제 형태(사실 블록 \n 해석 블록)를 두 블록으로 가른다', () => {
    // ai_insights.py:410 — _fact(facts) + "\n" + _interp(judgment)
    const raw =
      '[사실] 현재 3개 투자처, 총 1,250만원 규모입니다.\n' +
      "[해석] 보유 구조상 위험 성격은 '공격형'(위험도 높음)으로 분류됩니다."
    expect(splitFactInterp(raw)).toEqual([
      { kind: 'fact', text: '현재 3개 투자처, 총 1,250만원 규모입니다.' },
      { kind: 'interp', text: "보유 구조상 위험 성격은 '공격형'(위험도 높음)으로 분류됩니다." },
    ])
  })

  it('한 줄 안에 두 라벨(_fact_then_interp)도 가른다', () => {
    const raw = '[사실] 가상자산 비중이 82.0%입니다. [해석] 한 자산군이 70% 이상이면 쏠린 구조로 봅니다.'
    expect(splitFactInterp(raw)).toEqual([
      { kind: 'fact', text: '가상자산 비중이 82.0%입니다.' },
      { kind: 'interp', text: '한 자산군이 70% 이상이면 쏠린 구조로 봅니다.' },
    ])
  })

  it('라벨이 없으면 원문 한 덩어리로 돌려준다 — 기존 화면과 같다(fallback)', () => {
    const raw = '분산 관점에서 비중 점검을 고려해볼 수 있습니다.'
    expect(splitFactInterp(raw)).toEqual([{ kind: 'plain', text: raw }])
  })

  it('라벨 앞에 붙은 글자도 버리지 않는다 — 파싱이 어긋나도 글자가 사라지지 않는다', () => {
    const raw = '요약: [해석] 판정선에 대어 분류한 것입니다.'
    expect(splitFactInterp(raw)).toEqual([
      { kind: 'plain', text: '요약:' },
      { kind: 'interp', text: '판정선에 대어 분류한 것입니다.' },
    ])
  })

  it('같은 라벨이 여러 번 나오면 각각 블록이 된다', () => {
    const raw = '[사실] 수익 2·손실 1. [사실] 평가손익 +12만원. [해석] 균형형으로 봅니다.'
    expect(splitFactInterp(raw).map((b) => b.kind)).toEqual(['fact', 'fact', 'interp'])
  })

  it('빈 값·공백은 블록을 만들지 않는다 — 없는 자리에 빈 줄을 그리지 않는다', () => {
    expect(splitFactInterp('')).toEqual([])
    expect(splitFactInterp('   \n  ')).toEqual([])
    expect(splitFactInterp(null)).toEqual([])
    expect(splitFactInterp(undefined)).toEqual([])
  })

  it('라벨만 있고 본문이 비면 빈 블록을 만들지 않는다', () => {
    expect(splitFactInterp('[사실]  ')).toEqual([{ kind: 'plain', text: '[사실]' }])
  })
})

describe('hasFactInterpLabel', () => {
  it('라벨 유무를 그대로 답한다', () => {
    expect(hasFactInterpLabel('[사실] a')).toBe(true)
    expect(hasFactInterpLabel('[해석] a')).toBe(true)
    expect(hasFactInterpLabel('그냥 문장')).toBe(false)
    expect(hasFactInterpLabel(null)).toBe(false)
  })
})
