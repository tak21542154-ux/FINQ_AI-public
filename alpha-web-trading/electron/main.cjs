const { app, BrowserWindow, Tray, Menu, nativeImage } = require("electron");
const path = require("path");
const { spawn } = require("child_process");
const fs = require("fs");

// ── 한글 경로 우회 ──────────────────────────────────
// Windows 한글 사용자명 경로 문제 방지
// 설치 경로: C:\AlphaSystem (NSIS perMachine)
// userData도 한글-free 경로로 강제 지정
const SAFE_DIR = "C:\\AlphaSystem";
if (process.platform === "win32") {
  const safeUserData = path.join(SAFE_DIR, "UserData");
  app.setPath("userData", safeUserData);
  app.setPath("temp", path.join(SAFE_DIR, "Temp"));
}

let mainWindow = null;
let tray = null;
let bridgeProcess = null;

// ── Bridge Server 자동 실행 ─────────────────────────
function startBridge() {
  const candidates = [
    // 설치 환경: extraResources → resources/bridge/
    path.join(process.resourcesPath || "", "bridge", "bridge_server.exe"),
    // 개발 환경
    path.join(__dirname, "..", "..", "bridge_server", "dist", "bridge_server.exe"),
  ];

  for (const exe of candidates) {
    if (fs.existsSync(exe)) {
      console.log("[Bridge] Starting:", exe);
      bridgeProcess = spawn(exe, ["--ws"], {
        detached: true,
        stdio: "ignore",
        cwd: path.dirname(exe),
      });
      bridgeProcess.unref();

      bridgeProcess.on("error", (err) => {
        console.error("[Bridge] Spawn error:", err.message);
      });
      bridgeProcess.on("exit", (code) => {
        console.log("[Bridge] Exited with code:", code);
        bridgeProcess = null;
      });
      return;
    }
  }
  console.warn("[Bridge] bridge_server.exe not found — manual start required");
}

function killBridge() {
  if (!bridgeProcess) return;
  try {
    // Windows: taskkill로 프로세스 트리 종료
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(bridgeProcess.pid), "/f", "/t"], {
        stdio: "ignore",
      });
    } else {
      bridgeProcess.kill();
    }
  } catch (e) {
    console.error("[Bridge] Kill error:", e.message);
  }
  bridgeProcess = null;
}

// ── 메인 윈도우 ─────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: "α 알파시스템",
    icon: path.join(__dirname, "icons", "icon.png"),
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Vite 빌드 결과: dist/index.html
  const distIndex = path.join(__dirname, "..", "dist", "index.html");
  if (fs.existsSync(distIndex)) {
    mainWindow.loadFile(distIndex);
  } else {
    // 개발 모드: Vite dev server
    mainWindow.loadURL("http://localhost:5173");
  }

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  // 닫기 → 트레이로 최소화
  mainWindow.on("close", (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// ── 시스템 트레이 ───────────────────────────────────
function createTray() {
  const iconPath = path.join(__dirname, "icons", "icon.png");
  let trayIcon;

  if (fs.existsSync(iconPath)) {
    trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  } else {
    // 아이콘 없을 때 빈 아이콘
    trayIcon = nativeImage.createEmpty();
  }

  tray = new Tray(trayIcon);
  tray.setToolTip("α 알파시스템");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "알파시스템 열기",
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: "separator" },
    {
      label: "Bridge 재시작",
      click: () => {
        killBridge();
        setTimeout(startBridge, 1000);
      },
    },
    { type: "separator" },
    {
      label: "종료",
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on("double-click", () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// ── App Lifecycle ───────────────────────────────────
app.on("ready", () => {
  startBridge();
  createWindow();
  createTray();
});

app.on("activate", () => {
  if (mainWindow === null) createWindow();
});

app.on("before-quit", () => {
  app.isQuitting = true;
  killBridge();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
