@echo off
chcp 65001 >nul
title Alpha System Bridge - EXE Builder

echo.
echo  ═══════════════════════════════════════════
echo   α Alpha System Bridge - EXE Builder
echo   32-bit Python + PyQt5 + Kiwoom OCX
echo  ═══════════════════════════════════════════
echo.

:: ── 32비트 Python 확인 ──────────────────────────
python -c "import struct; assert struct.calcsize('P')*8==32, 'Need 32-bit Python'" 2>nul
if errorlevel 1 (
    echo  ❌ 오류: 32비트 Python이 필요합니다!
    echo.
    echo  설치 방법:
    echo    1. https://www.python.org/downloads/ 에서
    echo    2. "Windows installer (32-bit)" 다운로드
    echo    3. 설치 시 "Add Python to PATH" 체크
    echo.
    pause
    exit /b 1
)

echo  ✅ 32-bit Python 확인됨
python --version

:: ── 필수 패키지 설치 ────────────────────────────
echo.
echo  📦 필수 패키지 설치 중...
pip install --upgrade pip >nul 2>&1
pip install pyinstaller PyQt5 pywin32 websockets >nul 2>&1

if errorlevel 1 (
    echo  ⚠️  일부 패키지 설치 실패. 수동 설치 필요:
    echo     pip install pyinstaller PyQt5 pywin32 websockets
)

:: ── pywin32 post-install ────────────────────────
python -c "import win32com" 2>nul
if errorlevel 1 (
    echo  🔧 pywin32 post-install 실행 중...
    python -m pywin32_postinstall -install >nul 2>&1
)

:: ── 이전 빌드 정리 ─────────────────────────────
echo.
echo  🗑️  이전 빌드 정리...
if exist dist rmdir /s /q dist 2>nul
if exist build rmdir /s /q build 2>nul

:: ── PyInstaller 빌드 ────────────────────────────
echo.
echo  🔨 EXE 빌드 시작...
echo.

pyinstaller bridge_server.spec

if errorlevel 1 (
    echo.
    echo  ❌ 빌드 실패! spec 파일 대신 직접 빌드 시도...
    echo.
    pyinstaller --onefile ^
        --name AlphaSystemBridge ^
        --hidden-import PyQt5 ^
        --hidden-import PyQt5.QtWidgets ^
        --hidden-import PyQt5.QtCore ^
        --hidden-import PyQt5.QAxContainer ^
        --hidden-import win32com ^
        --hidden-import win32com.client ^
        --hidden-import pythoncom ^
        --hidden-import websockets ^
        --console ^
        bridge_server.py
)

if errorlevel 1 (
    echo.
    echo  ❌ 빌드 최종 실패
    pause
    exit /b 1
)

:: ── 결과 확인 ───────────────────────────────────
echo.
if exist dist\AlphaSystemBridge.exe (
    echo  ═══════════════════════════════════════════
    echo   ✅ 빌드 성공!
    echo.
    for %%A in (dist\AlphaSystemBridge.exe) do echo   파일: %%~fA  (%%~zA bytes)
    echo.
    echo   실행: dist\AlphaSystemBridge.exe
    echo   옵션: dist\AlphaSystemBridge.exe --ws
    echo  ═══════════════════════════════════════════
) else (
    echo  ❌ dist\AlphaSystemBridge.exe 미생성
)

echo.
pause
