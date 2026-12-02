import { describe, it, expect } from 'vitest'
import {
  CLOSE_TIME_PATTERN,
  CLOSE_TIME_REGISTERED_DEFAULT,
  closeTimeCloneOutcome,
  closeTimeTemplateCloneShort,
  closeTimeTemplateCloneNote,
} from './closeTimeClone'

describe('closeTimeClone — 복제가 마감 시각을 못 옮긴다는 사실', () => {
  it('종가매수·종가매도가 둘 다 꺼져 있으면 시각이 달라도 말하지 않는다', () => {
    // 엔진은 두 갈래 안에서만 `close_time_kst` 를 읽는다 — 꺼진 전략의 시각은
    // 아무 일도 안 한다. 없는 손실을 말하지 않는다.
    expect(closeTimeCloneOutcome({ closeTimeKst: '20:00' })).toBe('off')
    expect(closeTimeTemplateCloneShort({ closeTimeKst: '20:00' })).toBeNull()
    expect(closeTimeTemplateCloneShort({ sellAtClose: false, buyAtClose: false, closeTimeKst: '20:00' })).toBeNull()
  })

  it('★NXT(20:00) 종가매도를 복제하면 그 값이 빠진다는 것을 말한다★', () => {
    const s = closeTimeTemplateCloneShort({ sellAtClose: true, closeTimeKst: '20:00' })
    expect(s).not.toBeNull()
    // 원본 값과 등록될 값을 **둘 다** 적는다 — 하나만 적으면 고객이 무엇이 달라지는지 모른다.
    expect(s).toContain('20:00')
    expect(s).toContain(CLOSE_TIME_REGISTERED_DEFAULT)
  })

  it('종가매수(buy_at_close)만 켜진 전략도 같은 손실이다', () => {
    expect(closeTimeCloneOutcome({ buyAtClose: true, closeTimeKst: '20:00' })).toBe('differs')
    expect(closeTimeTemplateCloneShort({ buyAtClose: true, closeTimeKst: '20:00' })).toContain('20:00')
  })

  it('공유본의 시각이 등록될 기본값과 같으면 잃은 것이 없다 — 침묵한다', () => {
    expect(closeTimeCloneOutcome({ sellAtClose: true, closeTimeKst: CLOSE_TIME_REGISTERED_DEFAULT })).toBe('same')
    expect(closeTimeTemplateCloneShort({ sellAtClose: true, closeTimeKst: ' 15:20 ' })).toBeNull()
  })

  it('시각을 모르면 「같다」로 바꾸지 않는다 — 모른다고 말한다(§178)', () => {
    for (const raw of [undefined, null, '', '   ']) {
      expect(closeTimeCloneOutcome({ sellAtClose: true, closeTimeKst: raw })).toBe('unknown')
      const s = closeTimeTemplateCloneShort({ sellAtClose: true, closeTimeKst: raw })
      expect(s).not.toBeNull()
      // 없는 시각을 지어내 적지 않는다 — 기본값 하나만 적는다.
      expect(s).toContain(CLOSE_TIME_REGISTERED_DEFAULT)
      expect(s).toContain('확인하세요')
    }
  })

  it('서버가 못 받는 모양은 「빠졌다」가 아니라 「모른다」다 — 그 값을 적으면 거짓이 된다', () => {
    // 폼은 이 값을 애초에 안 보내므로 등록은 되지만, 그 문자열이 원본의 시각이라고
    // 말할 근거가 없다.
    for (const bad of ['25:00', '7:5', '1520', '20:60', '오후 8시']) {
      expect(closeTimeCloneOutcome({ sellAtClose: true, closeTimeKst: bad })).toBe('unknown')
      expect(closeTimeTemplateCloneShort({ sellAtClose: true, closeTimeKst: bad })).not.toContain(bad)
    }
  })

  it('한 자리 시각(9:05)은 서버가 받는 모양이다 — 「모른다」로 버리지 않는다', () => {
    expect(CLOSE_TIME_PATTERN.test('9:05')).toBe(true)
    expect(closeTimeCloneOutcome({ sellAtClose: true, closeTimeKst: '9:05' })).toBe('differs')
  })

  it('전문은 한 줄 요약을 품고, 없는 자리로 보내지 않는다', () => {
    const input = { sellAtClose: true, closeTimeKst: '20:00' }
    const note = closeTimeTemplateCloneNote(input)!
    expect(note).toContain(closeTimeTemplateCloneShort(input)!)
    // PC 에는 마감 시각 입력칸이 없다 — 「예약 매매 탭」으로 보내면 고객이 찾다 만다.
    expect(note).toContain('모바일')
    expect(closeTimeTemplateCloneNote({ sellAtClose: true, closeTimeKst: '15:20' })).toBeNull()
  })

  it('금액·손익을 한 글자도 말하지 않는다(§178)', () => {
    for (const raw of ['20:00', undefined]) {
      const s = closeTimeTemplateCloneShort({ sellAtClose: true, closeTimeKst: raw })!
      // 「원본」의 '원' 과 가르기 위해 **금액 꼴**로 본다.
      expect(s).not.toMatch(/[0-9][0-9,.]*\s*원/)
      for (const w of ['수익', '손실', '%', '달러']) expect(s).not.toContain(w)
    }
  })
})
