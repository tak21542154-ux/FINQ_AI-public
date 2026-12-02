# ═══════════════════════════════════════════
# α Alpha System — 키움증권 환경 자동 설치
# Python 32비트 + 키움 OpenAPI+ + 의존성
# ═══════════════════════════════════════════

$ErrorActionPreference = "Stop"
$BASE = "C:\AlphaSystem"
$PYTHON32 = "$BASE\python32"
$INSTALLER = "$BASE\installer"

Write-Host ""
Write-Host "═══════════════════════════════════════" -ForegroundColor Cyan
Write-Host " α Alpha System 환경 설치" -ForegroundColor Cyan
Write-Host "═══════════════════════════════════════" -ForegroundColor Cyan
Write-Host ""

# 1. 디렉토리 생성
New-Item -ItemType Directory -Force -Path $BASE | Out-Null
New-Item -ItemType Directory -Force -Path $PYTHON32 | Out-Null
New-Item -ItemType Directory -Force -Path $INSTALLER | Out-Null

# ── 2. Python 3.10 32비트 Embeddable 설치 ──
$pythonZip = "$INSTALLER\python-3.10.11-embed-win32.zip"
$pythonExe = "$PYTHON32\python.exe"

if (!(Test-Path $pythonExe)) {
    Write-Host "[1/4] Python 3.10 32비트 다운로드 중..." -ForegroundColor Yellow
    Invoke-WebRequest -Uri "https://www.python.org/ftp/python/3.10.11/python-3.10.11-embed-win32.zip" -OutFile $pythonZip
    Write-Host "  압축 해제 중..."
    Expand-Archive -Path $pythonZip -DestinationPath $PYTHON32 -Force
    
    # pip 설치 (embeddable에는 pip 없음)
    Write-Host "  pip 설치 중..."
    Invoke-WebRequest -Uri "https://bootstrap.pypa.io/get-pip.py" -OutFile "$PYTHON32\get-pip.py"
    
    # python310._pth 수정 (import site 활성화)
    $pthFile = Get-ChildItem "$PYTHON32\python*._pth" | Select-Object -First 1
    if ($pthFile) {
        $content = Get-Content $pthFile.FullName
        $content = $content -replace "#import site", "import site"
        $content | Set-Content $pthFile.FullName
    }
    
    & "$pythonExe" "$PYTHON32\get-pip.py" --no-warn-script-location 2>$null
    Write-Host "  ✅ Python 3.10 32비트 설치 완료" -ForegroundColor Green
} else {
    Write-Host "[1/4] Python 3.10 32비트 — 이미 설치됨 ✅" -ForegroundColor Green
}

# 비트 확인
$bitCheck = & "$pythonExe" -c "import struct; print(struct.calcsize('P') * 8)"
Write-Host "  Python 비트: ${bitCheck}bit"

# ── 3. PyQt5 + 의존성 설치 ──
Write-Host "[2/4] PyQt5 + 의존성 설치 중..." -ForegroundColor Yellow
& "$pythonExe" -m pip install --no-warn-script-location pyqt5 websockets pywin32 2>$null
Write-Host "  ✅ PyQt5 + websockets + pywin32 설치 완료" -ForegroundColor Green

# ── 4. 키움 OpenAPI+ 설치 ──
$kiwoomCheck = Test-Path "C:\OpenAPI\KHOpenAPI.ocx"
$kiwoomReg = Get-ItemProperty -Path "HKLM:\SOFTWARE\WOW6432Node\Classes\CLSID\{A1574A0D-6BFA-4BD7-9020-DED88711818D}" -ErrorAction SilentlyContinue

if (!$kiwoomCheck -and !$kiwoomReg) {
    Write-Host "[3/4] 키움 OpenAPI+ 다운로드 중..." -ForegroundColor Yellow
    $kiwoomExe = "$INSTALLER\OpenAPISetup.exe"
    Invoke-WebRequest -Uri "https://download.kiwoom.com/web/openapi/OpenAPISetup.exe" -OutFile $kiwoomExe
    Write-Host "  설치 중 (관리자 권한 필요)..."
    Start-Process -FilePath $kiwoomExe -ArgumentList "/S" -Wait -Verb RunAs
    Write-Host "  ✅ 키움 OpenAPI+ 설치 완료" -ForegroundColor Green
} else {
    Write-Host "[3/4] 키움 OpenAPI+ — 이미 설치됨 ✅" -ForegroundColor Green
}

# ── 5. bridge_server.py 실행 테스트 ──
Write-Host "[4/4] Bridge Server 실행 준비..." -ForegroundColor Yellow

# bridge_server.py 경로 찾기
$bridgePaths = @(
    "C:\AlphaSystem\broker_bridge\bridge_server.py",
    "$PSScriptRoot\..\broker_bridge\bridge_server.py"
)

$bridgePath = ""
foreach ($p in $bridgePaths) {
    if (Test-Path $p) {
        $bridgePath = $p
        break
    }
}

if ($bridgePath) {
    Write-Host "  Bridge 경로: $bridgePath" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "═══════════════════════════════════════" -ForegroundColor Green
    Write-Host " ✅ 환경 설치 완료!" -ForegroundColor Green
    Write-Host "═══════════════════════════════════════" -ForegroundColor Green
    Write-Host ""
    Write-Host "  Bridge 실행 명령어:" -ForegroundColor White
    Write-Host "  $pythonExe `"$bridgePath`" --ws" -ForegroundColor Yellow
    Write-Host ""
    
    # 자동 실행 여부
    $run = Read-Host "  지금 바로 Bridge를 실행하시겠습니까? (Y/N)"
    if ($run -eq "Y" -or $run -eq "y") {
        Write-Host ""
        Write-Host "  🚀 Bridge Server 시작..." -ForegroundColor Cyan
        & "$pythonExe" "$bridgePath" --ws
    }
} else {
    Write-Host "  ⚠️ bridge_server.py를 찾을 수 없습니다." -ForegroundColor Red
    Write-Host "  git pull 후 다시 시도해주세요." -ForegroundColor Red
}
