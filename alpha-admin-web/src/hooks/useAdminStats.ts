import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

export interface AdminStats {
  total_users: number
  active_users: number
  total_orders: number
  total_strategies: number
  total_trade_volume: number
}

export function useAdminStats() {
  return useQuery<AdminStats>({
    queryKey: ['admin', 'stats'],
    queryFn: () => api.get('/api/admin/stats'),
    refetchInterval: 30_000,
  })
}
