@echo off
chcp 65001 >nul
title Alpha System - 키움 OpenAPI+ 자동 설치

echo.
echo  ═══════════════════════════════════════════════════
echo   α Alpha System - 키움 OpenAPI+ 자동 설치
echo   한국AI투자센터 (alphakai.kr)
echo  ═══════════════════════════════════════════════════
echo.

:: ─── 관리자 권한 확인 ────────────────────────────────────────
net session >nul 2>&1
if errorlevel 1 (
    echo  ⚠️  관리자 권한이 필요합니다. 권한 상승 중...
    powershell -Command "Start-Process '%~f0' -Verb runAs"
    exit /b
)

:: ─── 1. 키움 OpenAPI+ 설치 여부 확인 (레지스트리) ──────────────
echo  🔍 키움 OpenAPI+ 설치 여부 확인 중...

set KIWOOM_INSTALLED=0

:: 방법1: CLSID 레지스트리 확인 (OCX 컨트롤)
reg query "HKCR\KHOPENAPI.KHOpenAPICtrl.1" >nul 2>&1
if not errorlevel 1 (
    set KIWOOM_INSTALLED=1
    echo  ✅ 키움 OpenAPI+ OCX 컨트롤 감지됨
)

:: 방법2: 프로그램 설치 경로 확인
if exist "C:\OpenAPI\khopenapi.ocx" (
    set KIWOOM_INSTALLED=1
    echo  ✅ C:\OpenAPI\khopenapi.ocx 파일 존재
)

:: 방법3: 레지스트리 Uninstall 키 확인
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall" /s /f "OpenAPI" >nul 2>&1
if not errorlevel 1 (
    set KIWOOM_INSTALLED=1
)

reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall" /s /f "키움" >nul 2>&1
if not errorlevel 1 (
    set KIWOOM_INSTALLED=1
)

:: ─── 2. 이미 설치된 경우 ──────────────────────────────────────
if "%KIWOOM_INSTALLED%"=="1" (
    echo.
    echo  ✅ 키움 OpenAPI+가 이미 설치되어 있습니다.
    echo     추가 설치가 필요하지 않습니다.
    echo.
    
    :: OCX 재등록 (안전 조치)
    echo  🔧 OCX 재등록 중...
    if exist "C:\OpenAPI\khopenapi.ocx" (
        regsvr32 /s "C:\OpenAPI\khopenapi.ocx"
        echo  ✅ OCX 재등록 완료
    )
    
    goto :CHECK_HTS
)

:: ─── 3. 미설치 → 자동 설치 ────────────────────────────────────
echo.
echo  ❌ 키움 OpenAPI+가 설치되어 있지 않습니다.
echo  📥 자동 설치를 시작합니다...
echo.

:: 다운로드 디렉토리
set DOWNLOAD_DIR=%TEMP%\alpha_kiwoom_install
if not exist "%DOWNLOAD_DIR%" mkdir "%DOWNLOAD_DIR%"

:: 키움 OpenAPI+ 설치 파일 다운로드
set KIWOOM_URL=https://download.kiwoom.com/web/openapi/kiwoom_openapi_plus_setup.exe
set KIWOOM_INSTALLER=%DOWNLOAD_DIR%\kiwoom_openapi_plus_setup.exe

echo  📥 다운로드 중: %KIWOOM_URL%
echo     저장 위치: %KIWOOM_INSTALLER%
echo.

:: PowerShell로 다운로드
powershell -Command ^
    "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; " ^
    "try { " ^
    "  $wc = New-Object System.Net.WebClient; " ^
    "  $wc.DownloadFile('%KIWOOM_URL%', '%KIWOOM_INSTALLER%'); " ^
    "  Write-Host '  ✅ 다운로드 완료' " ^
    "} catch { " ^
    "  Write-Host '  ❌ 다운로드 실패:' $_.Exception.Message; " ^
    "  exit 1 " ^
    "}"

if errorlevel 1 (
    echo.
    echo  ❌ 다운로드 실패. 수동 설치가 필요합니다.
    echo     https://www.kiwoom.com → OpenAPI+ → 다운로드
    echo.
    goto :MANUAL_INSTALL
)

if not exist "%KIWOOM_INSTALLER%" (
    echo  ❌ 설치 파일이 생성되지 않았습니다.
    goto :MANUAL_INSTALL
)

:: 설치 실행 (사일런트 시도)
echo.
echo  🔧 키움 OpenAPI+ 설치 중...
echo     (설치 창이 나타나면 안내에 따라 설치하세요)
echo.

:: 사일런트 설치 시도 (/S 또는 /silent)
start /wait "" "%KIWOOM_INSTALLER%" /S

:: 설치 확인
timeout /t 3 /nobreak >nul

reg query "HKCR\KHOPENAPI.KHOpenAPICtrl.1" >nul 2>&1
if errorlevel 1 (
    :: 사일런트 실패 → 일반 설치
    echo  ⚠️  사일런트 설치 실패. 일반 설치 모드로 전환...
    start /wait "" "%KIWOOM_INSTALLER%"
    timeout /t 3 /nobreak >nul
)

:: 최종 확인
reg query "HKCR\KHOPENAPI.KHOpenAPICtrl.1" >nul 2>&1
if errorlevel 1 (
    echo.
    echo  ❌ 설치가 완료되지 않았습니다.
    echo     키움증권 홈페이지에서 수동으로 설치해주세요.
    goto :MANUAL_INSTALL
)

echo.
echo  ✅ 키움 OpenAPI+ 설치 완료!

:: OCX 등록
if exist "C:\OpenAPI\khopenapi.ocx" (
    regsvr32 /s "C:\OpenAPI\khopenapi.ocx"
    echo  ✅ OCX 등록 완료
)

:: 임시 파일 정리
del /q "%KIWOOM_INSTALLER%" 2>nul
rmdir /q "%DOWNLOAD_DIR%" 2>nul

goto :CHECK_HTS

:: ─── 수동 설치 안내 ─────────────────────────────────────────
:MANUAL_INSTALL
echo.
echo  ═══════════════════════════════════════════════════
echo   📋 수동 설치 안내:
echo.
echo   1. 키움증권 홈페이지 접속: https://www.kiwoom.com
echo   2. 고객센터 → OpenAPI+ → 다운로드
echo   3. "키움 OpenAPI+ 모듈 다운로드" 클릭
echo   4. 설치 후 알파시스템을 다시 실행해주세요
echo  ═══════════════════════════════════════════════════
echo.
pause
exit /b 1

:: ─── 4. 키움 HTS 설치 확인 ───────────────────────────────────
:CHECK_HTS
echo.
echo  🔍 키움 영웅문 HTS 확인 중...

set HTS_FOUND=0
if exist "C:\KiwoomHero\KiwoomHero4\khministarter.exe" set HTS_FOUND=1
if exist "C:\KiwoomFlash4\khministarter.exe" set HTS_FOUND=1

:: 프로세스 확인
tasklist /fi "imagename eq khministarter.exe" 2>nul | find /i "khministarter" >nul
if not errorlevel 1 set HTS_FOUND=1

if "%HTS_FOUND%"=="0" (
    echo  ⚠️  키움 HTS가 감지되지 않았습니다.
    echo     OpenAPI+ 사용을 위해 키움 영웅문4가 필요합니다.
    echo     https://www.kiwoom.com 에서 설치해주세요.
) else (
    echo  ✅ 키움 HTS 감지됨
)

:: ─── 5. 모의투자 계정 안내 ───────────────────────────────────
echo.
echo  ═══════════════════════════════════════════════════
echo   📋 모의투자 설정 안내:
echo.
echo   1. 키움증권 홈페이지 로그인
echo   2. 고객센터 → OpenAPI+ → 사용신청
echo   3. "모의투자 신청" 체크
echo   4. 모의투자 계좌번호: 8122798311
echo.
echo   ✅ 모든 설치가 완료되었습니다!
echo   알파시스템을 실행해주세요.
echo  ═══════════════════════════════════════════════════
echo.

pause
exit /b 0
