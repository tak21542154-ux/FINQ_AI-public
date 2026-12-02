import { describe, it, expect } from 'vitest'
import {
  finqConditionSavedApplies,
  finqConditionSavedLabel,
  finqConditionSavedNote,
  finqConditionSavedVerdict,
  finqConditionRetargetApplies,
} from './finqConditionSaved'

// 서버가 내려보내는 고지문 그대로 — 원본은
// `alpha-backend/app/api/routes/scheduled_strategy.py` 의 `FINQ_CONDITION_GONE_NOTICE`.
// 고칠 곳을 가리키는 말(「조건검색」)은 두 기기를 다 밝혀 적는다(`CONDITION_SEARCH_PLACE`).
const NOTICE =
  '진입 조건으로 지정한 조건검색식이 지금 없습니다 (삭제되었거나 규칙이 비어 있습니다). ' +
  '판정할 조건이 없어 이 전략은 매수하지 않습니다 — 「조건검색」(PC 프로그램은 탭 · 폰 앱은 「정보」 탭 안)에서 조건식을 다시 만든 뒤 전략을 새로 등록하세요.'

describe('finqConditionSavedVerdict — 서버가 말한 것만 말한다', () => {
  it('조건검색식 진입이 아니면 침묵한다', () => {
    expect(
      finqConditionSavedVerdict({ entryConditionType: 'rsi_below', entryConditionMissing: true }),
    ).toBe('silent')
    expect(finqConditionSavedVerdict({ entryConditionType: 'market' })).toBe('silent')
  })

  it('구버전 서버(필드 없음)에는 침묵한다', () => {
    expect(finqConditionSavedVerdict({ entryConditionType: 'finq_condition' })).toBe('silent')
  })

  it('이름을 안 주면(살아 있어도) 라벨을 건드리지 않는다', () => {
    expect(
      finqConditionSavedVerdict({
        entryConditionType: 'finq_condition',
        entryConditionMissing: false,
        entryConditionName: '   ',
      }),
    ).toBe('silent')
  })

  it('살아 있고 이름을 알면 named', () => {
    expect(
      finqConditionSavedVerdict({
        entryConditionType: 'finq_condition',
        entryConditionMissing: false,
        entryConditionName: '급등주 포착',
      }),
    ).toBe('named')
  })

  it('서버가 사라졌다고 하면 gone — 이름이 비어도 그렇다', () => {
    expect(
      finqConditionSavedVerdict({
        entryConditionType: 'finq_condition',
        entryConditionMissing: true,
        entryConditionName: '',
      }),
    ).toBe('gone')
  })
})

describe('finqConditionSavedLabel — 이름을 아는 경우에만 끼운다', () => {
  it('조건식 이름을 라벨 가운데 넣는다', () => {
    expect(
      finqConditionSavedLabel('조건검색식 충족', {
        entryConditionType: 'finq_condition',
        entryConditionMissing: false,
        entryConditionName: '급등주 포착',
      }),
    ).toBe("조건검색식 '급등주 포착' 충족")
  })

  it('긴 이름은 잘라서 한 줄을 지킨다', () => {
    const long = '가'.repeat(60)
    const out = finqConditionSavedLabel('조건검색식 충족', {
      entryConditionType: 'finq_condition',
      entryConditionMissing: false,
      entryConditionName: long,
    })
    expect(out).toBe(`조건검색식 '${'가'.repeat(24)}…' 충족`)
    expect(out.length).toBeLessThan(long.length)
  })

  it('사라진 조건식의 라벨은 그대로 둔다 — 고지문이 따로 뜬다', () => {
    expect(
      finqConditionSavedLabel('조건검색식 충족', {
        entryConditionType: 'finq_condition',
        entryConditionMissing: true,
        entryConditionNotice: NOTICE,
      }),
    ).toBe('조건검색식 충족')
  })

  it('조건검색식이 아닌 전략의 라벨은 한 글자도 안 바뀐다', () => {
    expect(
      finqConditionSavedLabel('진입 ≤ 70,000', {
        entryConditionType: 'price_below',
        entryConditionMissing: false,
        entryConditionName: '급등주 포착',
      }),
    ).toBe('진입 ≤ 70,000')
  })

  it('라벨 표가 바뀌어도 단정하지 않고 뒤에 붙인다', () => {
    expect(
      finqConditionSavedLabel('조건검색 진입', {
        entryConditionType: 'finq_condition',
        entryConditionMissing: false,
        entryConditionName: '눌림목',
      }),
    ).toBe("조건검색 진입 — '눌림목'")
  })
})

describe('finqConditionSavedNote — 서버 문장 그대로', () => {
  it('사라졌고 서버 문구가 오면 그대로 띄운다', () => {
    const i = {
      entryConditionType: 'finq_condition',
      entryConditionMissing: true,
      entryConditionNotice: NOTICE,
    }
    expect(finqConditionSavedApplies(i)).toBe(true)
    expect(finqConditionSavedNote(i)).toBe(NOTICE)
  })

  it('서버 문구가 없으면 폰이 지어내지 않는다', () => {
    const i = { entryConditionType: 'finq_condition', entryConditionMissing: true }
    expect(finqConditionSavedApplies(i)).toBe(false)
    expect(finqConditionSavedNote(i)).toBe('')
  })

  it('살아 있는 조건식에는 고지하지 않는다', () => {
    const i = {
      entryConditionType: 'finq_condition',
      entryConditionMissing: false,
      entryConditionName: '급등주 포착',
      entryConditionNotice: NOTICE,
    }
    expect(finqConditionSavedApplies(i)).toBe(false)
    expect(finqConditionSavedNote(i)).toBe('')
  })
})

describe('finqConditionRetargetApplies — 서버 가드와 같은 잣대', () => {
  const GONE = { entryConditionType: 'finq_condition', entryConditionMissing: true }

  it('조건식이 사라진 진입 전 전략만 되살릴 수 있다', () => {
    expect(finqConditionRetargetApplies({ ...GONE, status: 'pending_entry' })).toBe(true)
  })

  it('이미 산 전략의 진입 조건은 바꾸지 않는다 — 서버가 400 이다', () => {
    for (const status of ['entered', 'paused', 'exited', 'expired', 'cancelled']) {
      expect(finqConditionRetargetApplies({ ...GONE, status })).toBe(false)
    }
  })

  it('조건검색식 진입이 아니면 되살릴 것이 없다', () => {
    expect(
      finqConditionRetargetApplies({
        entryConditionType: 'rsi_below',
        entryConditionMissing: true,
        status: 'pending_entry',
      }),
    ).toBe(false)
  })

  it('살아 있는 조건식에는 재지정을 권하지 않는다', () => {
    expect(
      finqConditionRetargetApplies({
        entryConditionType: 'finq_condition',
        entryConditionMissing: false,
        entryConditionName: '급등주 포착',
        status: 'pending_entry',
      }),
    ).toBe(false)
  })

  it('구버전 서버(모름)에는 침묵한다', () => {
    expect(
      finqConditionRetargetApplies({ entryConditionType: 'finq_condition', status: 'pending_entry' }),
    ).toBe(false)
  })

  it('서버 고지문이 없어도 되살릴 길은 준다 — 고지와 별개 판정이다', () => {
    // 고지(`finqConditionSavedApplies`)는 서버 문구가 있어야 뜨지만, 재지정 가능 여부는
    // 상태와 필드로만 정한다. PC 도 같다.
    expect(finqConditionSavedApplies({ ...GONE })).toBe(false)
    expect(finqConditionRetargetApplies({ ...GONE, status: 'pending_entry' })).toBe(true)
  })
})
