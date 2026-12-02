import { app, BrowserWindow, ipcMain, shell, dialog, safeStorage } from 'electron'
import path from 'path'
import fs from 'fs'
import { spawn, execFile } from 'child_process'
import { isExternalWebUrl } from '../src/lib/externalOpen'

const isDev = process.env.NODE_ENV === 'development'

// ── v10.7 (2026-05-14) — 키움 OpenAPI+ 자동 가동 ────────────────────────────
// 사용자가 EXE 실행 시 자동으로:
//   1) C:\OpenAPI\khopenapi.ocx 존재 확인
//   2) 없으면 OneDrive 또는 ALPHA-LABEL 패키지에서 복사
//   3) regsvr32 (관리자 권한 UAC 자동 요청)
//   4) Bridge 서버 spawn (Python 3.10 32-bit + bridge_server.py)
//   5) localhost:5000 healthcheck 대기
//
// 결과: 사용자는 EXE 더블클릭만 → 모든 OCX/Bridge 가 자동 준비

const KIWOOM_STANDARD_PATH = 'C:\\OpenAPI'
const KIWOOM_OCX = path.join(KIWOOM_STANDARD_PATH, 'khopenapi.ocx')
const KIWOOM_OPSTARTER = path.join(KIWOOM_STANDARD_PATH, 'opstarter.exe')

// Bridge 위치 — 표준 또는 fallback
function detectBridgePath(): string {
  const candidates = [
    'C:\\AlphaSystem\\bridge_src\\bridge_server.py',
    path.join(app.getPath('exe'), '..', 'resources', 'bridge_server.py'),
  ]
  for (const p of candidates) if (fs.existsSync(p)) return p
  return candidates[0]
}

function detectPython32(): string | null {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python310-32', 'python.exe'),
    'C:\\Python310-32\\python.exe',
    'C:\\Python38-32\\python.exe',
  ]
  for (const p of candidates) if (fs.existsSync(p)) return p
  return null
}

// OneDrive / ALPHA-LABEL 의 KWApi 디렉토리 탐색
function findKWApiSource(): string | null {
  const home = process.env.USERPROFILE || 'C:\\Users\\Default'
  const candidates = [
    path.join(home, 'OneDrive', '바탕 화면', 'ALPHA-LABEL', 'KWApi'),
    path.join(home, 'Desktop', 'ALPHA-LABEL', 'KWApi'),
    'C:\\ALPHA-LABEL\\KWApi',
  ]
  for (const p of candidates) {
    if (fs.existsSync(path.join(p, 'khopenapi.ocx'))) return p
  }
  return null
}

// ── OCX 설치 1회성 플래그 (userData) ────────────────────────────────────────
// 최초 1회만 설치를 안내/수행하고, 이후 부팅에선 다시 묻지 않는다.
// 값: { handled: true, result: 'installed'|'present'|'declined'|'no-source' }
function ocxFlagPath(): string {
  try { return path.join(app.getPath('userData'), 'ocx_setup.json') } catch { return '' }
}
function readOcxFlag(): any {
  try { const p = ocxFlagPath(); if (p && fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8')) } catch {}
  return null
}
function writeOcxFlag(result: string) {
  try {
    const p = ocxFlagPath()
    if (p) fs.writeFileSync(p, JSON.stringify({ handled: true, result, at: Date.now() }, null, 2))
  } catch {}
}
// 조각 ㋙′ — 고객이 설정에서 '다시 설치' 를 고르면 '최초 1회' 기록을 지운다.
// 이것이 없으면 안내에서 [나중에] 를 한 번 누른 고객은 %APPDATA% 의 JSON 을 손으로
// 지우는 것 말고는 국내주식(영웅문 OCX) 연결을 되살릴 방법이 없었다.
function clearOcxFlag() {
  try { const p = ocxFlagPath(); if (p && fs.existsSync(p)) fs.unlinkSync(p) } catch {}
}

// OCX(키움 OpenAPI+) 가 이미 시스템에 있는지 — opstarter.exe 는 버전에 따라 없을 수
// 있어 khopenapi.ocx '또는' opstarter 하나만 있어도 설치된 것으로 본다(오탐 방지).
function isKiwoomPresent(): boolean {
  return fs.existsSync(KIWOOM_OCX) || fs.existsSync(KIWOOM_OPSTARTER)
}

async function ensureKiwoomInstalled(window: BrowserWindow): Promise<boolean> {
  if (process.platform !== 'win32') return false

  // 0) 이미 설치돼 있으면 즉시 성공 — 어떤 팝업도 띄우지 않는다(오탐 제거).
  if (isKiwoomPresent()) {
    if (!readOcxFlag()) writeOcxFlag('present')
    return true
  }

  // 1) 이전에 한 번 처리(설치/건너뜀)했으면 다시 묻지 않는다 — '최초 1회만'.
  const flag = readOcxFlag()
  if (flag && flag.handled) return false

  // 2) 최초 1회 — 설치 소스가 없으면 조용히 OpenAPI 모드로 진행(경고 팝업 없음).
  //    (국내주식 OCX 는 선택 기능. 미국주식/코인/KIS REST 는 OCX 불필요)
  const src = findKWApiSource()
  if (!src) {
    writeOcxFlag('no-source')
    return false
  }

  // 3) 최초 1회 — 소스가 있으면 '자동 설치' 한 번만 제안(간편). 취소하면 다시 안 묻는다.
  const consent = await dialog.showMessageBox(window, {
    type: 'question',
    title: '키움 OpenAPI+ 간편 설치 (최초 1회)',
    message: '국내주식(키움 OCX) 연결 모듈을 지금 한 번만 설치할까요?',
    detail:
      '미국주식·코인·KIS REST 는 이 설치 없이 바로 사용할 수 있습니다.\n' +
      '국내주식을 영웅문 OCX 방식으로 쓰실 때만 필요합니다.\n\n' +
      `소스: ${src}\n대상: ${KIWOOM_STANDARD_PATH}\n` +
      '설치 시 관리자 권한(UAC) 창이 한 번 표시됩니다.',
    buttons: ['지금 설치', '나중에'],
    defaultId: 0,
    cancelId: 1,
  })
  if (consent.response !== 0) {
    writeOcxFlag('declined')   // 다시 묻지 않음
    return false
  }

  // 1) 디렉토리 생성 + 복사
  try {
    if (!fs.existsSync(KIWOOM_STANDARD_PATH)) {
      fs.mkdirSync(KIWOOM_STANDARD_PATH, { recursive: true })
    }
    const files = fs.readdirSync(src)
    for (const f of files) {
      const s = path.join(src, f)
      const d = path.join(KIWOOM_STANDARD_PATH, f)
      const stat = fs.statSync(s)
      if (stat.isFile()) fs.copyFileSync(s, d)
    }
  } catch (e) {
    await dialog.showMessageBox(window, {
      type: 'error',
      title: '복사 실패',
      message: '파일 복사에 실패했습니다.',
      detail: String(e),
    })
    return false
  }

  // 2) regsvr32 등록 (UAC 자동 요청)
  await new Promise<void>((resolve) => {
    const ps = spawn('powershell.exe', [
      '-NoProfile', '-Command',
      `Start-Process -FilePath 'C:\\Windows\\SysWOW64\\regsvr32.exe' -ArgumentList '/s','${KIWOOM_OCX}' -Verb RunAs -Wait`,
    ], { windowsHide: true })
    ps.on('close', () => resolve())
    setTimeout(() => resolve(), 30_000) // 30초 timeout
  })

  const ok = isKiwoomPresent()
  writeOcxFlag(ok ? 'installed' : 'declined')  // 성공/실패 모두 기록 → 다시 안 물음
  return ok
}

let bridgeProcess: any = null

async function startBridge(): Promise<boolean> {
  if (process.platform !== 'win32') return false
  if (bridgeProcess && !bridgeProcess.killed) return true

  const python = detectPython32()
  const script = detectBridgePath()
  if (!python || !fs.existsSync(script)) {
    console.warn('[bridge] Python 32-bit 또는 bridge_server.py 미발견')
    return false
  }

  bridgeProcess = spawn(python, [script, '--ws'], {
    cwd: KIWOOM_STANDARD_PATH,
    windowsHide: false, // 콘솔 창 표시 — 로그인 창 띄움
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  bridgeProcess.stdout?.on('data', (d: Buffer) => console.log('[bridge]', d.toString().trim()))
  bridgeProcess.stderr?.on('data', (d: Buffer) => console.warn('[bridge stderr]', d.toString().trim()))
  bridgeProcess.on('exit', (code: number | null) => {
    console.log('[bridge] exit', code)
    bridgeProcess = null
  })

  // ★실제로 응답할 때까지 기다린다(Q-174, 2026-10-28)★ 종전에는 5초 sleep 뒤 무조건 true —
  //   파이썬이 즉시 죽어도(PyQt5·키움 모듈 없음) 부팅 토스트가 「응답 확인」이라 적었다(§178).
  //   `/health` 를 1초 간격·최대 20초 폴링하고, 프로세스가 먼저 죽으면 곧바로 false.
  return await waitBridgeHealthy(BRIDGE_HEALTH_URL, BRIDGE_HEALTH_WAIT_MS)
}

const BRIDGE_HEALTH_URL = 'http://localhost:5000/health'
const BRIDGE_HEALTH_WAIT_MS = 20_000

async function waitBridgeHealthy(url: string, waitMs: number): Promise<boolean> {
  const deadline = Date.now() + waitMs
  while (Date.now() < deadline) {
    if (!bridgeProcess) return false            // 이미 죽었다(exit 핸들러가 null 로 만든다)
    try {
      const ctl = new AbortController()
      const t = setTimeout(() => ctl.abort(), 1500)
      const r = await fetch(url, { signal: ctl.signal })
      clearTimeout(t)
      if (r.ok) return true
    } catch { /* 아직 안 떴다 — 다시 */ }
    await new Promise((r) => setTimeout(r, 1000))
  }
  return false
}

// v16 (2026-05-21) — boot 단계별 진행 상황 IPC 이벤트
// renderer 의 BootProgress 컴포넌트가 토스트로 표시
function bootSend(step: string, status: 'pending' | 'ok' | 'fail' | 'skip', message?: string) {
  mainWindow?.webContents.send('boot:progress', { step, status, message, at: Date.now() })
}

// 조각 ㋗ — 부팅 단계 실행부를 ready-to-show 밖으로 뺐다. 고객이 토스트의 [다시 시도] 를
// 누르면 같은 함수를 다시 부른다(아래 'boot:retry-step'). 겹쳐 도는 것만 막으면 된다:
// startBridge() 는 이미 살아 있는 프로세스를 보면 그대로 true 를 주므로(main.ts 위쪽)
// 두 번 불러도 Bridge 가 둘 뜨지 않는다.
let bootBusy = false

async function runBridgeStart(): Promise<void> {
  bootSend('bridge_start', 'pending', 'Bridge 서버 가동 중...')
  const ok = await startBridge()
  if (ok) {
    bootSend('bridge_start', 'ok', 'Bridge 서버 localhost:5000 응답 확인')
    mainWindow?.webContents.send('bridge:ready', { url: 'http://localhost:5000' })
  } else {
    bootSend('bridge_start', 'fail', 'Bridge 서버가 응답하지 않습니다 — 32비트 Python·PyQt5·키움 OpenAPI+ 설치와 bridge_server.py 위치를 확인해 주세요(국내주식 키움 주문만 영향, KIS·코인·모의는 서버 경로로 정상)')
  }
}

// v10.7 — 키움 OpenAPI+ 자동 가동 (Windows 만)
async function runKiwoomBoot(): Promise<void> {
  if (bootBusy) return
  bootBusy = true
  try {
    if (process.platform === 'win32' && mainWindow) {
      try {
        bootSend('ocx_check', 'pending', '키움 OCX 설치 확인 중...')
        const installed = await ensureKiwoomInstalled(mainWindow)
        if (installed) {
          bootSend('ocx_check', 'ok', '키움 OCX 등록 완료')
          await runBridgeStart()
        } else {
          bootSend('ocx_check', 'skip', 'OCX 미설치 — OpenAPI 모드로 진행')
        }
      } catch (e) {
        console.warn('[startup] 키움 자동 가동 실패:', e)
        bootSend('ocx_check', 'fail', String(e))
      }
    } else {
      // macOS / Linux — OCX 불가, OpenAPI 만
      bootSend('ocx_check', 'skip', `${process.platform} — OCX 미지원 (OpenAPI만 사용)`)
    }
  } finally {
    bootBusy = false
  }
}

function stopBridge() {
  if (bridgeProcess && !bridgeProcess.killed) {
    try { bridgeProcess.kill() } catch {}
    bridgeProcess = null
  }
}

// 자동 업데이트가 실패했을 때 고객에게 안내하는 다운로드 페이지.
// /downloads/ 디렉터리는 403(인덱스 없음)이라 download.php 로 보낸다.
const DOWNLOAD_PAGE_URL = 'https://alphakai.cafe24.com/download.php'

// 자동 업데이트 — electron-updater (운영 모드만)
// 로컬 dev 에서는 비활성화하여 가짜 업데이트 알림 방지.
async function setupAutoUpdater(window: BrowserWindow) {
  if (isDev) return
  try {
    const { autoUpdater } = await import('electron-updater')
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true

    const send = (payload: Record<string, unknown>) => {
      try { window.webContents.send('updater:event', payload) } catch { /* 창 파괴 등 */ }
    }

    // #40: 인앱 팝업으로 "신규 업데이트 있습니다" → 다운로드 진행률·예상시간 → "지금 재시작".
    autoUpdater.on('update-available', (info) => {
      send({ phase: 'available', version: info?.version })
    })
    autoUpdater.on('download-progress', (p) => {
      const bps = p?.bytesPerSecond || 0
      const total = p?.total || 0
      const transferred = p?.transferred || 0
      const eta = bps > 0 && total > 0 ? Math.max(0, Math.round((total - transferred) / bps)) : undefined
      send({
        phase: 'progress',
        percent: Math.round(p?.percent || 0),
        bytesPerSecond: bps,
        transferred, total, etaSeconds: eta,
      })
    })
    autoUpdater.on('update-downloaded', (info) => {
      // 네이티브 dialog 대신 인앱 팝업(렌더러)에서 '지금 재시작'을 받는다. 미설치 시 종료할 때 자동 적용.
      send({ phase: 'downloaded', version: info?.version })
    })
    autoUpdater.on('update-not-available', (info) => {
      // 렌더러가 '다시 시도' 를 눌렀을 때 아무 응답도 없으면 계속 확인 중처럼 보인다.
      send({ phase: 'none', version: info?.version, currentVersion: app.getVersion() })
    })
    autoUpdater.on('error', (err) => {
      console.warn('[updater] error', err?.message)
      // 실패를 렌더러가 화면에 띄운다 — 사유 그대로 + 직접 내려받을 곳.
      send({
        phase: 'error',
        message: err?.message,
        currentVersion: app.getVersion(),
        downloadUrl: DOWNLOAD_PAGE_URL,
      })
    })
    // 렌더러 '지금 재시작' → 설치.
    ipcMain.on('updater:install', () => {
      try { autoUpdater.quitAndInstall() } catch (e) { console.warn('[updater] install fail', (e as Error)?.message) }
    })
    // 렌더러 '다시 시도' → 즉시 재확인. 실패하면 위 error 핸들러가 다시 사유를 보낸다.
    ipcMain.removeAllListeners('updater:retry')
    ipcMain.on('updater:retry', () => {
      autoUpdater.checkForUpdates().catch((e) => console.warn('[updater] retry fail', (e as Error)?.message))
    })
    // 시작 5초 후 한 번 + 10분마다 + 창으로 돌아올 때(5분에 한 번까지) 확인.
    // ★왜 (2026-11-14)★ 30분 주기뿐이라 오래 켜 둔 앱은 배포 직후 최대 30분을 몰랐다
    //   (실측: 15:30 에 켠 앱, 18:41 업로드 → 다음 확인 19:00). latest.yml 은 345바이트라
    //   자주 물어도 부담이 없고, 실제 내려받기는 새 버전이 있을 때 한 번뿐이다.
    let lastCheck = 0
    const check = () => {
      lastCheck = Date.now()
      autoUpdater.checkForUpdatesAndNotify().catch(() => {})
    }
    setTimeout(check, 5000)
    setInterval(check, 10 * 60 * 1000)
    window.on('focus', () => { if (Date.now() - lastCheck > 5 * 60 * 1000) check() })
  } catch (e) {
    console.debug('[updater] not available', (e as Error)?.message)
  }
}

let mainWindow: BrowserWindow | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: '#0F172A',
    titleBarStyle: 'hidden',
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, '../public/icon.ico'),
    show: false,
  })

  // 바깥 링크는 «앱 안»이 아니라 고객이 평소 쓰는 브라우저에서 열린다.
  //   ★2026-09-16 실측★ 메인 창에는 이 규칙이 없었다. 핸들러가 없으면 Electron 은
  //   `target="_blank"`·`window.open` 을 **앱 안의 새 BrowserWindow** 로 연다
  //   (`electron.d.ts` `did-create-window` — 보안 webPreferences 는 부모에게서 물려받는다).
  //   이 창은 `frame: false` 라 그렇게 열린 창에는 **주소창도 뒤로가기도 없고**,
  //   브라우저에 저장된 로그인도 없다. 그런데 앱이 그 길로 내보내던 자리가 셋 있었다 —
  //   증권사 「발급 페이지 열기」(`BrokerPicker`)와 네이버 금융·뉴스 링크 둘(`FinancePanel`).
  //   키움·한투 포털은 **로그인해야** 앱키를 받는 곳이라 이것이 고객을 막았다.
  //   소셜 로그인 창에는 이미 같은 규칙이 걸려 있다(아래 `authWin`).
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalWebUrl(url)) {
      try { shell.openExternal(url) } catch { /* noop */ }
    }
    return { action: 'deny' }
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.once('ready-to-show', async () => {
    mainWindow?.show()
    if (mainWindow) setupAutoUpdater(mainWindow)

    await runKiwoomBoot()
    bootSend('boot_complete', 'ok', '부팅 완료 — 인스턴스 자동 시작 대기')
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  stopBridge()
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  stopBridge()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

// Window controls
// 조각 ㋗ — 부팅 토스트의 실패한 단계를 고객이 직접 다시 부른다(렌더러 → main).
// 렌더러가 올리는 단계(hydrate·auto_start)는 `lib/bootStepRetry` 안에서 끝나지만,
// OCX·Bridge 는 main 만 할 수 있어 되돌아오는 채널이 필요했다. 그 둘은 국내주식 주문이
// 나가는 경로라, 여기서 죽으면 지금까지는 앱을 껐다 켜는 것 말고 길이 없었다.
// ★다시 부르는 것뿐이다★ 주문 배선(_LIVE_ORDER_ENABLED 계열)은 건드리지 않는다.
ipcMain.on('boot:retry-step', async (_e, step: string) => {
  if (!mainWindow) return
  // 이미 도는 중이면 무시한다 — 겹쳐 부르면 OCX 설치 창이 둘 뜬다.
  if (bootBusy) return
  if (step === 'ocx_check') {
    // OCX 가 성공하면 그 뒤로 Bridge 까지 이어져야 하므로 단계 전체를 다시 탄다.
    await runKiwoomBoot()
    return
  }
  if (step === 'bridge_start') {
    if (process.platform !== 'win32') return
    bootBusy = true
    try {
      await runBridgeStart()
    } finally {
      bootBusy = false
    }
  }
})

// 조각 ㋙′ — 키움 OpenAPI+ 설치를 설정 화면에서 다시 부른다.
// `ensureKiwoomInstalled()` 는 '최초 1회' 라 [나중에] 를 누르면 declined 가 박히고 다시
// 묻지 않는다. 부팅 토스트는 그 갈래를 skip 으로 올리므로(실패가 아니다) 버튼이 안 그려진다
// — 되돌리는 자리는 설정이다. 여기서도 '다시 부르는 것' 뿐이고 주문 배선은 건드리지 않는다.
ipcMain.handle('ocx:status', () => ({
  supported: process.platform === 'win32',
  present: process.platform === 'win32' ? isKiwoomPresent() : false,
  flag: (readOcxFlag()?.result as string | undefined) ?? null,
}))

ipcMain.handle('ocx:setup-again', async () => {
  if (process.platform !== 'win32') return { ok: false, result: 'unsupported' }
  if (!mainWindow) return { ok: false, result: 'no-window' }
  // 부팅 절차가 도는 중이면 겹쳐 부르지 않는다 — OCX 설치 창(UAC)이 둘 뜬다.
  if (bootBusy) return { ok: false, result: 'busy' }
  clearOcxFlag()
  // 설치가 되면 Bridge 까지 이어져야 국내주식이 실제로 붙는다 — 단계 전체를 다시 탄다.
  await runKiwoomBoot()
  const present = isKiwoomPresent()
  return { ok: present, result: present ? 'installed' : ((readOcxFlag()?.result as string | undefined) ?? 'failed') }
})

ipcMain.on('window:minimize', () => mainWindow?.minimize())
ipcMain.on('window:maximize', () => {
  if (mainWindow?.isMaximized()) mainWindow.unmaximize()
  else mainWindow?.maximize()
})
ipcMain.on('window:close', () => mainWindow?.close())

// External links
// ★보안감사 발견 — URL 검증 없이 shell.openExternal(§4 체크리스트 CWE-20, 2026-11-02)★
// 지금 부르는 자리는 전부 하드코딩 https URL이라 당장 악용 경로는 없었지만, 검증 없이
// 둬서는 렌더러가 임의 스킴(file://, 커스텀 프로토콜 등)을 이 통로로 열 수 있었다.
// 같은 저장소에 이미 있는 검증 함수(`src/lib/externalOpen.ts`)를 그대로 쓴다 —
// `setWindowOpenHandler`가 쓰는 것과 같은 기준(http/https만 허용).
ipcMain.on('open-external', (_e, url: string) => {
  if (!isExternalWebUrl(url)) {
    console.warn('[open-external] blocked non-http(s) URL:', url)
    return
  }
  shell.openExternal(url)
})

// ── 계좌비밀번호 로컬 암호화 — OS 키링(DPAPI/Keychain) 기반 ─────────────────────
// ★보안감사 발견(2026-11-02)★ 종전 렌더러 쪽 `simpleEncrypt`는 주석엔 "AES-GCM via
// Web Crypto API"라 적혀 있었지만 실제로는 소스에 박힌 고정 키로 XOR 난독화만 하고
// base64 로 쌌을 뿐이다 — 그 키가 번들에 그대로 있어 역산 가능, 사실상 평문 저장과
// 동급이었다(읽는 코드는 0곳이라 당장 악용 경로는 없었음 — `lib/accountPwdScope.ts`).
// 여기서는 Electron `safeStorage`(Windows DPAPI 사용자 계정 바인딩, macOS Keychain)로
// 바꾼다 — 키가 코드에 없고 OS 가 사용자 로그인 계정에 묶어 암호화한다. 실패 시
// 가짜로 "암호화했다"고 답하지 않는다(§178) — 렌더러가 저장을 건너뛴다.
ipcMain.handle('secure:encrypt', (_e, plainText: string) => {
  if (typeof plainText !== 'string' || !plainText) return { ok: false, reason: 'empty' }
  if (!safeStorage.isEncryptionAvailable()) return { ok: false, reason: 'unavailable' }
  try {
    return { ok: true, data: safeStorage.encryptString(plainText).toString('base64') }
  } catch (e) {
    console.warn('[secure:encrypt] failed', (e as Error)?.message)
    return { ok: false, reason: 'error' }
  }
})

ipcMain.handle('secure:decrypt', (_e, base64Cipher: string) => {
  if (typeof base64Cipher !== 'string' || !base64Cipher) return { ok: false, reason: 'empty' }
  if (!safeStorage.isEncryptionAvailable()) return { ok: false, reason: 'unavailable' }
  try {
    const buf = Buffer.from(base64Cipher, 'base64')
    return { ok: true, data: safeStorage.decryptString(buf) }
  } catch (e) {
    console.warn('[secure:decrypt] failed', (e as Error)?.message)
    return { ok: false, reason: 'error' }
  }
})

// 지금 실행 중인 버전 — 타이틀바가 진짜 버전을 말하게 한다.
// (하드코딩된 문자열을 띄우면 CS 에서 고객이 엉뚱한 버전을 불러 준다.)
// isDev 에서는 자동 업데이트가 꺼져 있으므로 그 사실도 함께 알린다 — 렌더러가
// '확인 중' 에 갇히지 않도록.
ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  downloadUrl: DOWNLOAD_PAGE_URL,
  updaterEnabled: !isDev,
}))

// ── 소셜 로그인 OAuth (카카오 · 네이버 · 구글) ────────────────────────────────
// 백엔드가 OAuth 완료 후 FRONTEND_CALLBACK_URL#access_token=..&refresh_token=..&user_id=..
// 로 302 리다이렉트한다. 그 리다이렉트를 OAuth 전용 BrowserWindow 에서 가로채
// 프래그먼트의 토큰을 추출한다.  ★클라이언트 시크릿은 백엔드(.env/Render)에만
// 존재하고 데스크톱엔 담기지 않는다 — 데스크톱은 백엔드 시작 URL 을 열 뿐.★
const SOCIAL_BACKEND_URL =
  process.env.VITE_API_URL ||
  (isDev ? 'http://localhost:8000' : 'https://api.krai.co.kr')

// 구글은 임베디드 webview 를 차단(disallowed_useragent)하므로 표준 데스크톱
// Chrome UA 로 로드해 정책을 통과시킨다. 카카오/네이버도 정상 동작.
const SOCIAL_DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'

ipcMain.handle('social:login', async (_e, provider: string) => {
  const allowed = ['kakao', 'naver', 'google']
  if (!allowed.includes(provider)) return { ok: false, error: 'invalid_provider' }

  return await new Promise((resolve) => {
    const authWin = new BrowserWindow({
      parent: mainWindow ?? undefined,
      modal: true,
      width: 480,
      height: 720,
      title: '소셜 로그인',
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: { nodeIntegration: false, contextIsolation: true },
    })

    // ★실측(2026-11-02) — 첫 요청만 위장되고 리다이렉트부터 풀렸다★
    //   `loadURL(url, { userAgent })` 의 `userAgent` 옵션은 **그 한 번의 요청에만**
    //   적용된다(Electron 의 잘 알려진 함정) — 서버가 카카오/네이버/구글 로그인
    //   페이지로 돌려보내는 **리다이렉트부터는 Electron 의 진짜 UA**(실측: 다른
    //   Chrome 버전)로 나갔다. 그래서 "표준 데스크톱 Chrome UA 로 임베디드 webview
    //   차단을 통과시킨다"던 원래 의도가 아래 `loadURL` 호출의 첫 요청에만
    //   적용되고, 그 뒤 로그인 완료 후 콜백에 code/state 가 안 실려 오는
    //   현상(세 제공자 전부 "소셜 로그인을 진행할 수 없습니다")으로 이어졌다.
    //   `webContents.setUserAgent()`는 이 창의 **전체 수명 동안** 모든 요청에
    //   적용된다 — 리다이렉트를 포함한 전체 흐름이 같은 UA 로 나간다.
    authWin.webContents.setUserAgent(SOCIAL_DESKTOP_UA)

    let settled = false
    const finish = (result: unknown) => {
      if (settled) return
      settled = true
      try { if (!authWin.isDestroyed()) authWin.close() } catch { /* noop */ }
      resolve(result)
    }

    // 토큰(access_token=) 또는 백엔드 오류(social_error=)가 실린 URL 이면
    // 프래그먼트(#)/쿼리(?)에서 추출해 처리.
    const capture = (url: string): boolean => {
      if (!url) return false
      if (!url.includes('access_token=') && !url.includes('social_error=')) return false
      const frag = url.split('#')[1] || url.split('?')[1] || ''
      const p = new URLSearchParams(frag)
      // 백엔드 오류 페이지가 location.hash 로 실어 보낸 한국어 오류 메시지
      // (URLSearchParams 가 encodeURIComponent 를 디코딩해 준다)
      const socialError = p.get('social_error')
      if (socialError) {
        finish({ ok: false, error: socialError })
        return true
      }
      const access = p.get('access_token')
      if (!access) return false
      finish({
        ok: true,
        access_token: access,
        refresh_token: p.get('refresh_token') || '',
        user_id: p.get('user_id') || '',
      })
      return true
    }

    authWin.webContents.on('will-redirect', (ev, url) => { if (capture(url)) ev.preventDefault() })
    authWin.webContents.on('will-navigate', (ev, url) => { if (capture(url)) ev.preventDefault() })
    authWin.webContents.on('did-navigate', (_ev, url) => { capture(url) })
    // 백엔드 오류 페이지는 <script>location.hash='social_error=...'</script> 로
    // 해시만 바꾸는 '인페이지 네비게이션'이라 will-navigate/will-redirect 에
    // 잡히지 않는다 → did-navigate-in-page 로 감지해 창을 닫고 오류 반환.
    authWin.webContents.on('did-navigate-in-page', (_ev, url) => { capture(url) })
    // 팝업(target=_blank, 구글 '다른 계정', 약관/도움말 링크) 제어:
    //  - 토큰이 실린 콜백이면 그 URL 에서 캡처(팝업 경유 흐름 이탈 방지)
    //  - 그 외 새창 요청은 전부 거부(무제한 창 열림·피싱 창 차단). 필요한 링크는
    //    기본 브라우저로 연다.
    authWin.webContents.setWindowOpenHandler(({ url }) => {
      if (capture(url)) return { action: 'deny' }
      try { shell.openExternal(url) } catch { /* noop */ }
      return { action: 'deny' }
    })
    authWin.on('closed', () => finish({ ok: false, error: 'cancelled' }))

    // UA는 위 setUserAgent()가 이 창의 전체 수명 동안 이미 맡고 있다 — 여기서
    // loadURL 의 per-call 옵션으로 또 주면 두 군데가 같은 값을 들고 있는 꼴이라
    // 한쪽만 바뀌는 날 둘이 어긋난다(새 어휘 0개 — 값은 하나, 적용 자리도 하나).
    authWin
      .loadURL(`${SOCIAL_BACKEND_URL}/api/auth/${provider}`)
      .catch((err) => finish({ ok: false, error: String(err) }))
  })
})
