/**
 * useCoinStrategies — 코인 시스템 트레이딩 전략 React Query 훅
 * API: /api/crypto/strategies, /api/crypto/strategy, /api/crypto/tickers, /api/crypto/exchange-key
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

// ── 타입 ──────────────────────────────────────────────────

export interface CoinStrategy {
  id: number
  name: string
  type: string          // "grid" | "dca" | "volatility_breakout" | "momentum_coin"
  symbol: string        // "BTC", "ETH" ...
  exchange: string      // "upbit" | "bithumb"
  enabled: boolean
  pnl: number
  trade_count: number
  config: Record<string, any>
  status: string        // "idle" | "running" | "stopped" | "error"
}

export interface CoinTicker {
  symbol: string
  name: string
  price: number
  change24h: number
  volume24h: number
}

export interface CoinStrategyCreate {
  name: string
  strategy_type: string
  exchange?: string
  market?: string
  settings?: Record<string, any>
}

export interface ExchangeKeyReq {
  exchange: string
  access_key: string
  secret_key: string
}

// ── 전략 CRUD ─────────────────────────────────────────────

export function useCoinStrategies() {
  return useQuery<CoinStrategy[]>({
    queryKey: ['coin', 'strategies'],
    queryFn: async () => {
      const res = await api.get('/api/crypto/strategies')
      return res.strategies || []
    },
  })
}

export function useCreateCoinStrategy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: CoinStrategyCreate) => api.post('/api/crypto/strategy', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coin', 'strategies'] }),
  })
}

export function useUpdateCoinStrategy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...data }: { id: number; name?: string; settings?: Record<string, any>; is_active?: boolean }) =>
      api.put(`/api/crypto/strategy/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coin', 'strategies'] }),
  })
}

export function useDeleteCoinStrategy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.del(`/api/crypto/strategy/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coin', 'strategies'] }),
  })
}

// ── 전략 실행/중지 ────────────────────────────────────────

export function useStartCoinStrategy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.post(`/api/crypto/strategy/${id}/start`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coin', 'strategies'] }),
  })
}

export function useStopCoinStrategy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.post(`/api/crypto/strategy/${id}/stop`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coin', 'strategies'] }),
  })
}

export function useCoinStrategyStatus(id: number | null) {
  return useQuery({
    queryKey: ['coin', 'strategy', id, 'status'],
    queryFn: () => api.get(`/api/crypto/strategy/${id}/status`),
    enabled: !!id,
    refetchInterval: 5000,
  })
}

// ── 시세 ──────────────────────────────────────────────────

export function useCoinTickers() {
  return useQuery<CoinTicker[]>({
    queryKey: ['coin', 'tickers'],
    queryFn: () => api.get('/api/crypto/tickers'),
    refetchInterval: 10000,
  })
}

export function useCoinMarkets() {
  return useQuery({
    queryKey: ['coin', 'markets'],
    queryFn: () => api.get('/api/crypto/markets'),
    staleTime: 60_000,
  })
}

// ── 거래소 KEY ────────────────────────────────────────────

export function useExchangeKeys() {
  return useQuery({
    queryKey: ['coin', 'exchange-keys'],
    queryFn: () => api.get('/api/crypto/exchange-key'),
  })
}

export function useSaveExchangeKey() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: ExchangeKeyReq) => api.post('/api/crypto/exchange-key', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coin', 'exchange-keys'] }),
  })
}

export function useDeleteExchangeKey() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (exchange: string) => api.del(`/api/crypto/exchange-key/${exchange}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coin', 'exchange-keys'] }),
  })
}
