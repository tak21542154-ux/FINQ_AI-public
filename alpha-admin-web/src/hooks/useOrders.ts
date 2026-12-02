import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

export interface RealtimeOrder {
  order_number: string
  user_id: number
  username: string
  stock_code: string
  stock_name: string
  order_type: string
  order_price: number
  order_quantity: number
  executed_price: number | null
  executed_quantity: number
  status: string
  created_at: string
}

export function useRealtimeOrders(limit = 50, status?: string) {
  return useQuery<RealtimeOrder[]>({
    queryKey: ['admin', 'orders', 'realtime', limit, status],
    queryFn: () => api.get('/api/admin/orders/realtime', { limit, status: status || undefined }),
    refetchInterval: 10_000,
  })
}
