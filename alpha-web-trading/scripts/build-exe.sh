#!/bin/bash
# ═══════════════════════════════════════════════════════
# 알파시스템 EXE 빌드 (Vite + Electron)
# 출력: dist-electron/AlphaSystem-Setup.exe
# 설치경로: C:\AlphaSystem (한글 경로 우회)
# ═══════════════════════════════════════════════════════

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

echo "═══════════════════════════════════════════════════"
echo "  α 알파시스템 EXE 빌드 (Vite + Electron)"
echo "═══════════════════════════════════════════════════"
echo ""

# ── Step 1: 의존성 확인 ──────────────────────────────
echo "📦 [1/4] 의존성 설치..."
if [ ! -d "node_modules" ]; then
  npm install
fi

# ── Step 2: Vite 빌드 ────────────────────────────────
echo ""
echo "🔨 [2/4] Vite 프로덕션 빌드..."
npx vite build

# ── Step 3: bridge_server.exe 확인 ───────────────────
echo ""
echo "🔌 [3/4] bridge_server.exe 확인..."
BRIDGE_EXE="../bridge_server/dist/bridge_server.exe"
if [ -f "$BRIDGE_EXE" ]; then
  echo "  ✅ bridge_server.exe 발견"
else
  echo "  ⚠️  bridge_server.exe 미발견 (${BRIDGE_EXE})"
  echo "     → 없이 빌드 진행 (나중에 추가 가능)"
  echo "     → PyInstaller로 빌드: cd ../bridge_server && pyinstaller bridge_server.py --onefile"
fi

# ── Step 4: Electron 빌드 ────────────────────────────
echo ""
echo "📦 [4/4] Electron 패키징 → AlphaSystem-Setup.exe"
npx electron-builder --win --publish never

echo ""
echo "═══════════════════════════════════════════════════"
echo "  ✅ 빌드 완료!"
echo ""
echo "  출력: dist-electron/AlphaSystem-Setup.exe"
echo "  설치경로: C:\\AlphaSystem (한글 경로 우회)"
echo "  트레이: 우클릭 → Bridge 재시작 / 종료"
echo "═══════════════════════════════════════════════════"
