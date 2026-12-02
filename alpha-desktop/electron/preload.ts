import { contextBridge, ipcRenderer } from 'electron'

export interface BootProgressEvent {
  step: string
  status: 'pending' | 'ok' | 'fail' | 'skip'
  message?: string
  at: number
}

contextBridge.exposeInMainWorld('electronAPI', {
  // Window controls
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  // External links
  openExternal: (url: string) => ipcRenderer.send('open-external', url),
  // 소셜 로그인(카카오/네이버/구글) — 메인이 OAuth 창을 열고 토큰을 반환.
  socialLogin: (provider: 'kakao' | 'naver' | 'google') =>
    ipcRenderer.invoke('social:login', provider),
  // v16 — Boot progress events (main → renderer)
  onBootProgress: (cb: (event: BootProgressEvent) => void) => {
    const listener = (_: unknown, payload: BootProgressEvent) => cb(payload)
    ipcRenderer.on('boot:progress', listener)
    return () => ipcRenderer.removeListener('boot:progress', listener)
  },
  // v16 — Bridge ready (main → renderer)
  onBridgeReady: (cb: (info: { url: string }) => void) => {
    const listener = (_: unknown, info: { url: string }) => cb(info)
    ipcRenderer.on('bridge:ready', listener)
    return () => ipcRenderer.removeListener('bridge:ready', listener)
  },
  // 조각 ㋗ — 실패한 부팅 단계(키움 OCX · Bridge 서버)를 고객이 직접 다시 부른다.
  retryBootStep: (step: string) => ipcRenderer.send('boot:retry-step', step),
  // #40 — 자동 업데이트 이벤트(main → renderer): available / progress / downloaded / error.
  onUpdater: (cb: (event: UpdaterEvent) => void) => {
    const listener = (_: unknown, payload: UpdaterEvent) => cb(payload)
    ipcRenderer.on('updater:event', listener)
    return () => ipcRenderer.removeListener('updater:event', listener)
  },
  // #40 — 다운로드 완료된 업데이트를 지금 설치·재시작.
  installUpdate: () => ipcRenderer.send('updater:install'),
  // 업데이트가 실패했을 때 고객이 직접 다시 확인.
  retryUpdate: () => ipcRenderer.send('updater:retry'),
  // 지금 실행 중인 버전 · 직접 받는 곳 · 자동 업데이트 사용 여부.
  getAppInfo: () => ipcRenderer.invoke('app:info') as Promise<AppInfo>,
  // 조각 ㋙′ — 키움 OpenAPI+(국내주식 OCX) 설치 상태 조회 · 설정 화면에서 다시 설치.
  getOcxStatus: () => ipcRenderer.invoke('ocx:status') as Promise<OcxStatus>,
  setupOcxAgain: () => ipcRenderer.invoke('ocx:setup-again') as Promise<OcxSetupResult>,
  // 보안감사(2026-11-02) — 계좌비밀번호 로컬 저장을 OS 키링(safeStorage/DPAPI)으로.
  // 키는 메인 프로세스(OS)가 쥐고, 렌더러는 암호문(base64)만 주고받는다.
  secureEncrypt: (plainText: string) =>
    ipcRenderer.invoke('secure:encrypt', plainText) as Promise<SecureCryptoResult>,
  secureDecrypt: (base64Cipher: string) =>
    ipcRenderer.invoke('secure:decrypt', base64Cipher) as Promise<SecureCryptoResult>,
})

export interface SecureCryptoResult {
  ok: boolean
  /** `encrypt`: base64 암호문 · `decrypt`: 복원된 평문. ok=false 면 없다. */
  data?: string
  /** ok=false 일 때만: 'empty'(입력없음) | 'unavailable'(OS 키링 없음) | 'error'(암복호화 실패). */
  reason?: 'empty' | 'unavailable' | 'error'
}

export interface OcxStatus {
  /** OCX 를 쓸 수 있는 OS 인가(win32 만 참). */
  supported: boolean
  /** 시스템에 khopenapi.ocx / opstarter 가 실제로 있는가. */
  present: boolean
  /** 'installed' | 'present' | 'declined' | 'no-source' | null(아직 한 번도 안 물음) */
  flag: string | null
}

export interface OcxSetupResult {
  ok: boolean
  result: string
}

export interface AppInfo {
  /** package.json 의 실제 버전 (app.getVersion()). */
  version: string
  /** 자동 업데이트가 막혔을 때 직접 받을 페이지. */
  downloadUrl: string
  /** 개발 실행에서는 autoUpdater 자체가 꺼져 있다. */
  updaterEnabled: boolean
}

export interface UpdaterEvent {
  phase: 'available' | 'progress' | 'downloaded' | 'error' | 'none'
  version?: string
  percent?: number          // 0~100 (progress)
  bytesPerSecond?: number    // 다운로드 속도 (progress)
  transferred?: number
  total?: number
  etaSeconds?: number        // 예상 남은 시간(초) — 소요시간 안내용
  message?: string
  currentVersion?: string    // 지금 실행 중인 버전 (error/none) — CS 문의 때 쓴다
  downloadUrl?: string       // 자동 업데이트가 막혔을 때 직접 받을 페이지 (error)
}
