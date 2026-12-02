/**
 * Alpha System Admin — 중앙 연결 설정 (Single Source of Truth)
 *
 * 모든 백엔드 URL은 이 모듈에서만 정의한다. 컴포넌트/훅은 여기서 import 한다.
 * 기준값: INTEGRATION_CONFIG.md
 *   - REST base:   https://api.krai.co.kr
 *   - WS base:     wss://api.krai.co.kr
 *   - 로컬 개발:   http://localhost:8000 / ws://localhost:8000  (import.meta.env.DEV)
 *
 * 죽은 URL(전부 제거 대상): openclaw-workspace-production-e49e.up.railway.app (Railway 만료),
 *                           api.alphasystem.kr (미프로비저닝)
 */

// Render 프로덕션 (기본값/fallback)
const PROD_API = 'https://api.krai.co.kr'
const PROD_WS = 'wss://api.krai.co.kr'

// 로컬 개발 (import.meta.env.DEV 일 때만)
const DEV_API = 'http://localhost:8000'
const DEV_WS = 'ws://localhost:8000'

/** 백엔드 REST base. env(VITE_API_URL) > DEV분기 > Render fallback */
export const API_BASE: string =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? DEV_API : PROD_API)

/** 백엔드 WebSocket base. env(VITE_WS_URL) > DEV분기 > Render fallback */
export const WS_BASE: string =
  import.meta.env.VITE_WS_URL || (import.meta.env.DEV ? DEV_WS : PROD_WS)

/**
 * 키움 OCX 브리지 (고객 PC 로컬 프로세스) — 백엔드 WS와 완전히 별개.
 * 어드민이 로컬 브리지에 직접 붙는 개발/테스트 용도. 기본값은 로컬.
 * VITE_BRIDGE_URL / VITE_BRIDGE_WS_URL 로 오버라이드.
 */
export const BRIDGE_REST: string =
  import.meta.env.VITE_BRIDGE_URL || 'http://localhost:5000'
export const BRIDGE_WS: string =
  import.meta.env.VITE_BRIDGE_WS_URL || 'ws://localhost:5001'

/** 백엔드 WS 경로 헬퍼 — WS_BASE + path 를 안전하게 결합 */
export function wsUrl(path: string): string {
  const base = WS_BASE.replace(/\/+$/, '')
  const p = path.startsWith('/') ? path : `/${path}`
  return base + p
}
// deploy trigger 1783839321
