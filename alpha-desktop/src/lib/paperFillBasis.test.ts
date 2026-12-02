import { describe, it, expect } from 'vitest'
import {
  fillBasisMarks,
  fillBasisTitle,
  fillBasisFootnotes,
  FILL_BASIS_NOTES,
} from './paperFillBasis'

describe('fillBasisMarks — 서버가 말한 것만 표시한다', () => {
  it('실호가로 체결된 실시간 건은 아무 표시도 안 붙는다', () => {
    expect(fillBasisMarks({ fill_model: 'order_book', delayed: false })).toBe('')
  })

  it('호가 미연동 체결은 종전대로 * 하나다', () => {
    expect(fillBasisMarks({ fill_model: 'last_price', delayed: false })).toBe('*')
  })

  it('★지연 시세로 체결된 건은 † 를 붙인다★ — 종전에는 아무 말도 없었다', () => {
    expect(fillBasisMarks({ fill_model: 'order_book', delayed: true })).toBe('†')
  })

  it('둘 다면 둘 다 붙는다', () => {
    expect(fillBasisMarks({ fill_model: 'last_price', delayed: true })).toBe('*†')
  })

  it('delayed 를 서버가 안 준 옛 기록은 모르는 것이므로 침묵한다(§178)', () => {
    expect(fillBasisMarks({ fill_model: 'order_book' })).toBe('')
    expect(fillBasisMarks({ fill_model: 'order_book', delayed: null })).toBe('')
  })

  it('fill_model 이 없어도 지연은 말한다 — 두 사실은 서로 다른 칸이다', () => {
    expect(fillBasisMarks({ delayed: true })).toBe('†')
  })
})

describe('fillBasisTitle', () => {
  it('지연 건의 설명은 실시간이 아님을 밝힌다', () => {
    expect(fillBasisTitle({ delayed: true })).toBe('지연된 시세로 체결 — 실시간 값이 아닙니다')
  })

  it('둘이면 · 로 잇는다', () => {
    expect(fillBasisTitle({ fill_model: 'last_price', delayed: true }))
      .toBe('실시간 호가가 연동되지 않아 현재가로 체결 · 지연된 시세로 체결 — 실시간 값이 아닙니다')
  })

  it('해당 없으면 빈 문자열이다', () => {
    expect(fillBasisTitle({ fill_model: 'order_book', delayed: false })).toBe('')
  })
})

describe('fillBasisFootnotes — 실제로 쓰인 표시만 설명한다', () => {
  it('전부 실시간·실호가면 각주가 없다', () => {
    expect(fillBasisFootnotes([{ fill_model: 'order_book', delayed: false }])).toEqual([])
  })

  it('호가 미연동 각주 문구는 종전과 한 글자도 다르지 않다', () => {
    expect(fillBasisFootnotes([{ fill_model: 'last_price', delayed: false }]))
      .toEqual(['* 호가 미연동 — 현재가 기준 체결'])
  })

  it('지연 건이 하나라도 있으면 † 각주가 붙는다', () => {
    expect(fillBasisFootnotes([
      { fill_model: 'order_book', delayed: false },
      { fill_model: 'order_book', delayed: true },
    ])).toEqual(['† 지연 시세 기준 체결 — 실시간 값이 아닙니다'])
  })

  it('둘 다 있으면 표시 순서대로 두 줄이다', () => {
    expect(fillBasisFootnotes([
      { fill_model: 'last_price', delayed: false },
      { fill_model: 'order_book', delayed: true },
    ])).toEqual([
      '* 호가 미연동 — 현재가 기준 체결',
      '† 지연 시세 기준 체결 — 실시간 값이 아닙니다',
    ])
  })

  it('빈 목록에는 아무 각주도 없다', () => {
    expect(fillBasisFootnotes([])).toEqual([])
  })
})

describe('표시 자체', () => {
  it('표시가 서로 겹치지 않는다 — 겹치면 각주가 어느 줄 것인지 알 수 없다', () => {
    const marks = FILL_BASIS_NOTES.map((n) => n.mark)
    expect(new Set(marks).size).toBe(marks.length)
  })

  it('각주는 자기 표시로 시작한다', () => {
    for (const n of FILL_BASIS_NOTES) expect(n.footnote.startsWith(n.mark)).toBe(true)
  })
})
