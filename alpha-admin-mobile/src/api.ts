// 백엔드 어드민 API 클라이언트 (단일 백엔드 + JWT)
// URL 은 src/config.ts 의 API_BASE 만 사용한다. (하드코딩 금지)
import { API_BASE, TOKEN_KEY, REFRESH_KEY } from './config'

// ── 토큰 저장소 ─────────────────────────────────────────────
export function getAccessToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}
export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY)
}
export function setTokens(access: string, refresh?: string) {
  localStorage.setItem(TOKEN_KEY, access)
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh)
}
export function clearTokens() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(REFRESH_KEY)
}

interface ApiOptions {
  method?: string
  body?: unknown
  // 내부 재시도 가드 (refresh 후 1회만 재시도)
  _retried?: boolean
  // 인증 헤더 없이 호출 (로그인/리프레시 등)
  skipAuth?: boolean
}

/** 401 발생 시 refresh_token 으로 access 재발급. 성공 시 true. */
async function tryRefresh(): Promise<boolean> {
  const refresh = getRefreshToken()
  if (!refresh) return false
  try {
    const res = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }),
    })
    if (!res.ok) return false
    const data = (await res.json()) as { access_token: string; refresh_token?: string }
    if (!data.access_token) return false
    setTokens(data.access_token, data.refresh_token)
    return true
  } catch {
    return false
  }
}

async function request<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (!opts.skipAuth) {
    const token = getAccessToken()
    if (token) headers['Authorization'] = `Bearer ${token}`
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })

  // 401 → refresh 후 원요청 1회 재시도, 실패 시에만 로그아웃
  if (res.status === 401 && !opts.skipAuth && !opts._retried) {
    const refreshed = await tryRefresh()
    if (refreshed) {
      return request<T>(path, { ...opts, _retried: true })
    }
    clearTokens()
    throw new ApiError(401, '인증이 만료되었습니다. 다시 로그인하세요.')
  }

  if (!res.ok) {
    let detail = res.statusText
    try {
      const j = await res.json()
      detail = (j?.detail as string) || (j?.message as string) || detail
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, `API ${res.status}: ${detail}`)
  }
  // 204 No Content 대비
  if (res.status === 204) return undefined as T
  return res.json()
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
    this.name = 'ApiError'
  }
}

// ── 인증 ───────────────────────────────────────────────────
export interface LoginResponse {
  access_token: string
  refresh_token: string
  token_type: string
  user_id: string
  username: string
  user: { id?: string; username: string; email?: string; is_admin: boolean; [k: string]: unknown }
}

export async function login(username: string, password: string): Promise<LoginResponse> {
  const data = await request<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: { username, password },
    skipAuth: true,
  })
  setTokens(data.access_token, data.refresh_token)
  return data
}

// ── 어드민 API (/api/admin/*) ──────────────────────────────
export const adminApi = {
  getDashboard: () => request<DashboardData>('/api/admin/dashboard'),
  getCustomers: (params: string) =>
    request<CustomerList>(`/api/admin/customers${params ? `?${params}` : ''}`),
  getTrials: () => request<TrialList>('/api/admin/trials'),
  getLicenses: () => request<LicenseList>('/api/admin/licenses'),
  updateLicense: (id: string, data: unknown) =>
    request<void>(`/api/admin/license/${id}`, { method: 'PUT', body: data }),
  getRevenue: () => request<RevenueData>('/api/admin/revenue'),
  sendPush: (data: PushPayload) =>
    request<void>('/api/admin/push', { method: 'POST', body: data }),
}

// Types
export interface DashboardData {
  todaySignups: number
  trialRequests: number
  monthlyMrr: number
  activeCustomers: number
  signupTrend: { date: string; count: number }[]
  recentTrials: Trial[]
}

export interface Customer {
  id: string
  name: string
  phone: string
  grade: string
  broker: string
  expiresAt: string
  dDay: number
}

export interface CustomerList {
  customers: Customer[]
  total: number
  page: number
}

export interface License {
  id: string
  customerId: string
  customerName: string
  grade: string
  startDate: string
  endDate: string
  dDay: number
  status: string
}

export interface LicenseList {
  licenses: License[]
  total: number
}

export interface Trial {
  id: string
  name: string
  phone: string
  status: string
  createdAt: string
  memo: string
}

export interface TrialList {
  trials: Trial[]
  total: number
}

export interface RevenueData {
  mrr: number
  monthlyRevenue: { month: string; amount: number }[]
  gradeBreakdown: { grade: string; amount: number; ratio: number }[]
}

export interface PushPayload {
  type: 'telegram' | 'fcm'
  title: string
  message: string
  target: 'all' | 'grade' | 'individual'
  targetValue?: string
}
