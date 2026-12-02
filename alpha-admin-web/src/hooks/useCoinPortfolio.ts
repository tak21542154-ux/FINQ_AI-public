/**
 * useCoinPortfolio — 코인 포트폴리오 대시보드 React Query 훅
 * API: /api/crypto/portfolio/summary, holdings, performance
 */
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

export interface PortfolioSummary {
  total_balance_krw: number
  total_invested_krw: number
  total_pnl_krw: number
  total_pnl_pct: number
  active_strategies: number
  total_strategies: number
  total_trades: number
  best_strategy: string | null
  best_strategy_pnl: number
  worst_strategy: string | null
  worst_strategy_pnl: number
  exchanges: { exchange: string; has_key: boolean; last_used: string | null }[]
}

export interface CoinHolding {
  symbol: string
  name: string
  exchange: string
  amount: number
  avg_price: number
  current_price: number
  eval_krw: number
  pnl_krw: number
  pnl_pct: number
}

/** 보유 코인 응답. `/api/crypto/balance` 와 같은 계약 — 목록 + linked + reason. */
export interface CoinHoldings {
  holdings: CoinHolding[]
  /** 거래소 API 키가 연결돼 있는가. false 면 holdings 는 실보유가 아니라 빈 상태다. */
  linked: boolean
  /** 빈 상태의 사유. 정상 조회면 null — 화면은 아무 문구도 붙이지 않는다. */
  reason: string | null
}

export interface StrategyPerformance {
  id: number
  name: string
  type: string
  exchange: string
  symbol: string
  status: string
  pnl: number
  trade_count: number
  win_rate: number
  started_at: string | null
  running_hours: number
}

export function useCoinPortfolioSummary() {
  return useQuery<PortfolioSummary>({
    queryKey: ['coin', 'portfolio', 'summary'],
    queryFn: () => api.get('/api/crypto/portfolio/summary'),
    refetchInterval: 30_000,
  })
}

export function useCoinHoldings(exchange = 'upbit') {
  return useQuery<CoinHoldings>({
    queryKey: ['coin', 'portfolio', 'holdings', exchange],
    queryFn: () => api.get(`/api/crypto/portfolio/holdings?exchange=${exchange}`),
    refetchInterval: 15_000,
  })
}

export function useCoinPerformance() {
  return useQuery<StrategyPerformance[]>({
    queryKey: ['coin', 'portfolio', 'performance'],
    queryFn: () => api.get('/api/crypto/portfolio/performance'),
    refetchInterval: 10_000,
  })
}
