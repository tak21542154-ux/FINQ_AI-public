import { describe, it, expect } from 'vitest'
import {
  trailingGateNote, trailingGateReason, trailingRunsAsEntered,
  trailingSavedGateApplies, trailingSavedGateNote, trailingSavedGateReason, trailingSavedGateShort,
  trailingTemplateSpecValue,
  trailingTemplateCloneNote,
  trailingTemplateCloneShort,
} from './trailingGate'

const on = (armPct: unknown, distancePct: unknown) =>
  ({ enabled: true, armPct, distancePct } as Parameters<typeof trailingGateReason>[0])

describe('trailingGateReason', () => {
  it('두 값이 모두 0보다 크면 아무 말도 하지 않는다 — 제대로 넣은 고객의 화면은 안 바뀐다', () => {
    expect(trailingGateReason(on('0.5', '0.3'))).toBeNull()
    expect(trailingGateNote(on('0.5', '0.3'))).toBeNull()
    expect(trailingRunsAsEntered(on('0.5', '0.3'))).toBe(true)
  })

  it('체크가 꺼져 있으면 판정하지 않는다 — 폼이 두 값을 null 로 보내므로 결함이 아니다', () => {
    expect(trailingGateReason({ enabled: false, armPct: '', distancePct: '' })).toBeNull()
    expect(trailingGateNote({ enabled: false, armPct: '0', distancePct: '-1' })).toBeNull()
  })

  it('빈칸은 Number("")===0 이라 엔진에서 통째로 꺼진다', () => {
    expect(trailingGateReason(on('', '0.3'))).toBe('off')
    expect(trailingGateReason(on('0.5', ''))).toBe('off')
    expect(trailingGateReason(on('   ', '0.3'))).toBe('off')
  })

  it('0 은 파이썬에서 거짓이라 엔진 게이트를 통과하지 못한다', () => {
    expect(trailingGateReason(on('0', '0.3'))).toBe('off')
    expect(trailingGateReason(on('0.5', '0'))).toBe('off')
    expect(trailingGateReason(on(0, 0))).toBe('off')
    expect(trailingRunsAsEntered(on('0', '0.3'))).toBe(false)
  })

  it('숫자가 아닌 입력도 실행되지 않는 것으로 본다', () => {
    expect(trailingGateReason(on('abc', '0.3'))).toBe('off')
    expect(trailingGateReason(on(null, undefined))).toBe('off')
  })

  it('거리가 음수면 꺼지는 것이 아니라 거꾸로 돈다 — 발동 즉시 청산', () => {
    expect(trailingGateReason(on('0.5', '-0.3'))).toBe('inverted_distance')
    expect(trailingRunsAsEntered(on('0.5', '-0.3'))).toBe(false)
  })

  it('거리가 음수면 발동도 음수인지와 무관하게 거리부터 말한다 — 더 빨리 돈이 나간다', () => {
    expect(trailingGateReason(on('-0.5', '-0.3'))).toBe('inverted_distance')
  })

  it('발동만 음수면 진입 직후부터 발동한다', () => {
    expect(trailingGateReason(on('-0.5', '0.3'))).toBe('negative_arm')
  })
})

describe('trailingGateNote', () => {
  it('꺼진 경우는 등록해도 익절·손절만 남는다는 사실을 적는다', () => {
    const note = trailingGateNote(on('0', '0.3'))!
    expect(note).toContain('실행되지 않습니다')
    expect(note).toContain('익절·손절')
  })

  it('등록 폼이므로 취소·재등록이 아니라 그 자리를 고치라고 말한다', () => {
    expect(trailingGateNote(on('0', '0.3'))!).toContain('입력하세요')
    expect(trailingGateNote(on('0.5', '-0.3'))!).toContain('입력하세요')
    expect(trailingGateNote(on('0', '0.3'))!).not.toContain('취소')
  })

  it('★금액·손익을 한 글자도 말하지 않는다★ 1회 투입이 계약 수·잔고 비율일 수 있다(§178)', () => {
    for (const i of [on('0', '0.3'), on('0.5', '-0.3'), on('-0.5', '0.3')]) {
      expect(trailingGateNote(i)!).not.toMatch(/원|\$|손실|수익금/)
    }
  })

  it('음수 안내는 값을 몰래 바꾸지 않고 부호를 빼라고만 한다', () => {
    expect(trailingGateNote(on('0.5', '-0.3'))!).toContain('부호 없이')
    expect(trailingGateNote(on('-0.5', '0.3'))!).toContain('부호 없이')
  })
})

// ── 이미 저장된 전략 (목록·상세) ─────────────────────────────────────────────

describe('trailingSavedGateReason', () => {
  it('둘 다 null 이면 고객이 트레일링을 안 쓰기로 한 것이다 — 결함이 아니다', () => {
    expect(trailingSavedGateReason({ armPct: null, distancePct: null })).toBeNull()
    expect(trailingSavedGateApplies({ armPct: null, distancePct: null })).toBe(false)
    expect(trailingSavedGateShort({ armPct: null, distancePct: null })).toBeNull()
    expect(trailingSavedGateNote({})).toBeNull()
  })

  it('제대로 저장된 전략의 화면은 한 글자도 안 바뀐다', () => {
    expect(trailingSavedGateReason({ armPct: 0.5, distancePct: 0.3 })).toBeNull()
    expect(trailingSavedGateShort({ armPct: 0.5, distancePct: 0.3 })).toBeNull()
    expect(trailingSavedGateNote({ armPct: 0.5, distancePct: 0.3 })).toBeNull()
  })

  it('한쪽이 0 이면 엔진의 and 게이트에서 통째로 꺼진다', () => {
    expect(trailingSavedGateReason({ armPct: 0, distancePct: 0.3 })).toBe('off')
    expect(trailingSavedGateReason({ armPct: 0.5, distancePct: 0 })).toBe('off')
    expect(trailingSavedGateReason({ armPct: 0, distancePct: 0 })).toBe('off')
  })

  it('한쪽만 저장돼 있어도 켜려던 것으로 보고 꺼졌다고 말한다', () => {
    expect(trailingSavedGateReason({ armPct: 0.5, distancePct: null })).toBe('off')
    expect(trailingSavedGateReason({ armPct: null, distancePct: 0.3 })).toBe('off')
  })

  it('음수는 꺼지는 것이 아니라 거꾸로 돈다 — 판정은 등록 폼과 같다', () => {
    expect(trailingSavedGateReason({ armPct: 0.5, distancePct: -0.3 })).toBe('inverted_distance')
    expect(trailingSavedGateReason({ armPct: -0.5, distancePct: 0.3 })).toBe('negative_arm')
    expect(trailingSavedGateApplies({ armPct: 0.5, distancePct: -0.3 })).toBe(true)
  })
})

describe('trailingSavedGateNote / trailingSavedGateShort', () => {
  const bad = [
    { armPct: 0, distancePct: 0.3 },
    { armPct: 0.5, distancePct: -0.3 },
    { armPct: -0.5, distancePct: 0.3 },
  ]

  it('입력칸이 없는 화면이므로 취소·재등록을 가리킨다', () => {
    for (const s of bad) {
      const note = trailingSavedGateNote(s)!
      expect(note).toContain('취소')
      expect(note).toContain('다시 등록')
      // 등록 폼 문구(`그 자리를 고쳐라`)가 여기 새어 나오면 안 된다 — 칸이 없다.
      expect(note).not.toContain('입력하세요')
    }
  })

  it('★금액·손익을 한 글자도 말하지 않는다★ 1회 투입이 계약 수·잔고 비율일 수 있다(§178)', () => {
    for (const s of bad) {
      expect(trailingSavedGateNote(s)!).not.toMatch(/원|\$|손실|수익금/)
      expect(trailingSavedGateShort(s)!).not.toMatch(/원|\$|손실|수익금/)
    }
  })

  it('한 줄 요약은 목록에 들어갈 만큼 짧고 세 경우가 서로 다르다', () => {
    const shorts = bad.map((s) => trailingSavedGateShort(s)!)
    for (const s of shorts) expect(s.length).toBeLessThanOrEqual(40)
    expect(new Set(shorts).size).toBe(3)
  })

  it('꺼진 경우는 익절·손절만 남는다는 사실을 적는다', () => {
    expect(trailingSavedGateNote({ armPct: 0, distancePct: 0.3 })!).toContain('익절·손절')
  })
})

describe('trailingTemplateSpecValue — 마켓 템플릿 상세가 없는 트레일링을 팔지 않는다', () => {
  it('제대로 된 템플릿은 예전 문구 그대로다 — 정상 템플릿 화면은 한 글자도 안 바뀐다', () => {
    expect(trailingTemplateSpecValue({ armPct: 3, distancePct: 1 })).toBe('+3% 도달 후 고점 대비 -1%')
  })

  it('트레일링을 안 쓰는 템플릿은 행 자체가 없다(null)', () => {
    expect(trailingTemplateSpecValue({ armPct: null, distancePct: null })).toBeNull()
    expect(trailingTemplateSpecValue({})).toBeNull()
  })

  it('발동 0 은 +0% 로 찍지 않고 안 돈다고 적는다 — 엔진 게이트가 꺼진다', () => {
    const v = trailingTemplateSpecValue({ armPct: 0, distancePct: 0.3 })!
    expect(v).not.toContain('+0%')
    expect(v).toContain('실행 안 됨')
    expect(v).toContain('익절·손절')
  })

  it('거리 0 도 같다', () => {
    expect(trailingTemplateSpecValue({ armPct: 3, distancePct: 0 })!).toContain('실행 안 됨')
  })

  it('한쪽만 저장된 템플릿도 침묵하지 않는다 — 그때도 엔진에서 안 돈다', () => {
    expect(trailingTemplateSpecValue({ armPct: 3, distancePct: null })!).toContain('실행 안 됨')
    expect(trailingTemplateSpecValue({ armPct: null, distancePct: 0.3 })!).toContain('실행 안 됨')
  })

  it('음수는 꺼지는 것이 아니라 거꾸로 돈다 — 그 사실을 적는다', () => {
    expect(trailingTemplateSpecValue({ armPct: 3, distancePct: -1 })!).toContain('곧바로 청산')
    expect(trailingTemplateSpecValue({ armPct: -3, distancePct: 1 })!).toContain('진입 직후')
  })

  it('판정은 저장된 전략과 갈라지지 않는다 — 같은 게이트를 쓴다', () => {
    for (const s of [
      { armPct: 3, distancePct: 1 }, { armPct: 0, distancePct: 1 },
      { armPct: 3, distancePct: -1 }, { armPct: -3, distancePct: 1 },
      { armPct: 3, distancePct: null }, { armPct: null, distancePct: null },
    ]) {
      const gated = trailingSavedGateReason(s) !== null
      const spec = trailingTemplateSpecValue(s)
      // 게이트가 걸린 템플릿은 절대 `+n% 도달 후` 형태로 찍히지 않는다.
      expect(spec != null && /^\+.*도달 후 고점 대비/.test(spec)).toBe(!gated && spec != null)
    }
  })

  it('★금액·손익을 한 글자도 말하지 않는다★(§178)', () => {
    for (const s of [{ armPct: 0, distancePct: 1 }, { armPct: 3, distancePct: -1 }, { armPct: -3, distancePct: 1 }]) {
      expect(trailingTemplateSpecValue(s)!).not.toMatch(/원|\$|손실|수익금/)
    }
  })
})

describe('trailingTemplateCloneNote — 복제가 트레일링을 옮기지 않는다는 사실을 말한다', () => {
  it('트레일링이 걸린 템플릿에는 문구가 붙는다', () => {
    const n = trailingTemplateCloneNote({ armPct: 3, distancePct: 1 })!
    expect(n).toContain('복제')
    expect(n).toContain('예약 매매')
  })

  it('한쪽만 저장된 템플릿에도 붙는다 — 그때도 옮겨지지 않는 건 같다', () => {
    expect(trailingTemplateCloneNote({ armPct: 3, distancePct: null })).not.toBeNull()
    expect(trailingTemplateCloneNote({ armPct: null, distancePct: 0.3 })).not.toBeNull()
    expect(trailingTemplateCloneNote({ armPct: 0, distancePct: 0 })).not.toBeNull()
  })

  it('★트레일링을 안 쓰는 템플릿의 화면은 한 글자도 안 바뀐다★', () => {
    expect(trailingTemplateCloneNote({ armPct: null, distancePct: null })).toBeNull()
    expect(trailingTemplateCloneNote({})).toBeNull()
    expect(trailingTemplateCloneShort({})).toBeNull()
  })

  it('표시 조건이 트레일링 행과 정확히 같다 — 행이 있으면 문구도 있다', () => {
    const cases = [
      { armPct: 3, distancePct: 1 }, { armPct: 0, distancePct: 0.3 },
      { armPct: 3, distancePct: 0 }, { armPct: 3, distancePct: -1 },
      { armPct: -1, distancePct: 1 }, { armPct: 3, distancePct: null },
      { armPct: null, distancePct: null }, {},
    ]
    for (const c of cases) {
      expect(trailingTemplateCloneNote(c) !== null).toBe(trailingTemplateSpecValue(c) !== null)
      expect(trailingTemplateCloneShort(c) !== null).toBe(trailingTemplateSpecValue(c) !== null)
    }
  })

  it('★금액·손익을 한 글자도 말하지 않는다★(§178)', () => {
    for (const v of [trailingTemplateCloneNote({ armPct: 3, distancePct: 1 })!, trailingTemplateCloneShort({ armPct: 3, distancePct: 1 })!]) {
      expect(v).not.toMatch(/원|만원|수익금|손실금|USDT|₩|\$/)
    }
  })
})
