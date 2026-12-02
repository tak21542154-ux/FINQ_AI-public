/**
 * PC 모의투자 시세 줄이 **서버가 보낸 출처 문구를 버리지 않는지** 고정한다
 * (조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᵈ¹).
 *
 * 문구는 지어낸 것이 아니라 백엔드가 실제로 내는 그 글자다 —
 * `app/services/paper_market.describe_source` 넷과
 * `app/services/paper_orderbook_notice.OUT_OF_SESSION_LABEL` 하나.
 */
import { describe, expect, it } from 'vitest'
import { paperQuoteSourceIsDelayed, paperQuoteSourceNote } from './paperQuoteSourceNote'

/** 백엔드가 내는 그대로의 문구 다섯 */
const DEPTH = '실시간 호가 기준'
const DELAYED = '지연 시세(전일 종가 기준)'
const NO_DEPTH = '실시간 현재가 기준(호가 미연동)'
const OUT_OF_SESSION = '실시간 현재가 기준(정규장 밖)'

describe('서버가 보낸 출처 문구를 그대로 옮긴다', () => {
  it('지연 시세 — 「지연」 두 글자가 아니라 «전일 종가 기준» 까지 말한다', () => {
    // 수정 전: PC 는 이 칸을 읽지도 않아 가격 옆에 「지연」 두 글자만 섰다.
    const note = paperQuoteSourceNote({ available: true, source_label: DELAYED })
    expect(note).toBe(DELAYED)
    expect(note).toContain('전일 종가')
  })

  it('실호가로 체결하는 회 — 그 근거를 말한다', () => {
    expect(paperQuoteSourceNote({ available: true, source_label: DEPTH })).toBe(DEPTH)
  })

  it('호가 미연동·정규장 밖 — 서버가 가른 두 문구를 그대로 옮긴다', () => {
    expect(paperQuoteSourceNote({ available: true, source_label: NO_DEPTH })).toBe(NO_DEPTH)
    expect(paperQuoteSourceNote({ available: true, source_label: OUT_OF_SESSION })).toBe(OUT_OF_SESSION)
  })

  it('새 말을 한 글자도 안 짓는다 — 서버 문구 밖의 글자는 안 나온다', () => {
    for (const label of [DEPTH, DELAYED, NO_DEPTH, OUT_OF_SESSION]) {
      expect(paperQuoteSourceNote({ available: true, source_label: label })).toBe(label)
    }
  })
})

describe('모르는 것은 말하지 않는다(§178)', () => {
  it('옛 서버는 이 칸을 안 준다 — 칸을 안 그린다(종전 「지연」 배지 그대로)', () => {
    expect(paperQuoteSourceNote({ available: true })).toBeNull()
    expect(paperQuoteSourceNote({ available: true, source_label: null })).toBeNull()
    expect(paperQuoteSourceNote({ available: true, source_label: '   ' })).toBeNull()
  })

  it('시세 자체가 없으면 안 그린다 — 그 자리는 `quote.reason` 이 이미 말한다', () => {
    expect(paperQuoteSourceNote({ available: false, source_label: DELAYED })).toBeNull()
    expect(paperQuoteSourceNote({ source_label: DELAYED })).toBeNull()
  })

  it('시세를 아직 못 읽은 회 — 던지지 않고 `null`', () => {
    expect(paperQuoteSourceNote(null)).toBeNull()
    expect(paperQuoteSourceNote(undefined)).toBeNull()
  })
})

describe('같은 말을 두 번 하지 않는다', () => {
  it('문구가 지연을 이미 말하면 「지연」 배지를 따로 세우지 않는다', () => {
    expect(paperQuoteSourceIsDelayed(paperQuoteSourceNote({ available: true, source_label: DELAYED }))).toBe(true)
  })

  it('나머지 문구는 배지를 안 지운다 — 서버가 `delayed` 를 켠 회는 배지가 선다', () => {
    for (const label of [DEPTH, NO_DEPTH, OUT_OF_SESSION]) {
      expect(paperQuoteSourceIsDelayed(paperQuoteSourceNote({ available: true, source_label: label }))).toBe(false)
    }
  })

  it('문구가 없는 회(옛 서버)는 배지가 종전 그대로 선다', () => {
    expect(paperQuoteSourceIsDelayed(null)).toBe(false)
  })
})
