// ─────────────────────────────────────────────────────────────────────────────
// 연결 통일 — Single Source of Truth (FINQ_AI/INTEGRATION_CONFIG.md)
// 모든 백엔드/브리지 URL은 이 모듈에서만 정의한다. 컴포넌트/훅은 여기서 import.
// ─────────────────────────────────────────────────────────────────────────────

// 기준값(fallback): 단일 백엔드 = 운영(AWS Lightsail · api.krai.co.kr).
// 로컬 개발(import.meta.env.DEV)일 때만 localhost.
// 죽은 URL(railway e49e, api.alphasystem.kr)은 전부 제거됨.
// ★이름이 «Render» 였다 — 값은 진작 AWS 다(2026-09-17). 이름이 사람을 속였다.
const PROD_API = 'https://api.krai.co.kr'
const PROD_WS    = 'wss://api.krai.co.kr'
const LOCAL_API  = 'http://localhost:8000'
const LOCAL_WS   = 'ws://localhost:8000'

const isDev = import.meta.env.DEV

// REST base — 예: `${API_BASE}/api/auth/login`
export const API_BASE: string =
  import.meta.env.VITE_API_URL || (isDev ? LOCAL_API : PROD_API)

// WebSocket base — 예: `${WS_BASE}/ws/realtime`
export const WS_BASE: string =
  import.meta.env.VITE_WS_URL || (isDev ? LOCAL_WS : PROD_WS)

// ── 키움 OCX 브리지 (데스크톱 로컬 연결 — 백엔드와 별개) ──────────────────────
// 브리지는 고객 PC의 로컬 OCX 서버이므로 기본값은 localhost 유지.
// 필요 시 VITE_BRIDGE_URL / VITE_BRIDGE_WS_URL 로 override.
export const BRIDGE_BASE: string =
  import.meta.env.VITE_BRIDGE_URL || 'http://localhost:5000'

export const BRIDGE_WS_BASE: string =
  import.meta.env.VITE_BRIDGE_WS_URL || 'ws://localhost:5001'
