// v10 어드민 hooks — 감사 / 행동 / 리스크 / 일일 리포트 (2026-05-13)

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

// ── 감사 ────────────────────────────────────────────────────────────────
export interface AdminAuditEntry {
  id: number
  admin_user_id: number
  admin_username: string
  action: string
  target_type: string | null
  target_id: string | null
  summary: string | null
  payload: string | null
  client_ip: string | null
  created_at: string | null
}

export function useAdminAudit(filter: { action?: string; admin_user_id?: number; limit?: number } = {}) {
  const p = new URLSearchParams()
  if (filter.action) p.set('action', filter.action)
  if (filter.admin_user_id !== undefined) p.set('admin_user_id', String(filter.admin_user_id))
  if (filter.limit) p.set('limit', String(filter.limit))
  const qs = p.toString()
  return useQuery<AdminAuditEntry[]>({
    queryKey: ['admin', 'audit', 'actions', filter],
    queryFn: () => api.get(`/api/admin/audit/actions${qs ? `?${qs}` : ''}`),
    refetchInterval: 10_000,
  })
}

// ── 행동 분석 ────────────────────────────────────────────────────────────
export interface EventCount {
  event_type: string
  count: number
}

export interface DayMetric {
  date: string
  dau: number
  events: number
}

export interface TopUser {
  user_id: number
  events: number
  username?: string
  email?: string
}

export interface ChurnRisk {
  user_id: number
  score: number
  events_7d: number
  events_30d: number
  orders_30d: number
}

export function useActivityByEvent(days = 7) {
  return useQuery<EventCount[]>({
    queryKey: ['admin', 'activity', 'by-event', days],
    queryFn: () => api.get(`/api/admin/activity/by-event?days=${days}`),
    refetchInterval: 30_000,
  })
}

export function useActivityByDay(days = 7) {
  return useQuery<DayMetric[]>({
    queryKey: ['admin', 'activity', 'by-day', days],
    queryFn: () => api.get(`/api/admin/activity/by-day?days=${days}`),
    refetchInterval: 30_000,
  })
}

export function useTopUsers(days = 30, limit = 20) {
  return useQuery<TopUser[]>({
    queryKey: ['admin', 'activity', 'top-users', days, limit],
    queryFn: () => api.get(`/api/admin/activity/top-users?days=${days}&limit=${limit}`),
    refetchInterval: 60_000,
  })
}

export function useChurnRisk(userId?: number) {
  return useQuery<ChurnRisk>({
    queryKey: ['admin', 'activity', 'churn', userId],
    queryFn: () => api.get(`/api/admin/activity/churn/${userId}`),
    enabled: userId !== undefined,
  })
}

// ── 리스크 ───────────────────────────────────────────────────────────────
export interface RiskAlert {
  id: number
  user_id: number
  severity: 'info' | 'warning' | 'critical'
  rule: string
  message: string
  value_observed: number | null
  threshold: number | null
  resolved_at: string | null
  created_at: string | null
}

export interface RiskSnapshot {
  user_id: number
  total_value: number
  cash: number
  equity: number
  exposure_pct: number
  concentration_pct: number
  top_symbol: string
  daily_pnl_pct: number
  alerts: Array<{
    severity: string
    rule: string
    message: string
    value_observed: number | null
    threshold: number | null
  }>
}

export function useRiskAlerts(filter: { user_id?: number; severity?: string; resolved?: boolean } = {}) {
  const p = new URLSearchParams()
  if (filter.user_id !== undefined) p.set('user_id', String(filter.user_id))
  if (filter.severity) p.set('severity', filter.severity)
  if (filter.resolved !== undefined) p.set('resolved', String(filter.resolved))
  const qs = p.toString()
  return useQuery<RiskAlert[]>({
    queryKey: ['admin', 'risk', 'alerts', filter],
    queryFn: () => api.get(`/api/admin/risk/alerts${qs ? `?${qs}` : ''}`),
    refetchInterval: 5_000,
  })
}

export function useRiskSnapshot(userId?: number) {
  return useQuery<RiskSnapshot>({
    queryKey: ['admin', 'risk', 'snapshot', userId],
    queryFn: () => api.get(`/api/admin/risk/snapshot/${userId}`),
    enabled: userId !== undefined,
  })
}

export function useScanRisk() {
  const qc = useQueryClient()
  return useMutation<{ scanned: number; new_alerts: number }>({
    mutationFn: () => api.post('/api/admin/risk/scan'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'risk'] })
    },
  })
}

export function useResolveAlert() {
  const qc = useQueryClient()
  return useMutation<{ status: string; id?: number }, Error, number>({
    mutationFn: (id) => api.post(`/api/admin/risk/alerts/${id}/resolve`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'risk'] })
    },
  })
}

export function useRunDailyDigest() {
  return useMutation<{ sent: number; skipped: number; failed: number }>({
    mutationFn: () => api.post('/api/admin/reports/run-daily', {}),
  })
}
