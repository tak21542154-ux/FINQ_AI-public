// 어드민 인증 상태 (백엔드 JWT 기반)
// 로그인 우회 없음: access_token 이 있어야 인증된 것으로 본다.
import { getAccessToken, clearTokens } from './api'

const ADMIN_FLAG_KEY = 'alpha_admin_is_admin'

/** 로그인 성공 후 어드민 여부를 저장. */
export function setAdminFlag(isAdmin: boolean) {
  localStorage.setItem(ADMIN_FLAG_KEY, isAdmin ? '1' : '0')
}

export function isAdmin(): boolean {
  return localStorage.getItem(ADMIN_FLAG_KEY) === '1'
}

/** access 토큰이 존재하고 어드민 권한이 있을 때만 인증됨. */
export function isAuthenticated(): boolean {
  return !!getAccessToken() && isAdmin()
}

/** 로그아웃: 토큰(access+refresh)/어드민 플래그 전부 삭제. */
export function logout() {
  clearTokens() // access + refresh 삭제
  localStorage.removeItem(ADMIN_FLAG_KEY)
}
