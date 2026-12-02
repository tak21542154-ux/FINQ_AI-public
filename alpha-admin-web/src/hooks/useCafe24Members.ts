/**
 * Cafe24 통합 회원 hooks (v17.4 — 2026-05-21)
 * alpha-backend 프록시 경유: /api/admin/cafe24/*
 */
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'

export interface UnifiedMember {
  seq: number
  member_id: string | null
  name: string
  nickname: string | null
  phone: string | null
  email: string | null
  joined_at: string | null
  last_login_at: string | null
  win_role: string | null
  total_paid_manwon: number
  deposit_count: number
  latest_payment_date: string | null
  license_expires_at: string | null
  grade: 'trial' | 'gold' | 'platinum' | 'diamond' | string
  source: string
  backend_user_id: number | null
  telegram_chat_id: string | null
  // v17.6 — 디테일 (winnerstock adm021_2 크롤링)
  broker_primary?: string | null
  invest_manwon?: number | null
  auth_count?: number
  license_end_dt?: string | null
  tr_enabled?: 0 | 1 | boolean
  auths_json?: string | null  // JSON array as string
  // v17.7 — 회원별 접속로그 요약 (adm022 크롤링)
  login_days?: number
  login_total?: number
  last_login_dt?: string | null
}

export interface UnifiedMembersResponse {
  ok: boolean
  items: UnifiedMember[]
  total: number
  page: number
  page_size: number
  total_pages: number
  kpi: {
    total: number
    paid: number
    revenue_manwon: number
    new_30d: number
    active_licenses: number
  }
  grade_distribution: Record<string, number>
}

export interface UnifiedMembersParams {
  page?: number
  limit?: number
  q?: string
  grade?: string
  source?: string
  paid_only?: 0 | 1
  sort?: 'paid' | 'recent' | 'name' | 'expires'
}

export function useCafe24Members(params: UnifiedMembersParams = {}) {
  const {
    page = 1, limit = 30, q = '', grade = '', source = '', paid_only = 0, sort = 'paid'
  } = params
  return useQuery<UnifiedMembersResponse>({
    queryKey: ['cafe24', 'members', page, limit, q, grade, source, paid_only, sort],
    queryFn: () => api.get('/api/admin/cafe24/members', {
      page, limit, paid_only, sort,
      ...(q ? { q } : {}),
      ...(grade ? { grade } : {}),
      ...(source ? { source } : {}),
    }),
    staleTime: 30_000,
  })
}

export interface UnifiedStats {
  ok: boolean
  month: string
  new_joins: number
  month_payers: number
  month_revenue_manwon: number
  total_members: number
  total_revenue_manwon: number
  total_deposits: number
  grade_distribution: Record<string, number>
  active_licenses: number
}

export function useCafe24Stats(month?: string) {
  return useQuery<UnifiedStats>({
    queryKey: ['cafe24', 'stats', month],
    queryFn: () => api.get('/api/admin/cafe24/stats', month ? { month } : {}),
    staleTime: 60_000,
  })
}
