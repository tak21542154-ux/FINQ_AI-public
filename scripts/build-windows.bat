@echo off
chcp 65001 >nul
title ALPHA System - Windows Build

echo.
echo  ═══════════════════════════════════════════════
echo   α ALPHA System - Windows EXE Build
echo   한국AI투자센터
echo  ═══════════════════════════════════════════════
echo.

cd /d "%~dp0\.."

:: Step 1: Install npm dependencies
echo  [1/5] npm 의존성 설치...
call npm install
if errorlevel 1 (
    echo  ❌ npm install 실패
    pause
    exit /b 1
)
echo  ✅ npm 의존성 설치 완료
echo.

:: Step 2: Prepare build resources
echo  [2/5] 빌드 리소스 준비...
call node scripts/prepare-build.js
if errorlevel 1 (
    echo  ❌ 빌드 준비 실패
    pause
    exit /b 1
)
echo  ✅ 빌드 리소스 준비 완료
echo.

:: Step 3: Check Kiwoom installer
echo  [3/5] 키움 OpenAPI+ 설치파일 확인...
if not exist "build-resources\installer\OpenAPISetup.exe" (
    echo.
    echo  ⚠️  ═══════════════════════════════════════════════
    echo  ⚠️  키움 OpenAPI+ 설치파일이 없습니다!
    echo  ⚠️
    echo  ⚠️  build-resources\installer\OpenAPISetup.exe
    echo  ⚠️  위 경로에 설치파일을 복사해주세요.
    echo  ⚠️
    echo  ⚠️  다운로드: https://www.kiwoom.com
    echo  ⚠️  경로: 트레이딩 → Open API+ → 다운로드
    echo  ⚠️  ═══════════════════════════════════════════════
    echo.
    echo  키움 설치파일 없이 계속하시겠습니까?
    set /p CONTINUE="  (y/n): "
    if /i not "%CONTINUE%"=="y" exit /b 1
) else (
    echo  ✅ 키움 OpenAPI+ 설치파일 확인됨
)
echo.

:: Step 4: Generate icons
echo  [4/5] 아이콘 생성...
call npm run build:icons 2>nul
echo  ✅ 아이콘 준비 완료
echo.

:: Step 5: Build Electron app
echo  [5/5] Electron 앱 빌드 중... (시간이 걸릴 수 있습니다)
echo.
call npx electron-builder --win --ia32
if errorlevel 1 (
    echo  ❌ Electron 빌드 실패
    pause
    exit /b 1
)

echo.
echo  ═══════════════════════════════════════════════
echo   ✅ 빌드 완료!
echo  ═══════════════════════════════════════════════
echo.
echo  출력 파일:
dir /b dist-electron\*.exe 2>nul
echo.
echo  dist-electron\ 폴더를 확인하세요.
echo.
pause
