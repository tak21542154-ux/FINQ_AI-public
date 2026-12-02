import { describe, it, expect } from 'vitest'
import { filledQtyNoteText, type FilledQtyNote } from './filledQtyNote'

// 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′² — PC 주문 패널의 % 버튼 설명줄이 지금 수량의 설명인지.
// 폰 사본(`alpha-mobile/src/lib/filledQtyNote.test.ts`)과 같은 케이스를 못박는다.
describe('filledQtyNoteText (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²)', () => {
  const NOTE = '이 수량은 위 「증권사 잔고 (항목 미확인)」 값을 기준으로 계산했습니다.'
  const filled: FilledQtyNote = { qty: '9970', note: NOTE }

  it('버튼을 안 눌렀으면 아무 말도 안 한다', () => {
    expect(filledQtyNoteText(null, '3')).toBeNull()
  })

  it('채운 수가 화면의 수와 같으면 그때 한 말을 그대로 낸다', () => {
    expect(filledQtyNoteText(filled, '9970')).toBe(NOTE)
  })

  it('★고객이 수량을 고치면 그 설명은 사라진다★ — 3주에 대해 말하지 않는다', () => {
    expect(filledQtyNoteText(filled, '3')).toBeNull()
  })

  it('수량 칸을 비워도 사라진다', () => {
    expect(filledQtyNoteText(filled, '')).toBeNull()
  })

  it('같은 수를 다시 치면 문장도 돌아온다 — 참인 말을 숨기지 않는다', () => {
    expect(filledQtyNoteText(filled, '9970')).toBe(NOTE)
  })

  it('앞뒤 0 이 달라 다른 문자열이면 낸다고 하지 않는다(수량 칸 문자열 그대로 본다)', () => {
    expect(filledQtyNoteText(filled, '09970')).toBeNull()
  })

  it('채우지 못한 사유도 같은 방식으로 지금 수량에 매인다', () => {
    const notice: FilledQtyNote = { qty: '', note: '예수금 대비 현재가가 높아 1주도 매수할 수 없습니다.' }
    expect(filledQtyNoteText(notice, '')).toBe(notice!.note)
    expect(filledQtyNoteText(notice, '5')).toBeNull()
  })
})
