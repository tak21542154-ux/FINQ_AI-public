/**
 * 「청산가」 한 칸 — 순수 함수 시험 (2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᶠˡᵖʳᶜ`)
 *
 * ★무엇을 못박나★ ⑴ 값이 0 이하·숫자 아님이면 **그리지 않는다**(「약 —」 을 막는다)
 * ⑵ `exit_fill_confirmed === false` 인 회에만 「약 」 과 고지가 선다
 * ⑶ 구버전 서버(`undefined`)·확정(`true`)은 **종전 꼴 그대로**(§178)
 * ⑷ 접두사는 진입 「평단」 이 쓰는 그 한 벌 **그대로** 다 — 새 글자 0자.
 */
import { describe, it, expect } from 'vitest'
import {
  exitFillPriceShown,
  exitFillPricePending,
  exitFillPricePrefix,
  exitFillPriceNote,
  EXIT_FILL_PRICE_PENDING_NOTE,
} from './scheduledExitFillPrice'
import { ENTRY_FILL_PENDING_PREFIX } from './entryFillPending'

describe('청산가 — 그릴지 말지', () => {
  it('값이 0보다 크면 그린다', () => {
    expect(exitFillPriceShown(73500)).toBe(true)
    expect(exitFillPriceShown(0.00031)).toBe(true)
  })

  it('★0·음수·숫자 아님은 0픽셀★ — `scheduledPriceText` 가 「—」 로 찍는 값이다', () => {
    expect(exitFillPriceShown(0)).toBe(false)
    expect(exitFillPriceShown(-1)).toBe(false)
    expect(exitFillPriceShown(null)).toBe(false)
    expect(exitFillPriceShown(undefined)).toBe(false)
    expect(exitFillPriceShown(Number.NaN)).toBe(false)
    expect(exitFillPriceShown(Number.POSITIVE_INFINITY)).toBe(false)
  })
})

describe('청산가 — 「약 」 을 끼우는 회', () => {
  it('접수만 된 회(`false`)에만 가정값으로 읽는다', () => {
    expect(exitFillPricePending({ exitFillConfirmed: false, exitFillPrice: 73500 })).toBe(true)
  })

  it('확정(`true`)·구버전 서버(`undefined`)는 종전 꼴 그대로다', () => {
    expect(exitFillPricePending({ exitFillConfirmed: true, exitFillPrice: 73500 })).toBe(false)
    expect(exitFillPricePending({ exitFillPrice: 73500 })).toBe(false)
  })

  it('★값이 0 이면 접수만 된 회여도 아무 말도 안 한다 — 「약 —」 을 막는다★', () => {
    expect(exitFillPricePending({ exitFillConfirmed: false, exitFillPrice: 0 })).toBe(false)
    expect(exitFillPricePrefix({ exitFillConfirmed: false, exitFillPrice: 0 })).toBe('')
    expect(exitFillPriceNote({ exitFillConfirmed: false, exitFillPrice: 0 })).toBeNull()
  })
})

describe('청산가 — 글자', () => {
  it('접두사는 진입 「평단」 이 쓰는 그 한 벌 그대로다(새 글자 0자)', () => {
    expect(exitFillPricePrefix({ exitFillConfirmed: false, exitFillPrice: 73500 }))
      .toBe(ENTRY_FILL_PENDING_PREFIX)
    expect(ENTRY_FILL_PENDING_PREFIX).toBe('약 ')
  })

  it('확정된 회에는 접두사·고지가 0글자다', () => {
    expect(exitFillPricePrefix({ exitFillConfirmed: true, exitFillPrice: 73500 })).toBe('')
    expect(exitFillPriceNote({ exitFillConfirmed: true, exitFillPrice: 73500 })).toBeNull()
  })

  it('고지는 ⟪무엇이 미확정인지⟫ 를 이름으로 부른다 — 「청산가」', () => {
    expect(exitFillPriceNote({ exitFillConfirmed: false, exitFillPrice: 73500 }))
      .toBe(EXIT_FILL_PRICE_PENDING_NOTE)
    expect(EXIT_FILL_PRICE_PENDING_NOTE).toContain('청산가')
    expect(EXIT_FILL_PRICE_PENDING_NOTE).toContain('확정되면')
  })
})
