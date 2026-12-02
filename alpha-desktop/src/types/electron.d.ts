// ─────────────────────────────────────────────────────────────────────────────
// window.electronAPI 전역 타입 — preload.ts 가 노출하는 브릿지의 단일 정의처(SSOT).
// 이전엔 TitleBar.tsx 에 좁게 인라인 선언돼 있어 소셜로그인 등 확장 시 충돌.
// 여기에 모아두면 어느 컴포넌트든 window.electronAPI.* 를 타입 안전하게 사용.
// ─────────────────────────────────────────────────────────────────────────────

export interface SocialLoginResult {
  ok: boolean
  access_token?: string
  refresh_token?: string
  user_id?: string
  error?: string
}

export interface BootProgressEvent {
  step: string
  status: 'pending' | 'ok' | 'fail' | 'skip'
  message?: string
  at: number
}

// #40 자동 업데이트 이벤트 (main → renderer)
export interface UpdaterEvent {
  phase: 'available' | 'progress' | 'downloaded' | 'error' | 'none'
  version?: string
  percent?: number
  bytesPerSecond?: number
  transferred?: number
  total?: number
  etaSeconds?: number
  message?: string
  /** 지금 실행 중인 버전 (error/none) — CS 문의 때 쓴다. */
  currentVersion?: string
  /** 자동 업데이트가 막혔을 때 직접 받을 페이지 (error). */
  downloadUrl?: string
}

// 조각 ㋙′ — 키움 OpenAPI+(국내주식 OCX) 설치 상태. 설정 화면이 읽는다.
export interface OcxStatus {
  supported: boolean
  present: boolean
  flag: string | null
}

export interface OcxSetupResult {
  ok: boolean
  result: string
}

// 지금 실행 중인 앱 정보 (main → renderer, invoke)
export interface AppInfo {
  version: string
  downloadUrl: string
  updaterEnabled: boolean
}

// 보안감사(2026-11-02) — 계좌비밀번호 로컬 암호화를 OS 키링(safeStorage/DPAPI)으로.
export interface SecureCryptoResult {
  ok: boolean
  /** encrypt: base64 암호문 · decrypt: 복원된 평문. ok=false 면 없다. */
  data?: string
  reason?: 'empty' | 'unavailable' | 'error'
}

declare global {
  interface Window {
    electronAPI?: {
      minimize: () => void
      maximize: () => void
      close: () => void
      openExternal: (url: string) => void
      onBootProgress: (cb: (event: BootProgressEvent) => void) => () => void
      onBridgeReady: (cb: (info: { url: string }) => void) => () => void
      // 소셜 로그인(카카오/네이버/구글) — 메인 프로세스가 OAuth 창을 열고 토큰을 반환.
      // 클라이언트 시크릿은 백엔드에만 존재하며 데스크톱엔 절대 담기지 않는다.
      socialLogin: (provider: 'kakao' | 'naver' | 'google') => Promise<SocialLoginResult>
      // #40 자동 업데이트 — 이벤트 구독 + 지금 설치.
      onUpdater?: (cb: (event: UpdaterEvent) => void) => () => void
      installUpdate?: () => void
      // 고객이 직접 누르는 재확인. 구버전 main 과 섞일 수 있어 optional.
      retryUpdate?: () => void
      // 지금 실행 중인 버전 — 하드코딩 대신 main 이 답한다.
      getAppInfo?: () => Promise<AppInfo>
      // 조각 ㋙′ — 키움 OCX 설치 상태 조회 · 다시 설치. 구버전 main 과 섞일 수 있어 optional.
      getOcxStatus?: () => Promise<OcxStatus>
      setupOcxAgain?: () => Promise<OcxSetupResult>
      // 보안감사(2026-11-02) — 구버전 main 과 섞일 수 있어 optional.
      secureEncrypt?: (plainText: string) => Promise<SecureCryptoResult>
      secureDecrypt?: (base64Cipher: string) => Promise<SecureCryptoResult>
    }
  }
}

export {}
