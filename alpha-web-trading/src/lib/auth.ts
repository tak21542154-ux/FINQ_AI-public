/**
 * auth.ts — 알파시스템 인증 유틸리티
 * JWT 토큰 로컬 저장/로드, 자동로그인, 로그아웃, 토큰 갱신
 */

import { API_BASE } from "./config";

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  username: string;
  expiresAt: number; // unix ms
}

const ACCESS_KEY = "alpha_access_token";
const REFRESH_KEY = "alpha_refresh_token";
const USERNAME_KEY = "alpha_username";
const EXPIRES_KEY = "alpha_expires_at";
const SAVE_ID_KEY = "alpha_saved_id";
const AUTO_LOGIN_KEY = "alpha_auto_login";

// ─── 저장 ─────────────────────────────────────────────────────────────
export function saveTokens(tokens: AuthTokens, publicPC = false) {
  // 공용 PC: sessionStorage만 (탭 닫으면 삭제). 반대쪽 스토리지에 남은 이전
  // 사용자 토큰은 loadTokens()가 localStorage를 먼저 보므로 지우지 않으면
  // 재진입 경로가 된다 — 쓰지 않는 쪽을 항상 비운다.
  const primary = publicPC ? sessionStorage : localStorage;
  const secondary = publicPC ? localStorage : sessionStorage;

  primary.setItem(ACCESS_KEY, tokens.accessToken);
  primary.setItem(REFRESH_KEY, tokens.refreshToken);
  primary.setItem(USERNAME_KEY, tokens.username);
  primary.setItem(EXPIRES_KEY, String(tokens.expiresAt));

  secondary.removeItem(ACCESS_KEY);
  secondary.removeItem(REFRESH_KEY);
  secondary.removeItem(USERNAME_KEY);
  secondary.removeItem(EXPIRES_KEY);
}

export function loadTokens(): AuthTokens | null {
  const access =
    localStorage.getItem(ACCESS_KEY) ?? sessionStorage.getItem(ACCESS_KEY);
  const refresh =
    localStorage.getItem(REFRESH_KEY) ?? sessionStorage.getItem(REFRESH_KEY);
  const username =
    localStorage.getItem(USERNAME_KEY) ?? sessionStorage.getItem(USERNAME_KEY) ?? "";
  const expiresStr =
    localStorage.getItem(EXPIRES_KEY) ?? sessionStorage.getItem(EXPIRES_KEY) ?? "0";

  if (!access || !refresh) return null;
  return {
    accessToken: access,
    refreshToken: refresh,
    username,
    expiresAt: Number(expiresStr),
  };
}

export function clearTokens() {
  [localStorage, sessionStorage].forEach((s) => {
    s.removeItem(ACCESS_KEY);
    s.removeItem(REFRESH_KEY);
    s.removeItem(USERNAME_KEY);
    s.removeItem(EXPIRES_KEY);
  });
}

// ─── 아이디 저장 ──────────────────────────────────────────────────────
export function getSavedId(): string {
  return localStorage.getItem(SAVE_ID_KEY) ?? "";
}
export function saveId(id: string) {
  localStorage.setItem(SAVE_ID_KEY, id);
}
export function clearSavedId() {
  localStorage.removeItem(SAVE_ID_KEY);
}

export function isAutoLoginEnabled(): boolean {
  return localStorage.getItem(AUTO_LOGIN_KEY) === "true";
}
export function setAutoLogin(enabled: boolean) {
  localStorage.setItem(AUTO_LOGIN_KEY, String(enabled));
}

// ─── 토큰 유효성 ─────────────────────────────────────────────────────
export function isTokenValid(tokens: AuthTokens | null): boolean {
  if (!tokens) return false;
  // 5분 여유 두고 체크
  return tokens.expiresAt > Date.now() + 5 * 60 * 1000;
}

// ─── API 로그인 ───────────────────────────────────────────────────────
// 계약: POST /api/auth/login {username, password}
//   → {access_token, refresh_token, token_type, user_id, username, user:{is_admin,...}}
// baseUrl 미지정 시 중앙 config(API_BASE) 사용. 로그인 우회 없음 — 실패 시 throw.
export async function loginApi(
  username: string,
  password: string,
  baseUrl: string = API_BASE
): Promise<AuthTokens> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
  } catch {
    // 네트워크 자체가 안 됨 = 백엔드 미접속. 우회 없이 명시적 실패.
    throw new Error("백엔드 연결 실패 — 서버에 접속할 수 없습니다.");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403) {
      throw new Error(err.detail ?? "아이디 또는 비밀번호가 올바르지 않습니다.");
    }
    throw new Error(err.detail ?? `로그인 실패 (${res.status})`);
  }
  const data = await res.json();
  if (!data.access_token) {
    throw new Error("로그인 응답이 올바르지 않습니다.");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? "",
    username: data.username ?? username,
    // access_token 60분 만료 (백엔드 계약)
    expiresAt: Date.now() + 60 * 60 * 1000,
  };
}

// ─── 토큰 갱신 ────────────────────────────────────────────────────────
// POST /api/auth/refresh {refresh_token} → {access_token, refresh_token?, ...}
// 실패 시 null 반환 (호출 측에서 로그아웃 처리).
export async function refreshApi(
  refreshToken: string,
  baseUrl: string = API_BASE
): Promise<AuthTokens | null> {
  if (!refreshToken) return null;
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data || !data.access_token) return null;
  const existing = loadTokens();
  return {
    accessToken: data.access_token,
    // 백엔드가 새 refresh를 안 주면 기존 refresh 유지
    refreshToken: data.refresh_token ?? refreshToken,
    username: data.username ?? existing?.username ?? "",
    expiresAt: Date.now() + 60 * 60 * 1000,
  };
}

// ─── 인증 fetch (401 → refresh → 원요청 1회 재시도) ───────────────────
// 백엔드 인증 API 호출은 이 헬퍼를 통하면 자동으로 Bearer 부착 + 갱신 재시도된다.
// 갱신까지 실패하면 토큰을 지우고 원래 401 응답을 그대로 반환한다 (호출 측이 로그아웃 유도).
export async function authFetch(
  path: string,
  init: RequestInit = {},
  baseUrl: string = API_BASE
): Promise<Response> {
  const tokens = loadTokens();
  const url = path.startsWith("http") ? path : `${baseUrl}${path}`;

  const withAuth = (accessToken?: string): RequestInit => {
    const headers = new Headers(init.headers || {});
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    return { ...init, headers };
  };

  let res = await fetch(url, withAuth(tokens?.accessToken));
  if (res.status !== 401 || !tokens?.refreshToken) return res;

  // 401 → 토큰 갱신 시도
  const refreshed = await refreshApi(tokens.refreshToken, baseUrl);
  if (!refreshed) {
    clearTokens();
    return res; // 원래 401 반환 — 호출 측이 로그아웃 처리
  }
  // 기존 저장 방식(localStorage vs sessionStorage) 유지
  const wasSession = sessionStorage.getItem(ACCESS_KEY) !== null;
  saveTokens(refreshed, wasSession);

  // 원요청 1회 재시도
  res = await fetch(url, withAuth(refreshed.accessToken));
  return res;
}


