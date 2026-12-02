import { describe, it, expect } from 'vitest'
import {
  scheduledRowLiveOrderNote,
  SCHEDULED_ROW_LIVE_ORDER_FALLBACK,
  SCHEDULED_ROW_LIVE_ORDER_MARK,
} from './scheduledRowLiveOrder'

describe('scheduledRowLiveOrder — 「조건이 맞아도 주문이 전송되지 않는다」 한 줄', () => {
  it('서버가 플래그와 문장을 주면 그 문장을 그대로 쓴다 — 화면이 다시 짓지 않는다', () => {
    const n = scheduledRowLiveOrderNote({
      live_order_supported: false,
      live_order_notice: '국내 선물은 조건 감시·기록은 동작하지만 주문은 나가지 않습니다.',
    })
    expect(n?.mark).toBe(SCHEDULED_ROW_LIVE_ORDER_MARK)
    expect(n?.text).toBe('국내 선물은 조건 감시·기록은 동작하지만 주문은 나가지 않습니다.')
  })

  it('플래그만 주고 문장을 비운 구버전 서버에는 기본 문장을 쓴다 — 빈 ⚠ 를 세우지 않는다', () => {
    expect(scheduledRowLiveOrderNote({ live_order_supported: false })?.text)
      .toBe(SCHEDULED_ROW_LIVE_ORDER_FALLBACK)
    expect(scheduledRowLiveOrderNote({ live_order_supported: false, live_order_notice: '   ' })?.text)
      .toBe(SCHEDULED_ROW_LIVE_ORDER_FALLBACK)
  })

  it('주문이 나가는 자산군에는 한 글자도 안 적는다', () => {
    expect(scheduledRowLiveOrderNote({ live_order_supported: true })).toBeNull()
    expect(
      scheduledRowLiveOrderNote({ live_order_supported: true, live_order_notice: '뭐라도' }),
    ).toBeNull()
  })

  it('★모르면 침묵한다(§178)★ 필드를 안 주는 구버전 서버에 「안 나간다」 고 단정하지 않는다', () => {
    expect(scheduledRowLiveOrderNote({})).toBeNull()
    expect(scheduledRowLiveOrderNote(null)).toBeNull()
    expect(scheduledRowLiveOrderNote(undefined)).toBeNull()
    //: `false` 가 **아닌** 모든 값은 침묵이다 — 문장만 와도 세지 않는다.
    expect(scheduledRowLiveOrderNote({ live_order_notice: '주문이 나가지 않습니다.' })).toBeNull()
  })

  it('표식은 ⛔(시작 불가) 와 겹치지 않는다 — 두 줄이 함께 설 수 있다', () => {
    expect(SCHEDULED_ROW_LIVE_ORDER_MARK).not.toBe('⛔')
  })
})
