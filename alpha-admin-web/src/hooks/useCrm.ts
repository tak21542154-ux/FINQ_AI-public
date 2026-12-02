// 통합 CRM hooks — 영업 funnel + 고객 테이블 + 고객360 + 자동화 룰
// 백엔드 계약: /api/admin/crm/* (다른 에이전트 구현) + 재사용 /api/admin/lifecycle/*
// 컴플라이언스: '시스템트레이딩' 용어 사용, 수익보장 표현 금지.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

export type RiskLevel = 'high' | 'med' | 'low'

// ── 상단 지표 (GET /api/admin/crm/summary) ────────────────────────────────
export interface CrmSummary {
  total_customers: number
  by_stage: Record<string, number>
  trial_count: number
  paid_count: number
  conversion_rate: number
  churned_count: number
  churn_rate: number
  at_risk_count: number
  avg_churn_risk: number
  total_revenue: number      // 만원(수기 total_paid, 레거시)
  revenue_krw: number        // 원 — 결제 원장 기준 실매출(자동결제 포함)
  paying_customers: number   // 성공결제 1건+ 회원 수
  active_last_7d: number
}

export function useCrmSummary() {
  return useQuery<CrmSummary>({
    queryKey: ['admin', 'crm', 'summary'],
    queryFn: () => api.get('/api/admin/crm/summary'),
    refetchInterval: 60_000,
  })
}

// ── 고객 테이블 (GET /api/admin/crm/customers) ────────────────────────────
export interface CrmCustomer {
  user_id: number
  username: string
  full_name: string | null
  email: string
  stage: string
  churn_risk_score: number
  risk_level: RiskLevel | string
  total_paid: number
  total_orders: number
  last_login_at: string | null
  plan: string | null
  license_expires_at: string | null
  created_at: string | null
}

export interface CrmCustomersResponse {
  items: CrmCustomer[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface CustomerFilters {
  stage?: string
  risk?: RiskLevel | ''
  q?: string
  plan?: string
  page?: number
  page_size?: number
}

export function useCrmCustomers(filters: CustomerFilters) {
  const { stage = '', risk = '', q = '', plan = '', page = 1, page_size = 20 } = filters
  return useQuery<CrmCustomersResponse>({
    queryKey: ['admin', 'crm', 'customers', stage, risk, q, plan, page, page_size],
    queryFn: () =>
      api.get('/api/admin/crm/customers', {
        stage: stage || undefined,
        risk: risk || undefined,
        q: q || undefined,
        plan: plan || undefined,
        page,
        page_size,
      }),
    // 페이지 이동 시 이전 데이터 유지(v5): 깜빡임 방지
    placeholderData: (prev) => prev,
  })
}

// ── 영업 funnel (재사용 GET /api/admin/lifecycle/funnel) ───────────────────
export interface LifecycleFunnel {
  ok?: boolean
  total: number
  stages: Record<string, number>
  conversions: {
    lead_to_trial: number
    trial_to_paid: number
    loyal_rate: number
    churn_rate: number
  }
  ltv: {
    avg_paid_amount: number
    avg_churn_risk: number
  }
}

export function useLifecycleFunnel() {
  return useQuery<LifecycleFunnel>({
    queryKey: ['admin', 'lifecycle', 'funnel'],
    queryFn: () => api.get('/api/admin/lifecycle/funnel'),
    refetchInterval: 60_000,
  })
}

// ── 고객 360 상세 (재사용 GET /api/admin/lifecycle/user/{id}) ──────────────
export interface CustomerLifecycle {
  stage: string
  stage_started_at: string | null
  total_paid: number
  total_orders: number
  total_profit: number
  last_login_at: string | null
  last_trade_at: string | null
  churn_risk_score: number
  next_action: string | null
  next_action_at: string | null
  notes: string | null
}

export interface Touchpoint {
  id: number
  channel: string
  direction: string
  content: string
  occurred_at: string | null
  created_by: string
}

export interface CustomerOrder {
  id: number
  code: string
  type: string
  qty: number
  price: number
  status: string
  created_at: string | null
}

export interface CustomerDetail {
  ok: boolean
  error?: string
  user: {
    id: number
    username: string
    full_name: string | null
    email: string
    is_active?: boolean
    is_admin?: boolean
    created_at?: string | null
  }
  lifecycle: CustomerLifecycle | null
  touchpoints: Touchpoint[]
  orders: CustomerOrder[]
}

export function useCustomerDetail(userId: number) {
  return useQuery<CustomerDetail>({
    queryKey: ['admin', 'lifecycle', 'user', userId],
    queryFn: () => api.get(`/api/admin/lifecycle/user/${userId}`),
  })
}

// ── 단계 수동 이동 (PATCH /api/admin/crm/user/{id}/stage) ──────────────────
export function useUpdateStage() {
  const qc = useQueryClient()
  return useMutation<unknown, Error, { id: number; stage: string }>({
    mutationFn: ({ id, stage }) => api.patch(`/api/admin/crm/user/${id}/stage`, { stage }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['admin', 'lifecycle', 'user', v.id] })
      qc.invalidateQueries({ queryKey: ['admin', 'crm'] })
    },
  })
}

// ── 노트 편집 (PATCH /api/admin/crm/user/{id}/notes) ───────────────────────
export function useUpdateNotes() {
  const qc = useQueryClient()
  return useMutation<unknown, Error, { id: number; notes: string }>({
    mutationFn: ({ id, notes }) => api.patch(`/api/admin/crm/user/${id}/notes`, { notes }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['admin', 'lifecycle', 'user', v.id] })
    },
  })
}

// ── 접점 수동 기록 (POST /api/admin/lifecycle/user/{id}/touchpoint) ─────────
export function useAddTouchpoint() {
  const qc = useQueryClient()
  return useMutation<unknown, Error, { id: number; channel: string; direction: string; content: string }>({
    mutationFn: ({ id, channel, direction, content }) =>
      api.post(`/api/admin/lifecycle/user/${id}/touchpoint`, { channel, direction, content }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['admin', 'lifecycle', 'user', v.id] })
    },
  })
}

// ── 자동화 룰 (GET/PATCH /api/admin/crm/automations) ───────────────────────
export interface CrmAutomation {
  id: number
  action_key: string
  trigger_stage: string
  trigger_offset_hours: number
  channel: string
  template: string
  is_active: boolean
}

export function useCrmAutomations() {
  return useQuery<CrmAutomation[]>({
    queryKey: ['admin', 'crm', 'automations'],
    queryFn: () => api.get('/api/admin/crm/automations'),
  })
}

export function useToggleAutomation() {
  const qc = useQueryClient()
  return useMutation<unknown, Error, { id: number; is_active: boolean }>({
    mutationFn: ({ id, is_active }) => api.patch(`/api/admin/crm/automations/${id}`, { is_active }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'crm', 'automations'] })
    },
  })
}

// ── 온보딩 활성화 집계 (GET /api/admin/crm/activation) ─────────────────────
// 백엔드 계약(B3): 가입→전략→모의체결→실계좌 퍼널 + 첫 전략/체결 중앙값(분) + 최근 가입 20명.
// 컴플라이언스: '시스템 트레이딩' 용어, 수익보장/자동매매 표현 금지.
export interface ActivationFunnel {
  signed_up: number
  strategy_created: number
  mock_executed: number
  real_linked: number
}

export interface ActivationRecentUser {
  user_id: number
  name: string | null
  signed_up_at: string | null
  first_strategy_at: string | null
  first_execution_at: string | null
  stage: string | null
}

export interface CrmActivation {
  median_minutes_to_first_strategy: number | null
  median_minutes_to_first_execution: number | null
  activation_funnel: ActivationFunnel
  recent: ActivationRecentUser[]
}

export function useCrmActivation() {
  return useQuery<CrmActivation>({
    queryKey: ['admin', 'crm', 'activation'],
    queryFn: () => api.get('/api/admin/crm/activation'),
    refetchInterval: 60_000,
  })
}
