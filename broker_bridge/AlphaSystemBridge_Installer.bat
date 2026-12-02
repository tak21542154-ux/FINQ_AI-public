@echo off
chcp 65001 >nul
echo.
echo  ╔══════════════════════════════════════════╗
echo  ║   알파시스템 증권사 브릿지 설치 프로그램   ║
echo  ╚══════════════════════════════════════════╝
echo.

:: 1. Visual C++ Redistributable 확인/설치
echo [1/3] Visual C++ 런타임 확인 중...
reg query "HKLM\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\X64" >nul 2>&1
if %errorlevel% neq 0 (
    echo      Visual C++ 런타임이 없습니다. 설치합니다...
    echo      다운로드 중...
    powershell -Command "Invoke-WebRequest -Uri 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile 'vc_redist.x64.exe'"
    echo      설치 중... (관리자 권한 필요)
    vc_redist.x64.exe /install /quiet /norestart
    echo      ✅ Visual C++ 설치 완료
) else (
    echo      ✅ Visual C++ 이미 설치됨
)

:: 2. 키움 OpenAPI+ 확인
echo.
echo [2/3] 키움 OpenAPI+ 확인 중...
if exist "C:\OpenAPI\khopenapi.ocx" (
    echo      ✅ 키움 OpenAPI+ 설치됨
) else (
    echo      ⚠️  키움 OpenAPI+가 설치되어 있지 않습니다.
    echo      키움증권 홈페이지에서 다운로드하세요:
    echo      https://www.kiwoom.com/h/common/openapi
    echo.
    choice /C YN /M "      키움 다운로드 페이지를 열까요? (Y/N)"
    if errorlevel 1 if not errorlevel 2 start https://www.kiwoom.com/h/common/openapi
    echo.
    echo      키움 OpenAPI+ 설치 후 이 프로그램을 다시 실행하세요.
    pause
    exit /b 0
)

:: 3. 브릿지 서버 실행
echo.
echo [3/3] 알파시스템 브릿지 서버 시작...
echo.
echo  ╔══════════════════════════════════════════╗
echo  ║  🚀 브릿지 서버가 실행됩니다              ║
echo  ║  이 창을 닫지 마세요!                     ║
echo  ║  알파시스템 웹에서 증권사 연결하세요       ║
echo  ╚══════════════════════════════════════════╝
echo.

:: exe가 있으면 exe 실행, 없으면 python
if exist "AlphaSystemBridge.exe" (
    AlphaSystemBridge.exe
) else (
    echo Python으로 실행합니다...
    python bridge_server.py
)
pause
