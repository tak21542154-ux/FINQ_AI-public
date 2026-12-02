/**
 * Q-209 — 창이 둘이면 예약매매 캐시가 따로 놀았다(각자 부팅 때만 localStorage 를 읽고
 *   이후 변화는 안 본다). `storage` 이벤트로 다른 창의 변경을 이 창의 스토어에도
 *   반영한다(Q-196/Q-206/Q-207/Q-208 과 동형).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useScheduledCacheStore } from './useScheduledCacheStore'
import type { ScheduledStrategyDto } from '../api/backend'

const ITEM = {
  id: 1,
  user_id: 7,
  instance_id: 3,
  asset_class: 'stock',
  symbol: '005930',
  symbol_name: '삼성전자',
  entry_condition_type: 'price_below',
  entry_value: 70000,
  entry_size_type: 'amount',
  entry_size_value: 1000000,
  take_profit_pct: 5,
  stop_loss_pct: 3,
  trailing_arm_pct: null,
  trailing_distance_pct: null,
  use_market_exit: false,
  status: 'pending_entry',
  entry_filled_at: null,
  entry_fill_price: 0,
  entry_fill_qty: 0,
  exit_filled_at: null,
  exit_fill_price: 0,
  exit_reason: '',
} as ScheduledStrategyDto

const st = () => useScheduledCacheStore.getState()

const dispatchStorage = (key: string, newValue: string | null) => {
  window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
}

beforeEach(() => st().clear())

describe('다른 창의 예약매매 캐시 변경을 storage 이벤트로 동기화', () => {
  it('★재현했던 오염★ 다른 창에서 예약매매가 추가돼도 이 창은 모른 채 빈 목록으로 남아 있었다 — 이제는 동기화된다', () => {
    expect(st().items).toEqual([])

    dispatchStorage(
      'alpha-scheduled-cache-v1',
      JSON.stringify({ state: { items: [ITEM], updatedAt: 123 } }),
    )

    expect(st().items).toEqual([ITEM])
    expect(st().updatedAt).toBe(123)
  })

  it('다른 창이 updatedAt 만 갱신해도 반영된다', () => {
    st().setItems([ITEM])
    const prevUpdatedAt = st().updatedAt

    dispatchStorage('alpha-scheduled-cache-v1', JSON.stringify({ state: { updatedAt: 999 } }))

    expect(st().updatedAt).toBe(999)
    expect(st().updatedAt).not.toBe(prevUpdatedAt)
  })

  it('다른 키의 storage 이벤트는 무시한다', () => {
    dispatchStorage('alpha-layout-v2', JSON.stringify({ state: { items: [ITEM] } }))
    expect(st().items).toEqual([])
  })

  it('newValue 가 null(키 삭제)이면 무시한다', () => {
    st().setItems([ITEM])
    dispatchStorage('alpha-scheduled-cache-v1', null)
    expect(st().items).toEqual([ITEM])
  })

  it('손상된 JSON 이 와도 터지지 않고 현재 상태를 유지한다', () => {
    st().setItems([ITEM])
    dispatchStorage('alpha-scheduled-cache-v1', '{깨진')
    expect(st().items).toEqual([ITEM])
  })

  it('state 가 없는(버전만 있는) 값이 와도 터지지 않는다', () => {
    st().setItems([ITEM])
    dispatchStorage('alpha-scheduled-cache-v1', JSON.stringify({ version: 0 }))
    expect(st().items).toEqual([ITEM])
  })

  it('state 에 없는 개별 필드(저장 필드 없음)는 기존 값을 유지한다', () => {
    st().setItems([ITEM])
    const prevUpdatedAt = st().updatedAt

    dispatchStorage('alpha-scheduled-cache-v1', JSON.stringify({ state: {} }))

    expect(st().items).toEqual([ITEM])
    expect(st().updatedAt).toBe(prevUpdatedAt)
  })
})
