// 어드민 — 예약 매매 (ScheduledStrategy) 조회 훅 (v9.5 — 2026-05-13)
//
// /api/admin/strategies/scheduled — 전체 사용자 예약 매매 목록 + 필터
// /api/admin/strategies/scheduled/summary — 통계 요약
// 5초 폴링 (instance_sync 와 동일 주기)

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

export interface ScheduledStrategy {
  id: number
  user_id: number
  username?: string
  email?: string
  instance_id: number
  asset_class: 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures'
  venue: string
  symbol: string
  symbol_name: string
  entry_condition_type: string
  entry_value: number
  entry_size_type: string
  entry_size_value: number
  take_profit_pct: number
  stop_loss_pct: number
  trailing_arm_pct: number | null
  trailing_distance_pct: number | null
  use_market_exit: boolean
  status: string
  entry_filled_at: string | null
  entry_fill_price: number
  entry_fill_qty: number
  exit_filled_at: string | null
  exit_fill_price: number
  exit_reason: string
  /**
   * 체결 실확인 여부. false = 증권사 접수(ack)까지만 확인, 체결가는 가정값(§178).
   * 어드민이 "체결됐다" 고 오인하면 고객 CS 대응이 어긋난다 — 구분해서 본다.
   */
  entry_fill_confirmed?: boolean
  exit_fill_confirmed?: boolean
  entry_fill_source?: string
  exit_fill_source?: string
  realized_pnl: number
  realized_pnl_pct: number
  expires_at: string | null
  user_consent_at: string | null
  user_consent_ip?: string
  user_consent_text?: string
  note: string
  created_at: string | null
}

export interface ScheduledSummary {
  total: number
  by_status: Record<string, number>
  by_asset_class: Record<string, number>
  total_realized_pnl: number
  avg_realized_pnl_pct: number
}

export interface ScheduledFilter {
  status?: string
  asset_class?: string
  user_id?: number
}

export function useScheduledStrategies(filter: ScheduledFilter = {}) {
  const params = new URLSearchParams()
  if (filter.status) params.set('status', filter.status)
  if (filter.asset_class) params.set('asset_class', filter.asset_class)
  if (filter.user_id !== undefined) params.set('user_id', String(filter.user_id))
  const qs = params.toString()

  return useQuery<ScheduledStrategy[]>({
    queryKey: ['admin', 'scheduled', filter],
    queryFn: () => api.get(`/api/admin/strategies/scheduled${qs ? `?${qs}` : ''}`),
    refetchInterval: 5_000,
  })
}

export function useScheduledSummary() {
  return useQuery<ScheduledSummary>({
    queryKey: ['admin', 'scheduled', 'summary'],
    queryFn: () => api.get('/api/admin/strategies/scheduled/summary'),
    refetchInterval: 10_000,
  })
}

export function useForceCancelScheduled() {
  const qc = useQueryClient()
  return useMutation<ScheduledStrategy, Error, number>({
    mutationFn: (id: number) =>
      api.post(`/api/admin/strategies/scheduled/${id}/force-cancel`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'scheduled'] })
    },
  })
}
