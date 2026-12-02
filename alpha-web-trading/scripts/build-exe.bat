@echo off
chcp 65001 >nul
echo ═══════════════════════════════════════════════════
echo   α 알파시스템 EXE 빌드 (Vite + Electron)
echo ═══════════════════════════════════════════════════
echo.

cd /d "%~dp0\.."

echo 📦 [1/4] 의존성 설치...
call npm install
if %ERRORLEVEL% neq 0 (
    echo ❌ npm install 실패
    pause
    exit /b 1
)

echo.
echo 🔨 [2/4] Vite 프로덕션 빌드...
call npx vite build
if %ERRORLEVEL% neq 0 (
    echo ❌ vite build 실패
    pause
    exit /b 1
)

echo.
echo 🔌 [3/4] bridge_server.exe 확인...
if exist "..\bridge_server\dist\bridge_server.exe" (
    echo   ✅ bridge_server.exe 발견
) else (
    echo   ⚠️ bridge_server.exe 미발견 — 없이 빌드 진행
    echo      → 나중에 PyInstaller로 빌드: cd ..\bridge_server ^& pyinstaller bridge_server.py --onefile
)

echo.
echo 📦 [4/4] Electron 패키징...
call npx electron-builder --win --publish never
if %ERRORLEVEL% neq 0 (
    echo ❌ electron-builder 실패
    pause
    exit /b 1
)

echo.
echo ═══════════════════════════════════════════════════
echo   ✅ 빌드 완료!
echo.
echo   출력: dist-electron\AlphaSystem-Setup.exe
echo   설치경로: C:\AlphaSystem (한글 경로 우회)
echo.
echo   실행 순서:
echo     1. AlphaSystem-Setup.exe 실행
echo     2. 설치 → 바탕화면 '알파시스템' 바로가기
echo     3. bridge_server 자동 실행됨
echo     4. 시스템 트레이에서 관리 가능
echo ═══════════════════════════════════════════════════
pause
