/**
 * Alpha System - Bridge Launcher
 * Electron에서 bridge_server.exe 자동 실행/관리
 *
 * 사용법:
 *   const bridge = require('./bridge-launcher');
 *   await bridge.start();    // 앱 시작 시
 *   bridge.stop();           // 앱 종료 시
 *   bridge.restart();        // 재시작
 *   bridge.getStatus();      // 상태 확인
 */

const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');
const log = require('electron-log');

// ─── Configuration ────────────────────────────────────────────
const BRIDGE_EXE_NAME = 'AlphaSystemBridge.exe';
const BRIDGE_PORT = 5000;
const WS_PORT = 5001;
const HEALTH_CHECK_INTERVAL = 30000;   // 30초마다 헬스체크
const STARTUP_TIMEOUT = 30000;         // 시작 후 30초 대기
const RESTART_DELAY = 3000;            // 재시작 딜레이
const MAX_RESTART_ATTEMPTS = 3;        // 최대 재시작 횟수

// ─── State ────────────────────────────────────────────────────
let bridgeProcess = null;
let healthCheckTimer = null;
let restartAttempts = 0;
let isShuttingDown = false;
let lastHealthy = null;

/**
 * bridge_server.exe 경로 탐색
 * 우선순위:
 *   1. resources/bridge/AlphaSystemBridge.exe (패키지)
 *   2. broker_bridge/dist/AlphaSystemBridge.exe (개발)
 *   3. broker_bridge/bridge_server.py (개발 - Python)
 */
function findBridgePath() {
  const { app } = require('electron');
  const isPackaged = app.isPackaged;

  const candidates = [
    // 패키지 모드: resources/bridge/ 에 EXE 포함
    path.join(process.resourcesPath || '', 'bridge', BRIDGE_EXE_NAME),
    // 개발 모드: broker_bridge/dist/ 에서 빌드된 EXE
    path.join(__dirname, '..', 'broker_bridge', 'dist', BRIDGE_EXE_NAME),
    // 개발 모드: Python 스크립트 직접 실행
    path.join(__dirname, '..', 'broker_bridge', 'bridge_server.py'),
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      log.info(`[Bridge] Found: ${p}`);
      return p;
    }
  }

  log.warn('[Bridge] No bridge executable found');
  return null;
}

/**
 * 이미 실행 중인 bridge 프로세스 확인
 */
function isPortInUse(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/health`, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          resolve(json.ok === true);
        } catch {
          resolve(false);
        }
      });
    });
    req.on('error', () => resolve(false));
    req.setTimeout(3000, () => { req.destroy(); resolve(false); });
  });
}

/**
 * bridge 프로세스 시작
 */
async function start(options = {}) {
  const { enableWs = true } = options;

  if (isShuttingDown) return false;

  // 이미 실행 중인지 확인
  if (await isPortInUse(BRIDGE_PORT)) {
    log.info('[Bridge] Already running on port ' + BRIDGE_PORT);
    startHealthCheck();
    return true;
  }

  const bridgePath = findBridgePath();
  if (!bridgePath) {
    log.error('[Bridge] Cannot start — executable not found');
    return false;
  }

  log.info(`[Bridge] Starting: ${bridgePath}`);

  try {
    const isExe = bridgePath.endsWith('.exe');
    const isPy = bridgePath.endsWith('.py');

    let args = [];
    if (enableWs) {
      args.push('--ws', '--ws-port', String(WS_PORT));
    }

    if (isExe) {
      bridgeProcess = spawn(bridgePath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        detached: false,
      });
    } else if (isPy) {
      // 개발 모드: Python으로 실행
      const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
      bridgeProcess = spawn(pythonCmd, [bridgePath, ...args], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        detached: false,
      });
    }

    // 로깅
    bridgeProcess.stdout?.on('data', (chunk) => {
      const line = chunk.toString().trim();
      if (line) log.info(`[Bridge] ${line}`);
    });

    bridgeProcess.stderr?.on('data', (chunk) => {
      const line = chunk.toString().trim();
      if (line) log.warn(`[Bridge ERR] ${line}`);
    });

    bridgeProcess.on('error', (err) => {
      log.error(`[Bridge] Process error: ${err.message}`);
    });

    bridgeProcess.on('exit', (code, signal) => {
      log.info(`[Bridge] Exited: code=${code} signal=${signal}`);
      bridgeProcess = null;

      // 비정상 종료 시 자동 재시작
      if (!isShuttingDown && code !== 0 && restartAttempts < MAX_RESTART_ATTEMPTS) {
        restartAttempts++;
        log.info(`[Bridge] Auto-restart attempt ${restartAttempts}/${MAX_RESTART_ATTEMPTS}`);
        setTimeout(() => start(options), RESTART_DELAY);
      }
    });

    // 시작 대기
    const started = await waitForBridge(STARTUP_TIMEOUT);
    if (started) {
      restartAttempts = 0;
      lastHealthy = Date.now();
      startHealthCheck();
      log.info('[Bridge] ✅ Started successfully');
    } else {
      log.warn('[Bridge] ⚠️ Started but health check failed');
    }

    return started;

  } catch (err) {
    log.error(`[Bridge] Start failed: ${err.message}`);
    return false;
  }
}

/**
 * bridge 시작 대기
 */
function waitForBridge(timeout) {
  return new Promise((resolve) => {
    const startTime = Date.now();
    const check = async () => {
      if (Date.now() - startTime > timeout) {
        resolve(false);
        return;
      }
      if (await isPortInUse(BRIDGE_PORT)) {
        resolve(true);
        return;
      }
      setTimeout(check, 1000);
    };
    check();
  });
}

/**
 * bridge 프로세스 중지
 */
function stop() {
  isShuttingDown = true;
  stopHealthCheck();

  if (bridgeProcess) {
    log.info('[Bridge] Stopping...');
    try {
      if (process.platform === 'win32') {
        // Windows: taskkill로 프로세스 트리 전체 종료
        try {
          execSync(`taskkill /pid ${bridgeProcess.pid} /f /t`, {
            windowsHide: true,
            timeout: 5000,
          });
        } catch {
          bridgeProcess.kill('SIGTERM');
        }
      } else {
        bridgeProcess.kill('SIGTERM');
        // 3초 후 강제종료
        setTimeout(() => {
          if (bridgeProcess) bridgeProcess.kill('SIGKILL');
        }, 3000);
      }
    } catch (err) {
      log.warn(`[Bridge] Stop error: ${err.message}`);
    }
    bridgeProcess = null;
  }
}

/**
 * bridge 재시작
 */
async function restart(options = {}) {
  log.info('[Bridge] Restarting...');
  isShuttingDown = false;
  stop();
  isShuttingDown = false;
  restartAttempts = 0;
  await new Promise((r) => setTimeout(r, RESTART_DELAY));
  return start(options);
}

/**
 * 주기적 헬스체크
 */
function startHealthCheck() {
  stopHealthCheck();
  healthCheckTimer = setInterval(async () => {
    const healthy = await isPortInUse(BRIDGE_PORT);
    if (healthy) {
      lastHealthy = Date.now();
    } else if (!isShuttingDown && bridgeProcess) {
      log.warn('[Bridge] Health check failed — process alive but not responding');
    }
  }, HEALTH_CHECK_INTERVAL);
}

function stopHealthCheck() {
  if (healthCheckTimer) {
    clearInterval(healthCheckTimer);
    healthCheckTimer = null;
  }
}

/**
 * 현재 상태 조회
 */
function getStatus() {
  return {
    running: bridgeProcess !== null,
    pid: bridgeProcess?.pid || null,
    port: BRIDGE_PORT,
    wsPort: WS_PORT,
    lastHealthy,
    restartAttempts,
    isShuttingDown,
  };
}

// ─── Exports ──────────────────────────────────────────────────
module.exports = {
  start,
  stop,
  restart,
  getStatus,
  findBridgePath,
  isPortInUse,
  BRIDGE_PORT,
  WS_PORT,
};
