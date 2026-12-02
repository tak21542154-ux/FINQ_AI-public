import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

export interface Strategy {
  id: number
  user_id: number
  name: string
  description: string | null
  strategy_type: string
  is_active: boolean
  settings: Record<string, any>
  // §178: 목록 API(/api/admin/strategy)는 performance 를 포함하지 않는다.
  //   타입상 항상 존재하는 것처럼 선언돼 있어 화면에서 무조건 값을 그리려다
  //   미집계 값을 실적처럼 표시했다. 실제 응답에 맞춰 optional 로 정정.
  performance?: {
    win_rate?: number | null
    total_return?: number | null
    max_drawdown?: number | null
    trade_count?: number | null
  } | null
  created_at: string
}

export function useStrategies() {
  return useQuery<Strategy[]>({
    queryKey: ['admin', 'strategies'],
    queryFn: () => api.get('/api/admin/strategy'),
  })
}

export function useCreateStrategy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { name: string; strategy_type: string; description?: string; settings?: Record<string, any>; user_id?: number }) =>
      api.post('/api/admin/strategy', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'strategies'] }),
  })
}

export function useUpdateStrategy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...data }: { id: number; name?: string; strategy_type?: string; is_active?: boolean; settings?: Record<string, any> }) =>
      api.put(`/api/admin/strategy/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'strategies'] }),
  })
}
