// 알파시스템 통합 연결 설정 (Single Source of Truth)
// 기준값: FINQ_AI/INTEGRATION_CONFIG.md
//
// 모든 백엔드 호출은 반드시 이 모듈의 API_BASE를 import 하여 사용한다.
// 컴포넌트/페이지에서 URL을 하드코딩하지 말 것.
//
// Capacitor APK는 file:// 로 로드되므로 상대경로 fetch가 불가능하다.
// 따라서 항상 절대 URL(API_BASE)로 호출해야 한다.

// 프로덕션 기본값(fallback): 단일 백엔드 (Render)
const PROD_API_BASE = 'https://alpha-system-backend.onrender.com'
// 로컬 개발 전용
const DEV_API_BASE = 'http://localhost:8000'

// VITE_API_URL 이 주입되면 최우선. 없으면 DEV 여부로 분기.
export const API_BASE: string =
  (import.meta.env.VITE_API_URL as string | undefined) ||
  (import.meta.env.DEV ? DEV_API_BASE : PROD_API_BASE)

// 토큰 저장 키 (localStorage)
export const TOKEN_KEY = 'alpha_admin_access_token'
export const REFRESH_KEY = 'alpha_admin_refresh_token'
