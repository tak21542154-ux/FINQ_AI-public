import { create } from 'zustand'
import { API_BASE } from '../lib/config'

interface AuthUser {
  id: number
  username: string
  email: string
  is_admin: boolean
}

interface LoginResponse {
  access_token: string
  refresh_token?: string
  token_type?: string
  user_id?: number
  username?: string
  user?: AuthUser
}

interface AuthState {
  token: string | null
  user: AuthUser | null
  isAuthenticated: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
  hydrate: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  isAuthenticated: false,

  login: async (username, password) => {
    // 로그인은 api 래퍼(401→refresh→/login 리다이렉트)를 거치지 않고 직접 호출한다.
    // 잘못된 자격증명(401)을 사용자에게 명확히 표시하기 위함.
    let res: Response
    try {
      res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
    } catch {
      // 네트워크 오류 = 백엔드 미접속. 로그인 우회 없이 입장 차단.
      throw new Error('백엔드 연결 실패 — 서버에 접속할 수 없습니다. 잠시 후 다시 시도해 주세요.')
    }

    if (res.status === 401) {
      throw new Error('아이디 또는 비밀번호가 올바르지 않습니다.')
    }
    if (res.status === 429) {
      throw new Error('로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.')
    }
    if (res.status >= 500) {
      // 서버/DB 일시 장애 — 내부 오류 본문을 그대로 노출하지 않고 안내 메시지로 대체.
      throw new Error('서버에 일시적인 문제가 있어 로그인할 수 없습니다. 잠시 후 다시 시도해 주세요. (서버 점검·DB 연결 확인 중)')
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`로그인 실패 (${res.status}) ${body}`)
    }

    const data = (await res.json()) as LoginResponse
    if (!data.access_token) {
      throw new Error('로그인 응답에 토큰이 없습니다. 백엔드 버전을 확인해 주세요.')
    }
    if (!data.user) {
      throw new Error('로그인 응답에 사용자 정보가 없습니다. 백엔드 버전을 확인해 주세요.')
    }
    if (!data.user.is_admin) {
      // 일반 사용자는 어드민 콘솔 접근 차단
      throw new Error('관리자 권한이 없는 계정입니다.')
    }
    localStorage.setItem('alpha_token', data.access_token)
    if (data.refresh_token) localStorage.setItem('alpha_refresh_token', data.refresh_token)
    localStorage.setItem('alpha_user', JSON.stringify(data.user))
    set({ token: data.access_token, user: data.user, isAuthenticated: true })
  },

  logout: () => {
    localStorage.removeItem('alpha_token')
    localStorage.removeItem('alpha_refresh_token')
    localStorage.removeItem('alpha_user')
    set({ token: null, user: null, isAuthenticated: false })
    window.location.href = '/login'
  },

  hydrate: () => {
    const t = localStorage.getItem('alpha_token')
    const u = localStorage.getItem('alpha_user')
    if (!t || !u || u === 'undefined' || u === 'null') {
      // 이전 버그 잔재: user 객체 없이 토큰만 저장된 경우 정리
      localStorage.removeItem('alpha_token')
      localStorage.removeItem('alpha_refresh_token')
      localStorage.removeItem('alpha_user')
      return
    }
    try {
      const parsed = JSON.parse(u) as AuthUser
      if (!parsed?.is_admin) {
        localStorage.removeItem('alpha_token')
        localStorage.removeItem('alpha_refresh_token')
        localStorage.removeItem('alpha_user')
        return
      }
      set({ token: t, user: parsed, isAuthenticated: true })
    } catch {
      localStorage.removeItem('alpha_token')
      localStorage.removeItem('alpha_refresh_token')
      localStorage.removeItem('alpha_user')
    }
  },
}))
