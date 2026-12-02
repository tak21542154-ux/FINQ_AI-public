# capture_screen.ps1 — 화면을 주기적으로 캡처해 파일로 남긴다.
#
# ★왜 필요한가★ 에이전트(클로드) 세션은 대화형 데스크톱에 접근할 수 없어
# CopyFromScreen 이 "핸들이 잘못되었습니다" 로 실패하고 백지 이미지가 나온다.
# 반면 **회장님이 로그인한 세션**에서 도는 작업은 정상적으로 캡처된다.
# 그래서 캡처는 이 스크립트가 하고, 에이전트는 저장된 파일만 읽는다.
#
# 용도: 구 알파시스템(ALPHA-LABEL)이 매매 중에 화면이 어떻게 바뀌는지 남겨,
#       신버전 구현의 근거로 삼는다. 로그에 안 남는 것(갱신 순서·화면 반응)이 보인다.
#
# 실행:
#   pwsh -File scripts\capture_screen.ps1                     # 기본 30초 간격, 8시간
#   pwsh -File scripts\capture_screen.ps1 -IntervalSec 10 -Hours 2
#   pwsh -File scripts\capture_screen.ps1 -Once               # 1장만 (동작 확인용)
param(
    [int]$IntervalSec = 30,
    [double]$Hours = 8,
    [string]$OutDir = "E:\FINQ_AI\_screencap",
    [switch]$Once
)

Add-Type -AssemblyName System.Windows.Forms, System.Drawing

if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Force $OutDir | Out-Null }

function Save-Screen {
    param([string]$Path)
    $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
        $g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)
        # 원본 해상도(4920x2347)는 한 장에 2MB 가 넘는다. 폭 1920 으로 줄여도
        # 숫자·글자는 충분히 읽히고 용량은 1/4 로 준다.
        $scale = [Math]::Min(1.0, 1920 / $b.Width)
        if ($scale -lt 1.0) {
            $w = [int]($b.Width * $scale); $h = [int]($b.Height * $scale)
            $small = New-Object System.Drawing.Bitmap $w, $h
            $sg = [System.Drawing.Graphics]::FromImage($small)
            $sg.InterpolationMode = 'HighQualityBicubic'
            $sg.DrawImage($bmp, 0, 0, $w, $h)
            $small.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
            $sg.Dispose(); $small.Dispose()
        } else {
            $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
        }
        return $true
    } catch {
        Write-Host "캡처 실패: $($_.Exception.Message)"
        return $false
    } finally {
        $g.Dispose(); $bmp.Dispose()
    }
}

if ($Once) {
    $p = Join-Path $OutDir ("test_" + (Get-Date -Format "yyyyMMdd_HHmmss") + ".png")
    if (Save-Screen $p) {
        $len = (Get-Item $p).Length
        "저장: $p ({0:N0} 바이트)" -f $len
        # ★백지 판별★ 데스크톱 접근이 안 되면 단색 이미지가 나오고 PNG 압축률이
        #   극단적으로 높아 파일이 아주 작다. 100KB 미만이면 의심한다.
        if ($len -lt 100000) { "  경고: 파일이 너무 작다 — 백지일 가능성(데스크톱 접근 불가)" }
        else { "  정상 캡처로 보인다" }
    }
    exit 0
}

$deadline = (Get-Date).AddHours($Hours)
$n = 0
"캡처 시작 — ${IntervalSec}초 간격, $Hours 시간, 저장 위치: $OutDir"
while ((Get-Date) -lt $deadline) {
    $p = Join-Path $OutDir ((Get-Date -Format "yyyyMMdd_HHmmss") + ".png")
    if (Save-Screen $p) { $n++ }
    Start-Sleep -Seconds $IntervalSec
}
"캡처 종료 — $n 장"
