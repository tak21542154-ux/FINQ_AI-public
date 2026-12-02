import { describe, it, expect } from 'vitest'
import {
  adviceExampleReason,
  adviceExampleFootnote,
  adviceExampleBadgeTitle,
} from './adviceExample'

const base = { loading: false, hasAdvice: false, hasError: false, hasHoldings: false }

describe('adviceExampleReason', () => {
  it('보유가 없으면 종전대로 예시 — no-holdings', () => {
    expect(adviceExampleReason(base)).toBe('no-holdings')
  })

  it('★이 조각이 고치는 자리★ 보유는 읽혔는데 조언이 없으면 예시가 뜨고, 그 사실을 말한다', () => {
    // 코인 보유는 읽혔는데 자산군 평가금액이 0이라 조언을 아예 부르지 않은 구간.
    expect(adviceExampleReason({ ...base, hasHoldings: true })).toBe('no-asset-basis')
  })

  it('조언이 도착했으면 예시가 아니다', () => {
    expect(adviceExampleReason({ ...base, hasAdvice: true })).toBeNull()
    expect(adviceExampleReason({ ...base, hasAdvice: true, hasHoldings: true })).toBeNull()
  })

  it('로딩 중에는 예시가 아니다 — 본문이 「분석 중」을 띄운다', () => {
    expect(adviceExampleReason({ ...base, loading: true })).toBeNull()
    expect(adviceExampleReason({ ...base, loading: true, hasHoldings: true })).toBeNull()
  })

  it('에러는 **보유가 있을 때만** 본문이 에러를 띄운다 — 그 순서를 그대로 따른다', () => {
    expect(adviceExampleReason({ ...base, hasError: true, hasHoldings: true })).toBeNull()
    // 보유가 없으면 본문은 에러를 무시하고 예시로 간다(`adviceError && hasHoldings`).
    expect(adviceExampleReason({ ...base, hasError: true })).toBe('no-holdings')
  })

  it('로딩이 에러보다 앞선다 — 본문 분기 순서와 같다', () => {
    expect(adviceExampleReason({ loading: true, hasAdvice: false, hasError: true, hasHoldings: true })).toBeNull()
  })
})

describe('adviceExampleFootnote', () => {
  it('보유가 없으면 각주는 종전 문장 그대로', () => {
    expect(adviceExampleFootnote('no-holdings')).toBe(
      '※ 실제 분석이 아닙니다. 자산 연동 시 보유 데이터로 자동 대체됩니다.',
    )
  })

  it('★이미 연동한 고객에게 «자산 연동 시» 라고 말하지 않는다★', () => {
    const t = adviceExampleFootnote('no-asset-basis')
    expect(t).not.toContain('자산 연동 시')
    expect(t).toContain('평가금액')
    expect(t).toContain('실제 분석이 아닙니다')
  })
})

describe('adviceExampleBadgeTitle', () => {
  it('두 갈래 모두 «예시 미리보기» 임을 먼저 말한다', () => {
    expect(adviceExampleBadgeTitle('no-holdings')).toContain('예시 미리보기')
    expect(adviceExampleBadgeTitle('no-asset-basis')).toContain('예시 미리보기')
  })
})
