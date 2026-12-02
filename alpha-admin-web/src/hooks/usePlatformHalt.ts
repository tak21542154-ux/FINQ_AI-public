// 플랫폼 전역 킬스위치 hooks (2026-10-18)
//
// 백엔드: `alpha-backend/app/api/routes/admin.py`
//   GET  /api/admin/platform/status  → PlatformStatusOut
//   POST /api/admin/platform/halt    ← PlatformHaltRequest / → PlatformStatusOut
// 판정 한 벌은 `app/services/platform_halt.py` — 세 주문 진입점이 전부 이것을 본다.
// 여기서 자산군을 새로 짓지 않는다. 자산군 이름은 백엔드
// `app/services/asset_class_label.py` 의 ASSET_CLASS_NAMES 와 글자까지 맞춘다.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

export interface PlatformStatus {
  trading_halted: boolean
  halted_asset_classes: string[]
  halted_reason: string | null
  halted_at: string | null
  halted_by: string | null
}

export interface PlatformHaltRequest {
  halted: boolean
  // 비우면(또는 미지정) 전체 자산군 정지. 값을 주면 그 자산군만 막는다.
  asset_classes?: string[] | null
  reason?: string | null
}

// 백엔드 7종과 동일한 키·이름(ASSET_CLASS_NAMES) — 지어내지 않는다.
export const ASSET_CLASS_OPTIONS: { value: string; label: string }[] = [
  { value: 'stock', label: '국내주식' },
  { value: 'us_stock', label: '해외주식' },
  { value: 'crypto', label: '코인 KR' },
  { value: 'spot', label: '코인 현물' },
  { value: 'futures', label: '코인 선물' },
  { value: 'kr_futures', label: '국내 선물' },
  { value: 'kr_options', label: '국내 옵션' },
]

export function usePlatformStatus() {
  return useQuery<PlatformStatus>({
    queryKey: ['admin', 'platform', 'status'],
    queryFn: () => api.get('/api/admin/platform/status'),
    refetchInterval: 10_000,
  })
}

export function useSetPlatformHalt() {
  const qc = useQueryClient()
  return useMutation<PlatformStatus, Error, PlatformHaltRequest>({
    mutationFn: (req) => api.post('/api/admin/platform/halt', req),
    onSuccess: (data) => {
      qc.setQueryData(['admin', 'platform', 'status'], data)
    },
  })
}
