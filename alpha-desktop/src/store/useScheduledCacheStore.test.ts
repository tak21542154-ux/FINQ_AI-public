/**
 * Q-171 — 예약매매 목록 캐시(`useScheduledCacheStore`)가 로그아웃해도 비워지지 않아,
 * 같은 PC 의 다음 계정이 앞 계정의 예약매매 목록을 그대로 보던 문제.
 *
 * 이 스토어는 `persist` 로 localStorage 에 남는다. 형제 스토어 3개
 * (`useWebhookCreatedStore`·`useWebhookSavedBodyStore`·`useWebhookCreateDraftStore`)는
 * `alpha:auth-changed` 를 구독해 세션이 끝날 때 비우는데, 여기만 구독이 없었다.
 * 토큰 **갱신**은 `alpha:auth-token-changed` 라 목록이 비지 않는다.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useScheduledCacheStore, type ScheduledCacheState } from './useScheduledCacheStore'
import type { ScheduledStrategyDto } from '../api/backend'

const row = {
  id: 1,
  user_id: 7,
  instance_id: 3,
  asset_class: 'stock',
  symbol: '005930',
  symbol_name: '삼성전자',
  entry_condition_type: 'price_above',
  entry_value: 70000,
  entry_size_type: 'fixed_amount',
  entry_size_value: 100000,
  take_profit_pct: 3,
  stop_loss_pct: 2,
  trailing_arm_pct: null,
  trailing_distance_pct: null,
  use_market_exit: false,
  status: 'pending_entry',
  entry_filled_at: null,
} as unknown as ScheduledStrategyDto

const st = (): ScheduledCacheState => useScheduledCacheStore.getState()

beforeEach(() => {
  st().clear()
  window.localStorage.clear()
})

describe('Q-171 — 계정이 바뀌면 예약매매 캐시가 남지 않는다', () => {
  it('세션이 끝나면(`alpha:auth-changed`) 목록과 갱신시각이 0 이 된다', () => {
    st().setItems([row])
    expect(st().items).toHaveLength(1)

    window.dispatchEvent(new CustomEvent('alpha:auth-changed'))

    expect(st().items).toEqual([])
    expect(st().updatedAt).toBe(0)
  })

  it('토큰 **갱신**으로는 비우지 않는다 — 자동 갱신 주기마다 목록이 사라지면 안 된다', () => {
    st().setItems([row])

    window.dispatchEvent(new CustomEvent('alpha:auth-token-changed'))

    expect(st().items).toHaveLength(1)
  })

  it('저장 키는 그대로다 — 기존 고객의 캐시를 잃지 않는다', () => {
    st().setItems([row])
    expect(window.localStorage.getItem('alpha-scheduled-cache-v1')).toContain('005930')
  })

  it('이미 빈 캐시에 `alpha:auth-changed` 가 와도 그대로 빈 상태다', () => {
    window.dispatchEvent(new CustomEvent('alpha:auth-changed'))
    expect(st().items).toEqual([])
  })
})
