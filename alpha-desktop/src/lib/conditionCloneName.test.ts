import { describe, it, expect } from 'vitest'
import { cloneConditionName, CONDITION_NAME_MAX } from './conditionCloneName'

describe('cloneConditionName', () => {
  it('처음 복제하면 (복제) 를 붙인다', () => {
    expect(cloneConditionName('골든크로스+거래량', [])).toBe('골든크로스+거래량 (복제)')
  })

  it('같은 프리셋을 두 번 복제하면 이름이 갈린다 — 목록에서 구분된다', () => {
    const first = cloneConditionName('거래량 급증 모멘텀', [])
    const second = cloneConditionName('거래량 급증 모멘텀', [first])
    expect(second).toBe('거래량 급증 모멘텀 (복제 2)')
    expect(second).not.toBe(first)
  })

  it('세 번째·네 번째도 계속 올라간다', () => {
    const used = ['RSI 과매도 반등 (복제)', 'RSI 과매도 반등 (복제 2)']
    expect(cloneConditionName('RSI 과매도 반등', used)).toBe('RSI 과매도 반등 (복제 3)')
    expect(cloneConditionName('RSI 과매도 반등', [...used, 'RSI 과매도 반등 (복제 3)']))
      .toBe('RSI 과매도 반등 (복제 4)')
  })

  it('중간이 비면 그 자리를 다시 쓴다 — 번호를 무한히 올리지 않는다', () => {
    const used = ['MACD 상향돌파 (복제)', 'MACD 상향돌파 (복제 3)']
    expect(cloneConditionName('MACD 상향돌파', used)).toBe('MACD 상향돌파 (복제 2)')
  })

  it('다른 조건식 이름은 상관없다', () => {
    expect(cloneConditionName('볼린저 하단 터치', ['내 조건식', 'RSI 과매도 반등 (복제)']))
      .toBe('볼린저 하단 터치 (복제)')
  })

  it('앞뒤 공백은 비교에서 무시한다 — 눈에 같아 보이는 이름은 같은 것으로 본다', () => {
    expect(cloneConditionName(' 볼린저 하단 터치 ', ['볼린저 하단 터치 (복제)  ']))
      .toBe('볼린저 하단 터치 (복제 2)')
  })

  it('서버 상한 100자를 넘기지 않는다 — 넘기면 422 라 고객에게 복제 실패만 보인다', () => {
    const long = '가'.repeat(100)
    const out = cloneConditionName(long, [])
    expect(out.length).toBeLessThanOrEqual(CONDITION_NAME_MAX)
    expect(out.endsWith(' (복제)')).toBe(true)
  })

  it('상한에 걸려 줄여도 번호 꼬리표는 온전히 남는다', () => {
    const long = '가'.repeat(100)
    const first = cloneConditionName(long, [])
    const second = cloneConditionName(long, [first])
    expect(second.length).toBeLessThanOrEqual(CONDITION_NAME_MAX)
    expect(second.endsWith(' (복제 2)')).toBe(true)
    expect(second).not.toBe(first)
  })
})
