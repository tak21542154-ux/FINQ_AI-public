import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

export interface AdminInstance {
  id: number
  user_id: number
  user_email?: string | null
  user_name?: string | null
  name: string
  broker_type: string
  asset_class: 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures'
  connection_type?: 'openapi' | 'ocx'  // v15 — 국내주식만 ocx
  auto_start?: boolean                  // v16 — 부팅 시 자동 시작
  account_no: string
  is_mock: boolean
  status: string
  is_running?: boolean                  // v17 — 백엔드 5자산군 집계와 함께 추가 (신구 호환 optional)
  // 2026-09-10 — 붙을 어댑터가 백엔드에 아예 없는 계좌인가.
  // true=없다 · false=있다 · null/undefined=서버가 판단하지 못했거나 옛 백엔드다.
  broker_adapter_missing?: boolean | null
  // 「가동」인데 주문이 한 건도 나갈 수 없는 회만 true (서버 판정).
  trading_blind?: boolean
  asset: number
  pnl: number
  created_at: string | null
}

export interface AssetClassStat {
  count: number
  running: number
  asset: number
}

export interface AllInstancesResponse {
  total: number
  running_total: number
  // 2026-09-10 — running_total 중 «주문이 못 나가는» 계좌 수. 옛 백엔드는 안 준다.
  running_blind_total?: number
  // 증권사 값이 비어 판단하지 못한 가동 계좌 수 — «어긋남 0» 과 섞지 않는다(§178).
  running_broker_unknown_total?: number
  blind_by_asset_class?: Record<string, number>
  by_asset_class: Record<'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures', AssetClassStat>
  instances: AdminInstance[]
}

export function useAllInstances() {
  return useQuery<AllInstancesResponse>({
    queryKey: ['admin', 'instances', 'all'],
    queryFn: () => api.get('/api/admin/instances/all'),
    refetchInterval: 5_000,
  })
}
