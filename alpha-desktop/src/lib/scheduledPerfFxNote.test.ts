/**
 * PC 「📅 예약 매매」 ‹📊 전략 성과› 의 **환산 고지** 한 줄 — 조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᶠˣⁿ`.
 *
 * 이 시험이 지키는 것 ::
 *  ⑴ 환산이 일어나지 않은 회(국내만 거래)에 ★한 글자도 안 적는가★(§178)
 *  ⑵ 환율이 ★시세가 아니면(`fallback`) 숫자를 말하지 않고 사유★ 를 적는가
 *  ⑶ 0·음수·NaN 을 환율로 받아들이지 않는가
 *  ⑷ 날짜 없는 합계 한 덩어리라 ★「N일치」를 지어내지 않는가★
 *  ⑸ 패널이 실제로 그 줄을 배선해 두었는가(소스를 읽어 잰다)
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  pickFxNote,
  fxNoteTextToday,
  FX_UNKNOWN_NOTE,
} from './realizedProfitSummary'

describe('pickFxNote — 예약매매 성과 합계 한 덩어리', () => {
  it('환산이 일어났으면 환율과 출처를 같이 들고 나온다', () => {
    const note = pickFxNote([{ fx_usd_krw: 1392.5, fx_source: 'live' }])
    expect(note).toEqual({ rate: 1392.5, days: 1, source: 'live' })
  })
  it('환산이 없었으면 null 이다 — 국내만 거래한 고객 화면은 0픽셀', () => {
    expect(pickFxNote([{ fx_usd_krw: null, fx_source: null }])).toBeNull()
    expect(pickFxNote([{}])).toBeNull()
    expect(pickFxNote([])).toBeNull()
    expect(pickFxNote(null)).toBeNull()
    expect(pickFxNote(undefined)).toBeNull()
  })
  it('0·음수·NaN 은 환율이 아니다 — 환산이 없었던 것으로 본다', () => {
    expect(pickFxNote([{ fx_usd_krw: 0 }])).toBeNull()
    expect(pickFxNote([{ fx_usd_krw: -1300 }])).toBeNull()
    expect(pickFxNote([{ fx_usd_krw: Number.NaN }])).toBeNull()
  })
  it('구버전 서버가 출처를 안 주면 출처는 undefined 지만 환율은 낸다', () => {
    const note = pickFxNote([{ fx_usd_krw: 1350 }])
    expect(note?.rate).toBe(1350)
    expect(note?.source).toBeUndefined()
  })
})

describe('fxNoteTextToday — 성과 상자에 붙는 한 줄', () => {
  it('시세면 적용 환율을 그대로 밝힌다(고객이 검산할 수 있게)', () => {
    const note = pickFxNote([{ fx_usd_krw: 1392.5, fx_source: 'live' }])!
    expect(fxNoteTextToday(note)).toBe('해외 실현손익 원화 환산 포함 · 1 USD=1,392.5원')
  })
  it('시세가 아니면(fallback) 숫자를 말하지 않고 사유를 적는다', () => {
    const note = pickFxNote([{ fx_usd_krw: 1300, fx_source: 'fallback' }])!
    const text = fxNoteTextToday(note)
    expect(text).toContain(FX_UNKNOWN_NOTE)
    expect(text).not.toContain('1,300')
  })
  it('날짜 없는 합계라 「N일치」를 지어내지 않는다', () => {
    const note = pickFxNote([{ fx_usd_krw: 1350, fx_source: 'live' }])!
    expect(fxNoteTextToday(note)).not.toContain('일치')
  })
})

describe('패널 배선 — 소스를 읽어 잰다', () => {
  const read = (p: string) => readFileSync(join(__dirname, p), 'utf8')
  const panel = read('../components/trading/ScheduledStrategyPanel.tsx')

  it('세 벌째를 만들지 않고 PC 한 벌을 import 한다', () => {
    expect(panel).toContain("from '../../lib/realizedProfitSummary'")
    expect(panel).toContain('pickFxNote')
    expect(panel).toContain('fxNoteTextToday')
  })
  it('성과 응답 한 덩어리를 그대로 넘긴다', () => {
    expect(panel).toContain('const perfFx = perf ? pickFxNote([perf]) : null')
  })
  it('성과를 못 받은 회에는 아예 안 세운다', () => {
    expect(panel).toContain('{perfBox.showStats && !!perfFx && (')
  })
  it('환산 고지를 제 손으로 다시 짓지 않았다(문장 리터럴 0개)', () => {
    expect(panel).not.toContain('원화 환산 포함')
    expect(panel).not.toContain('1 USD=')
  })
})
