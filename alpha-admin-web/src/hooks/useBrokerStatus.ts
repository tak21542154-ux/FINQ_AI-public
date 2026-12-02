import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

export interface BrokerStatus {
  broker: string
  status: string
  latency_ms: number | null
  last_checked: string
}

export function useBrokerStatus() {
  return useQuery<BrokerStatus[]>({
    queryKey: ['admin', 'broker', 'status'],
    queryFn: () => api.get('/api/admin/broker-status'),
    refetchInterval: 15_000,
  })
}
