/**
 * Alpha System Admin — API Client
 * fetch 기반, JWT 자동 첨부, 401 시 refresh 후 1회 재시도
 */

import { API_BASE } from './config'

const BASE = API_BASE

function token(): string | null {
  return localStorage.getItem('alpha_token')
}

function refreshToken(): string | null {
  return localStorage.getItem('alpha_refresh_token')
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json', ...extra }
  const t = token()
  if (t) h['Authorization'] = `Bearer ${t}`
  return h
}

function clearSessionAndRedirect() {
  localStorage.removeItem('alpha_token')
  localStorage.removeItem('alpha_refresh_token')
  localStorage.removeItem('alpha_user')
  window.location.href = '/login'
}

/**
 * 요청 응답 대기 상한(ms).
 *
 * ★2026-08-15 실장애 사후조치★ `fetch` 는 기본 타임아웃이 없다. 서버가 TCP 는
 * 받아주면서 응답을 한 바이트도 안 보내면 프로미스가 **영원히 끝나지 않고**
 * 화면이 통째로 멈춘다(데스크톱 앱에서 실제로 발생). 어드민도 같은 구조였다.
 */
export const API_TIMEOUT_MS = 20_000

async function timedFetch(input: string, init?: RequestInit): Promise<Response> {
  if (init?.signal) return fetch(input, init)
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), API_TIMEOUT_MS)
  try {
    return await fetch(input, { ...init, signal: ctl.signal })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error(`서버가 ${API_TIMEOUT_MS / 1000}초 안에 응답하지 않았습니다.`)
    }
    throw e
  } finally {
    clearTimeout(timer)
  }
}

// ── Refresh 동시성 제어 (여러 401이 동시에 나도 refresh 는 1회만) ──
let refreshPromise: Promise<string | null> | null = null

async function doRefresh(): Promise<string | null> {
  const rt = refreshToken()
  if (!rt) return null
  try {
    const res = await timedFetch(`${BASE}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: rt }),
    })
    if (!res.ok) return null
    const data = (await res.json()) as { access_token?: string; refresh_token?: string }
    if (!data.access_token) return null
    localStorage.setItem('alpha_token', data.access_token)
    if (data.refresh_token) localStorage.setItem('alpha_refresh_token', data.refresh_token)
    return data.access_token
  } catch {
    return null
  }
}

async function ensureRefreshed(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = doRefresh().finally(() => {
      refreshPromise = null
    })
  }
  return refreshPromise
}

/**
 * fetch 래퍼: 401 이면 /api/auth/refresh 로 access 재발급 후 원요청 1회 재시도.
 * 갱신 실패 시에만 세션 정리 + /login 리다이렉트.
 */
async function request<T>(input: string, init: RequestInit, retry = true): Promise<T> {
  const res = await timedFetch(input, init)

  if (res.status === 401 && retry) {
    const newToken = await ensureRefreshed()
    if (newToken) {
      const retryInit: RequestInit = {
        ...init,
        headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${newToken}` },
      }
      return request<T>(input, retryInit, false)
    }
    clearSessionAndRedirect()
    throw new Error('Unauthorized')
  }

  if (res.status === 401) {
    clearSessionAndRedirect()
    throw new Error('Unauthorized')
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`API ${res.status}: ${body}`)
  }
  return res.json()
}

export async function get<T = any>(path: string, params?: Record<string, any>): Promise<T> {
  const url = new URL(path, BASE)
  if (params) Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v))
  })
  return request<T>(url.toString(), { headers: headers() })
}

export async function post<T = any>(path: string, body?: any): Promise<T> {
  return request<T>(`${BASE}${path}`, {
    method: 'POST',
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
  })
}

export async function put<T = any>(path: string, body?: any): Promise<T> {
  return request<T>(`${BASE}${path}`, {
    method: 'PUT',
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
  })
}

export async function patch<T = any>(path: string, body?: any): Promise<T> {
  return request<T>(`${BASE}${path}`, {
    method: 'PATCH',
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
  })
}

export async function del<T = any>(path: string): Promise<T> {
  return request<T>(`${BASE}${path}`, {
    method: 'DELETE',
    headers: headers(),
  })
}

export const api = { get, post, put, patch, del }
export default api
