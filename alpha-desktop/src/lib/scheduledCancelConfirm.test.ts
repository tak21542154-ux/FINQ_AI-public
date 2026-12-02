/**
 * 예약매매 취소 확인창 문구 — 전수 (2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⑸ᵒᶜ)
 *
 * 두 가지를 못 박는다 ::
 * ⑴ **어느 전략을 끄는지** 말한다(종전 PC 는 「이 전략을」 뿐이었다).
 * ⑵ 이미 산 전략이면 **보유가 남고 익절·손절만 사라진다**는 사실을 말한다.
 *    이것은 라우트가 `status` 만 쓰기 때문에 참이다 —
 *    `api/routes/scheduled_strategy.py:1405`.
 */
import { describe, it, expect } from 'vitest'
import {
  scheduledCancelConfirmText,
  scheduledCancelHasPosition,
  scheduledCancelHeldNote,
  SCHEDULED_CANCEL_UNNAMED_HEAD,
} from './scheduledCancelConfirm'

describe('scheduledCancelConfirmText — 어느 전략인가', () => {
  it('종목명이 있으면 이름으로 부른다', () => {
    const t = scheduledCancelConfirmText({ symbol: '005930', symbolName: '삼성전자', status: 'pending_entry' })
    expect(t).toContain('삼성전자 전략을 취소할까요?')
    expect(t).not.toContain('005930')
  })

  it('이름이 없으면 종목코드로 부른다 — 이름을 지어내지 않는다', () => {
    const t = scheduledCancelConfirmText({ symbol: 'BTC/KRW', symbolName: '', status: 'pending_entry' })
    expect(t).toContain('BTC/KRW 전략을 취소할까요?')
  })

  it('둘 다 없으면 종전 문장 그대로다 — 빈 이름을 붙이지 않는다', () => {
    expect(scheduledCancelConfirmText({ status: 'pending_entry' })).toBe(SCHEDULED_CANCEL_UNNAMED_HEAD)
    expect(scheduledCancelConfirmText({ symbol: '  ', symbolName: null, status: 'pending_entry' }))
      .toBe('이 전략을 취소할까요?')
  })
})

describe('scheduledCancelConfirmText — 보유가 남는다는 사실', () => {
  it('아직 안 산 전략(pending_entry)에는 보유 이야기를 하지 않는다', () => {
    const t = scheduledCancelConfirmText({ symbolName: '삼성전자', status: 'pending_entry', entryFillQty: 0 })
    expect(t).toBe('삼성전자 전략을 취소할까요?')
    expect(t).not.toContain('보유')
  })

  it('산 전략(entered)은 «남는다 · 익절·손절이 멈춘다» 를 둘 다 말한다', () => {
    const t = scheduledCancelConfirmText({
      symbolName: '삼성전자', status: 'entered', entryFillQty: 10, assetClass: 'stock',
    })
    expect(t).toContain('삼성전자 전략을 취소할까요?')
    expect(t).toContain('이미 사 둔 보유 물량(10주)은 그대로 남습니다')
    expect(t).toContain('익절·손절 감시가 멈춰')
    expect(t).toContain('엔진이 대신 팔지 않습니다')
  })

  it('자산군에 맞는 단위를 쓴다 — 코인은 «주» 가 아니다', () => {
    expect(scheduledCancelHeldNote(0.0031, 'crypto')).toContain('(0.0031개)')
    expect(scheduledCancelHeldNote(2, 'kr_futures')).toContain('(2계약)')
  })

  it('수량을 모르면 수량 없이 사실만 적는다 — 0 으로 적지 않는다(§178)', () => {
    const t = scheduledCancelConfirmText({ symbolName: '삼성전자', status: 'entered' })
    expect(t).toContain('이미 사 둔 보유 물량은 그대로 남습니다')
    expect(t).not.toContain('(')
  })

  it('옛 서버라 상태가 비어도 체결 수량이 잡혀 있으면 말한다', () => {
    expect(scheduledCancelHasPosition({ entryFillQty: 3 })).toBe(true)
    expect(scheduledCancelHasPosition({ status: 'pending_entry', entryFillQty: 0 })).toBe(false)
    expect(scheduledCancelHasPosition({})).toBe(false)
  })

  it('숏(음수 수량)도 보유로 센다 — 감추면 손절 없는 포지션이 남는다', () => {
    expect(scheduledCancelHasPosition({ entryFillQty: -2 })).toBe(true)
  })
})

describe('§178 — 하지 않는 말', () => {
  const t = scheduledCancelConfirmText({ symbolName: '삼성전자', status: 'entered', entryFillQty: 10, assetClass: 'stock' })

  it('«판다» 고 말하지 않는다 — 취소는 매도가 아니다', () => {
    expect(t).not.toContain('매도합니다')
    expect(t).not.toContain('청산합니다')
  })

  it('증권사에 남은 미체결 건수를 여기서 지어내지 않는다 — 그것은 서버가 센다', () => {
    expect(t).not.toContain('미체결')
    expect(t).not.toContain('건')
  })
})
