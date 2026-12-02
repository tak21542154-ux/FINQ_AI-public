/**
 * config.ts — 알파시스템 연결 설정 (Single Source of Truth)
 * ============================================================
 * 기준: FINQ_AI/INTEGRATION_CONFIG.md
 *
 * - 백엔드(REST/WS)와 브리지(키움 OCX, 고객 PC)는 완전히 별개다.
 * - 컴포넌트마다 URL을 하드코딩하지 말 것. 반드시 이 모듈에서 import.
 * - 기본값(fallback)은 Render 운영 URL. 로컬 개발은 import.meta.env.DEV 로 분기.
 * - 죽은 URL(Railway e49e / api.alphasystem.kr)은 여기에도, 어디에도 두지 않는다.
 */

const isDev = import.meta.env.DEV;

// ── 1. 백엔드 (단일 진실원) ────────────────────────────────────────────
// REST: 인증/전략/포트폴리오/리포트 등 모든 백엔드 API
// 우선순위: VITE_API_URL(빌드 주입) > 개발이면 localhost:8000 > Render 운영
export const API_BASE: string =
  (import.meta.env.VITE_API_URL as string) ||
  (isDev
    ? "http://localhost:8000"
    : "https://api.krai.co.kr");

// WS: 백엔드 브리지 중계 UI 채널(/ws/ui). API_BASE와 동일 호스트를 https↔wss 로 유도.
// 우선순위: VITE_WS_URL(빌드 주입) > API_BASE 파생 > Render 운영
function deriveWsBase(): string {
  const explicit = import.meta.env.VITE_WS_URL as string | undefined;
  if (explicit) return explicit;
  if (isDev) return "ws://localhost:8000";
  // API_BASE(https://...) → wss://...
  try {
    const u = new URL(API_BASE);
    const wsProto = u.protocol === "https:" ? "wss:" : "ws:";
    return `${wsProto}//${u.host}`;
  } catch {
    return "wss://api.krai.co.kr";
  }
}

export const WS_BASE: string = deriveWsBase();

// 백엔드 /ws/ui 전체 URL (useLiveData 백엔드 채널용)
export const BACKEND_WS_UI_URL: string = `${WS_BASE}/ws/ui`;

// ── 2. 브리지 (키움 OCX, 고객 PC — 백엔드와 별개!) ─────────────────────
// 브리지 REST (health/quote/orderbook/balance/order 등). 고정 localhost:5000.
// VITE_BRIDGE_URL 우선, 하위호환으로 VITE_BROKER_BRIDGE_URL 도 허용.
export const BRIDGE_URL: string =
  (import.meta.env.VITE_BRIDGE_URL as string) ||
  (import.meta.env.VITE_BROKER_BRIDGE_URL as string) ||
  "http://localhost:5000";

// 브리지 WS (실시간 시세 푸시). 고정 localhost:5001.
// VITE_BRIDGE_WS_URL 우선. (구버전이 VITE_WS_URL 을 브리지용으로 겸용하던 것 분리)
export const BRIDGE_WS_URL: string =
  (import.meta.env.VITE_BRIDGE_WS_URL as string) || "ws://localhost:5001";

export default {
  API_BASE,
  WS_BASE,
  BACKEND_WS_UI_URL,
  BRIDGE_URL,
  BRIDGE_WS_URL,
};
