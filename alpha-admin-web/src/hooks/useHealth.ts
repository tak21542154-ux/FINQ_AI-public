/**
 * useHealth — 백엔드 실시간 연결상태 폴링 훅
 * GET /api/health (인증 불필요) 를 주기적으로 폴링해 연결됨/끊김을 판정한다.
 * 가짜 "서버 정상" 표시 대신 실제 상태를 반영.
 */
import { useQuery } from '@tanstack/react-query'
import { API_BASE } from '../lib/config'

export type BackendStatus = 'online' | 'offline' | 'checking'

interface HealthResponse {
  status: string
  timestamp: string
}

async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/health`, {
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(`health ${res.status}`)
  return res.json()
}

export function useHealth() {
  const q = useQuery<HealthResponse>({
    queryKey: ['backend', 'health'],
    queryFn: fetchHealth,
    refetchInterval: 15_000,
    retry: false,
    staleTime: 10_000,
  })

  const status: BackendStatus = q.isLoading && !q.data && !q.isError
    ? 'checking'
    : q.data?.status === 'ok' && !q.isError
      ? 'online'
      : 'offline'

  return { status, data: q.data, isError: q.isError }
}
