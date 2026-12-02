import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

export interface MemberProfit {
  user_id: number
  username: string
  email: string
  total_profit: number
  total_profit_rate: number
  invested_amount: number
}

export interface ProfitSummary {
  total_members_with_account: number
  total_invested: number
  total_profit: number
  average_profit_rate: number
  top_profit: number
  bottom_profit: number
}

export function useProfitSummary() {
  return useQuery<ProfitSummary>({
    queryKey: ['admin', 'profit', 'summary'],
    queryFn: () => api.get('/api/admin/profit/summary'),
  })
}

export function useMemberProfits(page = 1, pageSize = 20) {
  // 백엔드는 /profit/by-member (페이지네이션 없음, limit만)을 제공한다.
  // 프론트엔드용으로 클라이언트에서 페이지네이션 래핑.
  return useQuery<{ items: MemberProfit[]; total: number; total_pages: number }>({
    queryKey: ['admin', 'profit', 'members', page, pageSize],
    queryFn: async () => {
      const list = await api.get<MemberProfit[]>('/api/admin/profit/by-member', {
        limit: Math.max(pageSize * page, 200),
      })
      const total = list.length
      const start = (page - 1) * pageSize
      const items = list.slice(start, start + pageSize)
      const total_pages = Math.max(1, Math.ceil(total / pageSize))
      return { items, total, total_pages }
    },
  })
}

export interface AdminStats {
  total_users: number
  active_users: number
  total_revenue: number
  monthly_revenue: number
}

export function useAdminStats() {
  return useQuery<AdminStats>({
    queryKey: ['admin', 'stats'],
    queryFn: () => api.get('/api/admin/stats'),
  })
}
