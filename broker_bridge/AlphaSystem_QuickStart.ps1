# 알파시스템 증권사 브릿지 — 원클릭 설치 & 실행
# PowerShell로 실행 (관리자 권한 불필요)

Write-Host ""
Write-Host "  ╔══════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "  ║   α 알파시스템 증권사 브릿지 설치         ║" -ForegroundColor Cyan
Write-Host "  ╚══════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# 1. Python 확인
Write-Host "[1/4] Python 확인 중..." -ForegroundColor Yellow
$python = $null
foreach ($cmd in @("python", "python3", "py")) {
    try {
        $ver = & $cmd --version 2>&1
        if ($ver -match "Python 3") {
            $python = $cmd
            Write-Host "      ✅ $ver" -ForegroundColor Green
            break
        }
    } catch {}
}

if (-not $python) {
    Write-Host "      ⚠️ Python이 없습니다. 설치합니다..." -ForegroundColor Yellow
    # winget으로 Python 설치
    try {
        winget install Python.Python.3.11 --accept-source-agreements --accept-package-agreements
        $python = "python"
        Write-Host "      ✅ Python 설치 완료" -ForegroundColor Green
    } catch {
        Write-Host "      ❌ Python 자동 설치 실패" -ForegroundColor Red
        Write-Host "      https://python.org/downloads 에서 수동 설치하세요" -ForegroundColor Yellow
        Read-Host "      엔터를 누르면 종료합니다"
        exit 1
    }
}

# 2. pywin32 설치
Write-Host ""
Write-Host "[2/4] pywin32 설치 중..." -ForegroundColor Yellow
& $python -m pip install pywin32 --quiet 2>$null
Write-Host "      ✅ pywin32 설치 완료" -ForegroundColor Green

# 3. 키움 OpenAPI+ 확인
Write-Host ""
Write-Host "[3/4] 키움 OpenAPI+ 확인 중..." -ForegroundColor Yellow
if (Test-Path "C:\OpenAPI\khopenapi.ocx") {
    Write-Host "      ✅ 키움 OpenAPI+ 설치됨" -ForegroundColor Green
} else {
    Write-Host "      ⚠️ 키움 OpenAPI+가 설치되어 있지 않습니다." -ForegroundColor Yellow
    Write-Host "      다운로드 페이지를 엽니다..." -ForegroundColor Yellow
    Start-Process "https://www.kiwoom.com/h/common/openapi"
    Write-Host ""
    Write-Host "      키움 OpenAPI+ 설치 후 이 스크립트를 다시 실행하세요." -ForegroundColor Yellow
    Read-Host "      엔터를 누르면 종료합니다"
    exit 0
}

# 4. 브릿지 서버 실행
Write-Host ""
Write-Host "[4/4] 브릿지 서버 시작..." -ForegroundColor Yellow
Write-Host ""
Write-Host "  ╔══════════════════════════════════════════╗" -ForegroundColor Green
Write-Host "  ║  🚀 브릿지 서버 실행 중                   ║" -ForegroundColor Green
Write-Host "  ║  키움 로그인 창이 곧 뜹니다               ║" -ForegroundColor Green
Write-Host "  ║  이 창을 닫지 마세요!                     ║" -ForegroundColor Green
Write-Host "  ╚══════════════════════════════════════════╝" -ForegroundColor Green
Write-Host ""

& $python bridge_server.py
