@echo off
chcp 65001 > nul
title Alpha System Bridge (수정본 검증용)
echo.
echo ═══════════════════════════════════════════════════
echo   알파시스템 Bridge — 수정본 검증용
echo ═══════════════════════════════════════════════════
echo.
echo 이 스크립트는 source 의 최신 bridge_server.py 를 직접 실행합니다.
echo EXE 의 번들 bridge_server.exe (없음) 대신 사용됩니다.
echo.
echo 사전 조건:
echo   1) Python 3.10 32-bit 설치 + PATH 등록
echo   2) pip install PyQt5==5.15.10 websockets
echo   3) 키움 OpenAPI+ 설치 + 회원가입 + 사용자 신청 완료
echo.
echo ──────────────────────────────────────────────────
echo.

cd /d "\\wsl.localhost\Ubuntu\home\kai4989\.openclaw\workspace\alpha_system\broker_bridge"
if errorlevel 1 (
    echo [경고] WSL 경로 직접 접근 실패. 로컬 사본 사용 시도...
    cd /d "C:\AlphaSystem\bridge_local" 2>nul
)

REM 32-bit Python 자동 감지
set "PY32="
if exist "C:\Python310-32\python.exe" set "PY32=C:\Python310-32\python.exe"
if exist "C:\Python310\python.exe" set "PY32=C:\Python310\python.exe"
if exist "%LOCALAPPDATA%\Programs\Python\Python310-32\python.exe" set "PY32=%LOCALAPPDATA%\Programs\Python\Python310-32\python.exe"

if "%PY32%"=="" (
    echo [에러] 32-bit Python 3.10 을 찾을 수 없습니다.
    echo        https://www.python.org/ftp/python/3.10.11/python-3.10.11.exe ^(32-bit^) 설치 후 다시 실행하세요.
    pause
    exit /b 1
)

echo [Python] %PY32%
echo.
echo Bridge 시작 (--ws 모드, 포트 5000+5001)...
echo 키움 로그인 창이 뜨면 로그인하시면 됩니다.
echo.

"%PY32%" bridge_server.py --ws

pause
