// ─────────────────────────────────────────────────────────────────────────────
// 알파시스템 연결 설정 — SINGLE SOURCE OF TRUTH (모바일)
//   기준: FINQ_AI/INTEGRATION_CONFIG.md
//   REST base : https://api.krai.co.kr
//   WS   base : wss://api.krai.co.kr
//   로컬 개발 : http://localhost:8000 / ws://localhost:8000
//
// ⚠️ 죽은 URL (절대 사용 금지):
//   - openclaw-workspace-production-e49e.up.railway.app (Railway 만료)
//   - api.alphasystem.kr (미프로비저닝)
//
// URL 은 이 파일에서만 정의한다. 컴포넌트/스토어/서비스는 여기서 import 할 것.
// 값 우선순위:
//   1. EXPO_PUBLIC_API_URL / EXPO_PUBLIC_WS_URL (eas.json env 또는 .env)
//   2. __DEV__ (Metro 실행 시 로컬 백엔드)
//   3. 운영 기본값 (AWS Lightsail · api.krai.co.kr)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 운영 백엔드 — 값을 안 주면 쓰는 기준값.
 *
 * ★이름이 «Render» 였다 — 그 이름이 사람을 속였다★ (2026-09-17)
 *   값은 진작 `api.krai.co.kr`(AWS Lightsail)인데 상수 이름과 주석은
 *   「프로덕션 백엔드 (Render)」 그대로였다. 운영이 어디인지 알아보려고 이 파일을
 *   읽은 사람은 **Render 라고 읽는다** — 실제로 그렇게 잘못 적힌 기록이 있었고,
 *   그 때문에 「운영에 시세 키가 없다」는 낡은 진단이 몇 주 살아남았다.
 *   값이 바뀌면 이름도 바꾼다.
 */
export const PROD_API_BASE = 'https://api.krai.co.kr';
export const PROD_WS_BASE = 'wss://api.krai.co.kr';

/** 로컬 개발 백엔드 */
const LOCAL_API_BASE = 'http://localhost:8000';
const LOCAL_WS_BASE = 'ws://localhost:8000';

/** REST API base URL (경로 미포함) */
export const API_BASE: string =
  process.env.EXPO_PUBLIC_API_URL ||
  (__DEV__ ? LOCAL_API_BASE : PROD_API_BASE);

/** WebSocket 시세/체결 채널 full URL (/ws/realtime 포함) */
export const WS_URL: string =
  process.env.EXPO_PUBLIC_WS_URL ||
  `${__DEV__ ? LOCAL_WS_BASE : PROD_WS_BASE}/ws/realtime`;

export default { API_BASE, WS_URL, PROD_API_BASE, PROD_WS_BASE };
