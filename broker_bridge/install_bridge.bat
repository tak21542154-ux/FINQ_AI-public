@echo off
echo ============================================
echo   알파시스템 증권사 브릿지 설치
echo ============================================
echo.

:: Python 확인
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [오류] Python이 설치되어 있지 않습니다.
    echo Python 3.9+ 설치: https://python.org/downloads
    pause
    exit /b 1
)

:: pywin32 설치
echo [1/2] pywin32 설치 중...
pip install pywin32 --quiet

:: 브릿지 실행
echo [2/2] 브릿지 서버 시작...
echo.
python bridge_server.py
pause
