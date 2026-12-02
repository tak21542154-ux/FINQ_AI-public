@echo off
chcp 65001 >nul
title α 알파시스템 설치 프로그램
color 0A

echo.
echo  ╔══════════════════════════════════════════════════╗
echo  ║                                                  ║
echo  ║      α 알파시스템 자동 설치 프로그램 v2.0         ║
echo  ║                                                  ║
echo  ║      모든 설치가 자동으로 진행됩니다               ║
echo  ║      잠시만 기다려주세요...                        ║
echo  ║                                                  ║
echo  ╚══════════════════════════════════════════════════╝
echo.

set "ALPHA_HOME=C:\AlphaSystem"
set "PYTHON32=%ALPHA_HOME%\python32"
set "BRIDGE=%~dp0"

:: ─────────────────────────────────────
:: 1. 키움 OpenAPI+ 확인 및 설치
:: ─────────────────────────────────────
echo  [1/5] 키움 OpenAPI+ 확인 중...

reg query "HKLM\SOFTWARE\Classes\KHOPENAPI.KHOpenAPICtrl.1" >nul 2>&1
if %errorlevel% equ 0 (
    echo         ✅ 키움 OpenAPI+ 설치됨
    goto :STEP2
)

if exist "C:\OpenAPI\khopenapi.ocx" (
    echo         ✅ 키움 OpenAPI+ 파일 존재 — OCX 등록 중...
    regsvr32 /s "C:\OpenAPI\khopenapi.ocx"
    echo         ✅ OCX 등록 완료
    goto :STEP2
)

echo         ⏳ 키움 OpenAPI+ 다운로드 중...
powershell -Command "Invoke-WebRequest -Uri 'https://download.kiwoom.com/web/openapi/OpenAPISetup.exe' -OutFile '%TEMP%\OpenAPISetup.exe'" >nul 2>&1
if exist "%TEMP%\OpenAPISetup.exe" (
    echo         ⏳ 키움 OpenAPI+ 설치 중 (잠시 기다려주세요)...
    "%TEMP%\OpenAPISetup.exe" /S
    timeout /t 10 >nul
    echo         ✅ 키움 OpenAPI+ 설치 완료
) else (
    echo         ⚠️ 다운로드 실패 — 수동 설치가 필요합니다
    echo         https://www.kiwoom.com/h/common/openapi 에서 다운로드하세요
    start https://www.kiwoom.com/h/common/openapi
    pause
    exit /b 1
)

:STEP2
:: ─────────────────────────────────────
:: 2. Python 3.10 32비트 확인 및 설치
:: ─────────────────────────────────────
echo.
echo  [2/5] Python 3.10 (32비트) 확인 중...

if exist "%PYTHON32%\python.exe" (
    echo         ✅ Python 3.10 32비트 설치됨
    goto :STEP3
)

:: 사용자 AppData에 설치된 Python 확인
set "USER_PY="
for /f "delims=" %%i in ('where python 2^>nul') do (
    set "USER_PY=%%i"
)

:: 32비트 Python 검색
if exist "C:\Users\%USERNAME%\AppData\Local\Programs\Python\Python310-32\python.exe" (
    set "PYTHON32=C:\Users\%USERNAME%\AppData\Local\Programs\Python\Python310-32"
    echo         ✅ Python 3.10 32비트 발견: %PYTHON32%
    goto :STEP3
)

echo         ⏳ Python 3.10 32비트 embeddable 다운로드 중...
mkdir "%ALPHA_HOME%" >nul 2>&1
mkdir "%PYTHON32%" >nul 2>&1

powershell -Command "Invoke-WebRequest -Uri 'https://www.python.org/ftp/python/3.10.11/python-3.10.11-embed-win32.zip' -OutFile '%TEMP%\python32.zip'" >nul 2>&1
if exist "%TEMP%\python32.zip" (
    echo         ⏳ 압축 해제 중...
    powershell -Command "Expand-Archive -Path '%TEMP%\python32.zip' -DestinationPath '%PYTHON32%' -Force" >nul 2>&1
    
    :: pip 설치
    echo         ⏳ pip 설치 중...
    powershell -Command "Invoke-WebRequest -Uri 'https://bootstrap.pypa.io/get-pip.py' -OutFile '%PYTHON32%\get-pip.py'" >nul 2>&1
    
    :: python310._pth 수정 (import site 활성화)
    for %%f in ("%PYTHON32%\python*._pth") do (
        powershell -Command "(Get-Content '%%f') -replace '#import site','import site' | Set-Content '%%f'"
    )
    
    "%PYTHON32%\python.exe" "%PYTHON32%\get-pip.py" --no-warn-script-location >nul 2>&1
    echo         ✅ Python 3.10 32비트 설치 완료
) else (
    echo         ❌ Python 다운로드 실패
    pause
    exit /b 1
)

:STEP3
:: ─────────────────────────────────────
:: 3. 의존성 설치
:: ─────────────────────────────────────
echo.
echo  [3/5] 필수 라이브러리 설치 중...

"%PYTHON32%\python.exe" -c "import PyQt5" >nul 2>&1
if %errorlevel% equ 0 (
    echo         ✅ 라이브러리 이미 설치됨
    goto :STEP4
)

echo         ⏳ PyQt5 + websockets 설치 중 (1~2분 소요)...
"%PYTHON32%\python.exe" -m pip install pyqt5 websockets pywin32 --no-warn-script-location >nul 2>&1
echo         ✅ 라이브러리 설치 완료

:STEP4
:: ─────────────────────────────────────
:: 4. Visual C++ 런타임 확인
:: ─────────────────────────────────────
echo.
echo  [4/5] Visual C++ 런타임 확인 중...
reg query "HKLM\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\X86" >nul 2>&1
if %errorlevel% equ 0 (
    echo         ✅ Visual C++ 설치됨
    goto :STEP5
)
reg query "HKLM\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\X64" >nul 2>&1
if %errorlevel% equ 0 (
    echo         ✅ Visual C++ 설치됨
    goto :STEP5
)
echo         ⏳ Visual C++ 설치 중...
powershell -Command "Invoke-WebRequest -Uri 'https://aka.ms/vs/17/release/vc_redist.x86.exe' -OutFile '%TEMP%\vc_redist.exe'" >nul 2>&1
"%TEMP%\vc_redist.exe" /install /quiet /norestart >nul 2>&1
echo         ✅ Visual C++ 설치 완료

:STEP5
:: ─────────────────────────────────────
:: 5. 알파시스템 브릿지 실행
:: ─────────────────────────────────────
echo.
echo  [5/5] 알파시스템 시작!
echo.
echo  ╔══════════════════════════════════════════════════╗
echo  ║                                                  ║
echo  ║  🚀 설치 완료! 키움증권 로그인 창이 뜹니다        ║
echo  ║                                                  ║
echo  ║  1. 모의투자/실거래 선택                          ║
echo  ║  2. 아이디/비밀번호 입력                          ║
echo  ║  3. 로그인 → 자동 연결 완료!                     ║
echo  ║                                                  ║
echo  ║  ⚠️ 이 창을 닫으면 프로그램이 종료됩니다          ║
echo  ║                                                  ║
echo  ╚══════════════════════════════════════════════════╝
echo.

"%PYTHON32%\python.exe" "%BRIDGE%bridge_server.py" --ws

echo.
echo  프로그램이 종료되었습니다.
pause
