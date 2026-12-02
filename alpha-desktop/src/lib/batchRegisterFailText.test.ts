import { describe, it, expect } from 'vitest'
import { batchRegisterFailText } from './batchRegisterFailText'

describe('batchRegisterFailText', () => {
  it('실패가 없으면 할 말이 없다', () => {
    expect(batchRegisterFailText([])).toBeNull()
  })

  it('같은 사유가 반복되면 한 번만 말한다', () => {
    expect(batchRegisterFailText(['인스턴스를 찾을 수 없습니다', '인스턴스를 찾을 수 없습니다']))
      .toBe('2개 등록 실패 — 인스턴스를 찾을 수 없습니다')
  })

  it('사유가 여러 가지면 첫 사유 + 외 N가지', () => {
    expect(batchRegisterFailText(['종목코드가 올바르지 않습니다', '일일 동의가 필요합니다', '종목코드가 올바르지 않습니다']))
      .toBe('3개 등록 실패 — 종목코드가 올바르지 않습니다 외 1가지')
  })

  it('사유가 하나도 없으면 개수만 말한다 — 지어내지 않는다', () => {
    expect(batchRegisterFailText(['', '  '])).toBe('2개 등록 실패')
  })

  it('개수는 사유 가짓수가 아니라 실패 건수다', () => {
    expect(batchRegisterFailText(['같은 사유', '같은 사유', '같은 사유']))
      .toBe('3개 등록 실패 — 같은 사유')
  })
})
