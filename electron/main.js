/**
 * ALPHA System - Electron Main Process (All-in-One)
 * 한국AI투자센터 | 알파시스템 데스크톱 클라이언트
 *
 * Features:
 *   - Next.js 웹앱을 BrowserWindow로 로딩 (Render 백엔드)
 *   - 시스템 트레이 아이콘 (최소화 시 트레이로)
 *   - 내장 Python 32-bit로 bridge_server.py 자동 실행
 *   - 자동 업데이트 (electron-updater)
 *   - 설치 시 번들된 모든 의존성 사용 (추가 설치 불필요)
 */

const { app, BrowserWindow, Tray, Menu, dialog, shell, nativeImage, ipcMain } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const log = require('electron-log');
const bridgeLauncher = require('./bridge-launcher');

// ─── Constants ────────────────────────────────────────────────
const APP_NAME = 'ALPHA System';
// 단일 백엔드 (Render). 기준값: INTEGRATION_CONFIG.md
const DEFAULT_SERVER_URL = 'https://alpha-system-backend.onrender.com';
const BRIDGE_PORT = 5000;
const WS_PORT = 5001;
const isDev = !app.isPackaged;

// ─── Logging ──────────────────────────────────────────────────
log.transports.file.level = 'info';
log.transports.file.maxSize = 5 * 1024 * 1024; // 5MB
autoUpdater.logger = log;
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppRestart = true;

// ─── Global References ────────────────────────────────────────
let mainWindow = null;
let tray = null;
let bridgeProcess = null;
let isQuitting = false;
let appConfig = {};

// ─── Single Instance Lock ─────────────────────────────────────
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// ─── Config Management ────────────────────────────────────────
function getConfigPath() {
  if (isDev) {
    return path.join(__dirname, '..', 'build-resources', 'config', 'alpha.json');
  }
  return path.join(process.resourcesPath, 'config', 'alpha.json');
}

function loadConfig() {
  try {
    const configPath = getConfigPath();
    if (fs.existsSync(configPath)) {
      appConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      log.info('[Config] Loaded:', JSON.stringify(appConfig));
    } else {
      log.warn('[Config] Not found, using defaults');
      appConfig = {
        broker: 'kiwoom',
        bridge: { host: '127.0.0.1', port: 5000, ws_port: 5001, auto_start: true },
        server: { url: DEFAULT_SERVER_URL },
      };
    }
  } catch (err) {
    log.error('[Config] Load error:', err.message);
  }
  return appConfig;
}

function saveConfig() {
  try {
    const configPath = getConfigPath();
    const dir = path.dirname(configPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(appConfig, null, 2), 'utf-8');
    log.info('[Config] Saved');
  } catch (err) {
    log.error('[Config] Save error:', err.message);
  }
}

// ─── Path Helpers ─────────────────────────────────────────────
function getResourcePath(...segments) {
  if (isDev) {
    return path.join(__dirname, '..', 'build-resources', ...segments);
  }
  return path.join(process.resourcesPath, ...segments);
}

function getIconPath() {
  const iconName = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  if (isDev) return path.join(__dirname, 'assets', iconName);
  return path.join(process.resourcesPath, 'assets', iconName);
}

function getTrayIconPath() {
  if (isDev) return path.join(__dirname, 'assets', 'tray-icon.png');
  return path.join(process.resourcesPath, 'assets', 'tray-icon.png');
}

// ─── Embedded Python Path ─────────────────────────────────────
function getEmbeddedPythonPath() {
  // Installed: <installDir>/python-embed/python.exe
  const candidates = [
    getResourcePath('python-embed', 'python.exe'),
    path.join(app.getPath('exe'), '..', 'python-embed', 'python.exe'),
    // Dev fallback: system python
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      log.info(`[Python] Found: ${p}`);
      return p;
    }
  }

  // Fallback: system python (dev only)
  if (isDev) {
    log.warn('[Python] Using system python (dev mode)');
    return process.platform === 'win32' ? 'python' : 'python3';
  }

  log.error('[Python] Embedded python not found!');
  return null;
}

// ─── Bridge Server Management ─────────────────────────────────
function findBridgeServer() {
  const candidates = [
    getResourcePath('bridge', 'bridge_server.py'),
    path.join(__dirname, '..', 'broker_bridge', 'bridge_server.py'),
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function startBridgeServer() {
  if (bridgeProcess) {
    log.info('[Bridge] Already running');
    return;
  }

  const bridgePath = findBridgeServer();
  if (!bridgePath) {
    log.warn('[Bridge] bridge_server.py not found — skipping');
    return;
  }

  const pythonPath = getEmbeddedPythonPath();
  if (!pythonPath) {
    log.error('[Bridge] Python not found — cannot start bridge');
    return;
  }

  log.info(`[Bridge] Starting: ${pythonPath} ${bridgePath}`);

  const bridgeDir = path.dirname(bridgePath);

  bridgeProcess = spawn(pythonPath, [bridgePath, '--ws'], {
    cwd: bridgeDir,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: {
      ...process.env,
      // Ensure embedded Python finds its packages
      PYTHONPATH: path.join(path.dirname(pythonPath), 'Lib', 'site-packages'),
      PYTHONHOME: path.dirname(pythonPath),
    },
  });

  bridgeProcess.stdout?.on('data', (data) => {
    const msg = data.toString().trim();
    log.info(`[Bridge] ${msg}`);
    // Forward bridge status to renderer
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('bridge-log', msg);
    }
  });

  bridgeProcess.stderr?.on('data', (data) => {
    log.warn(`[Bridge stderr] ${data.toString().trim()}`);
  });

  bridgeProcess.on('error', (err) => {
    log.error(`[Bridge] Failed to start: ${err.message}`);
    bridgeProcess = null;

    // Notify user
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('bridge-error', err.message);
    }
  });

  bridgeProcess.on('exit', (code, signal) => {
    log.info(`[Bridge] Exited (code=${code}, signal=${signal})`);
    const wasRunning = bridgeProcess !== null;
    bridgeProcess = null;

    // Auto-restart if unexpected exit (not during shutdown)
    if (wasRunning && !isQuitting && code !== 0) {
      log.info('[Bridge] Unexpected exit — restarting in 5s...');
      setTimeout(startBridgeServer, 5000);
    }
  });
}

function stopBridgeServer() {
  if (bridgeProcess) {
    log.info('[Bridge] Stopping...');
    if (process.platform === 'win32') {
      try {
        // Kill entire process tree on Windows
        execSync(`taskkill /pid ${bridgeProcess.pid} /f /t`, { windowsHide: true });
      } catch (e) {
        bridgeProcess.kill('SIGTERM');
      }
    } else {
      bridgeProcess.kill('SIGTERM');
    }
    bridgeProcess = null;
  }
}

// ─── IPC Handlers ─────────────────────────────────────────────
function setupIPC() {
  ipcMain.handle('get-version', () => app.getVersion());

  ipcMain.handle('bridge-status', () => ({
    running: bridgeProcess !== null,
    pid: bridgeProcess?.pid || null,
    port: BRIDGE_PORT,
    wsPort: WS_PORT,
  }));

  ipcMain.handle('bridge-restart', () => {
    stopBridgeServer();
    setTimeout(startBridgeServer, 1000);
    return { ok: true };
  });

  ipcMain.handle('check-updates', () => {
    autoUpdater.checkForUpdatesAndNotify();
    return { ok: true };
  });

  ipcMain.handle('window-minimize', () => mainWindow?.minimize());
  ipcMain.handle('window-maximize', () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize();
    else mainWindow?.maximize();
  });
  ipcMain.handle('window-close', () => mainWindow?.close());

  ipcMain.handle('get-config', () => appConfig);
  ipcMain.handle('set-config', (_e, newConfig) => {
    appConfig = { ...appConfig, ...newConfig };
    saveConfig();
    return { ok: true };
  });
}

// ─── Main Window ──────────────────────────────────────────────
function createMainWindow() {
  const iconPath = getIconPath();
  const serverUrl = appConfig?.server?.url || DEFAULT_SERVER_URL;

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: APP_NAME,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#0a0a0f',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Load app from Railway
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadURL(serverUrl);
  }

  // Show when ready
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();

    // Inject desktop detection script
    mainWindow.webContents.executeJavaScript(`
      window.__ALPHA_DESKTOP__ = true;
      window.__ALPHA_VERSION__ = '${app.getVersion()}';
      console.log('[ALPHA] Desktop mode v${app.getVersion()}');
    `).catch(() => {});
  });

  // Minimize to tray
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
      if (tray) {
        tray.displayBalloon({
          iconType: 'info',
          title: APP_NAME,
          content: '시스템 트레이에서 실행 중입니다. 더블클릭으로 복원합니다.',
        });
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // External links → default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Offline fallback
  mainWindow.webContents.on('did-fail-load', (_e, errorCode, errorDesc) => {
    log.error(`[Window] Load failed: ${errorCode} ${errorDesc}`);
    mainWindow.loadFile(path.join(__dirname, 'offline.html'));
  });
}

// ─── System Tray ──────────────────────────────────────────────
function createTray() {
  const trayIconPath = getTrayIconPath();
  let trayIcon;

  if (fs.existsSync(trayIconPath)) {
    trayIcon = nativeImage.createFromPath(trayIconPath).resize({ width: 16, height: 16 });
  } else {
    trayIcon = nativeImage.createEmpty();
  }

  tray = new Tray(trayIcon);
  tray.setToolTip(`${APP_NAME} v${app.getVersion()} - 한국AI투자센터`);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: `📊 ALPHA 열기`,
      click: () => {
        if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
      },
    },
    { type: 'separator' },
    {
      label: '🔄 새로고침',
      click: () => { if (mainWindow) mainWindow.reload(); },
    },
    {
      label: '🌐 웹에서 열기',
      click: () => { shell.openExternal(appConfig?.server?.url || DEFAULT_SERVER_URL); },
    },
    { type: 'separator' },
    {
      label: `🔧 Bridge: ${bridgeProcess ? '실행 중' : '중지됨'}`,
      click: () => {
        const status = bridgeProcess ? '✅ 실행 중' : '❌ 중지됨';
        const pythonPath = getEmbeddedPythonPath();
        dialog.showMessageBox({
          type: 'info',
          title: 'Bridge Server 상태',
          message: `키움 브릿지 서버: ${status}`,
          detail: bridgeProcess
            ? `PID: ${bridgeProcess.pid}\nREST: localhost:${BRIDGE_PORT}\nWS: localhost:${WS_PORT}\nPython: ${pythonPath}`
            : '브릿지 서버가 실행되고 있지 않습니다.',
        });
      },
    },
    {
      label: '🔄 Bridge 재시작',
      click: () => {
        stopBridgeServer();
        setTimeout(startBridgeServer, 1000);
      },
    },
    { type: 'separator' },
    {
      label: '📂 로그 폴더 열기',
      click: () => {
        shell.openPath(path.dirname(log.transports.file.getFile().path));
      },
    },
    {
      label: `📋 v${app.getVersion()}`,
      click: () => {
        dialog.showMessageBox({
          type: 'info',
          title: APP_NAME,
          message: `${APP_NAME} v${app.getVersion()}`,
          detail: `한국AI투자센터\nhttps://alphakai.kr\n\nAI 기반 시스템 트레이딩\nBroker: ${appConfig.broker || 'kiwoom'}`,
        });
      },
    },
    {
      label: '🔍 업데이트 확인',
      click: () => { autoUpdater.checkForUpdatesAndNotify(); },
    },
    { type: 'separator' },
    {
      label: '❌ 종료',
      click: () => { isQuitting = true; app.quit(); },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
  });
}

// ─── Auto Updater ─────────────────────────────────────────────
function setupAutoUpdater() {
  autoUpdater.on('update-available', (info) => {
    log.info(`[Update] Available: v${info.version}`);
    if (mainWindow) mainWindow.webContents.send('update-available', info);
  });

  autoUpdater.on('update-downloaded', (info) => {
    log.info(`[Update] Downloaded: v${info.version}`);
    const response = dialog.showMessageBoxSync(mainWindow, {
      type: 'info',
      title: '업데이트 준비 완료',
      message: `ALPHA System v${info.version}`,
      detail: '새 버전이 준비되었습니다. 지금 재시작하여 업데이트할까요?',
      buttons: ['지금 재시작', '나중에'],
      defaultId: 0,
    });
    if (response === 0) {
      isQuitting = true;
      autoUpdater.quitAndInstall();
    }
  });

  autoUpdater.on('error', (err) => {
    log.error(`[Update] Error: ${err.message}`);
  });

  // Check every 4 hours
  setInterval(() => autoUpdater.checkForUpdatesAndNotify(), 4 * 60 * 60 * 1000);
}

// ─── App Lifecycle ────────────────────────────────────────────
app.whenReady().then(() => {
  log.info(`[App] Starting ${APP_NAME} v${app.getVersion()}`);
  log.info(`[App] Packaged: ${app.isPackaged}`);
  log.info(`[App] Resources: ${process.resourcesPath}`);

  // Load config
  loadConfig();

  // Setup IPC
  setupIPC();

  // Create UI
  createMainWindow();
  createTray();

  // Start bridge server (auto)
  if (appConfig?.bridge?.auto_start !== false) {
    // Delay bridge start slightly to ensure window is up
    setTimeout(startBridgeServer, 2000);
  }

  // Auto-update (production only)
  if (!isDev) {
    setupAutoUpdater();
    setTimeout(() => autoUpdater.checkForUpdatesAndNotify(), 10000);
  }
});

app.on('window-all-closed', () => {
  // Tray keeps running
});

app.on('activate', () => {
  if (mainWindow === null) createMainWindow();
  else mainWindow.show();
});

app.on('before-quit', () => {
  isQuitting = true;
  stopBridgeServer();
});
