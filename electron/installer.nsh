; ═══════════════════════════════════════════════════════════════════════════
; ALPHA System - All-in-One NSIS Installer
; 한국AI투자센터 | 알파시스템 데스크톱 클라이언트
;
; 설치 포함 내용:
;   1. ALPHA System Electron 앱
;   2. 키움 OpenAPI+ 자동 사일런트 설치
;   3. Python 3.10 32-bit Embeddable (내장)
;   4. PyQt5 + websockets + 의존성 (미리 번들링)
;   5. bridge_server.py (키움 브릿지)
;
; 고객 경험: EXE 더블클릭 → 설치 → 증권사 선택 → 로그인 → 바로 사용
; ═══════════════════════════════════════════════════════════════════════════

!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "WinVer.nsh"
!include "FileFunc.nsh"

; ─── Variables ─────────────────────────────────────────────────
Var BrokerSelection
Var BrokerDialog
Var BrokerRadioKiwoom
Var BrokerRadioEbest
Var BrokerRadioNH
Var BrokerRadioShinhan
Var BrokerLabel
Var BrokerDescLabel
Var KiwoomInstallNeeded
Var ProgressLabel

; ═══════════════════════════════════════════════════════════════
; MACROS
; ═══════════════════════════════════════════════════════════════

!macro customHeader
  !system "echo 'ALPHA System All-in-One Installer Build'"
!macroend

; ─── Pre-Init: Set defaults ───────────────────────────────────
!macro preInit
  SetRegView 64
  WriteRegExpandStr HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation "$PROGRAMFILES64\ALPHA System"
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\ALPHA System"
!macroend

; ═══════════════════════════════════════════════════════════════
; CUSTOM PAGES
; ═══════════════════════════════════════════════════════════════

; ─── Broker Selection Page ────────────────────────────────────
!macro customPageAfterLicense
  Page custom BrokerPageCreate BrokerPageLeave
!macroend

Function BrokerPageCreate
  ; Create custom dialog
  nsDialogs::Create 1018
  Pop $BrokerDialog
  ${If} $BrokerDialog == error
    Abort
  ${EndIf}

  ; Title
  ${NSD_CreateLabel} 0 0 100% 30u "증권사를 선택해 주세요"
  Pop $BrokerLabel
  CreateFont $0 "맑은 고딕" 14 700
  SendMessage $BrokerLabel ${WM_SETFONT} $0 1

  ; Description
  ${NSD_CreateLabel} 0 35u 100% 25u "선택한 증권사의 API가 자동으로 설치됩니다. 나중에 변경할 수 있습니다."
  Pop $BrokerDescLabel

  ; ─── Radio buttons with broker descriptions ─────────────────
  
  ; Kiwoom (default)
  ${NSD_CreateRadioButton} 20u 70u 90% 15u "키움증권 (영웅문)"
  Pop $BrokerRadioKiwoom
  ${NSD_SetState} $BrokerRadioKiwoom ${BST_CHECKED}

  ${NSD_CreateLabel} 40u 87u 80% 12u "• OpenAPI+ 시스템 트레이딩 지원 | 가장 안정적인 API"
  Pop $0

  ; eBest (future)
  ${NSD_CreateRadioButton} 20u 107u 90% 15u "LS증권 (eBest) — 준비 중"
  Pop $BrokerRadioEbest
  EnableWindow $BrokerRadioEbest 0  ; disabled

  ${NSD_CreateLabel} 40u 124u 80% 12u "• xingAPI 기반 | 곧 지원 예정"
  Pop $0

  ; NH (future)
  ${NSD_CreateRadioButton} 20u 144u 90% 15u "NH투자증권 — 준비 중"
  Pop $BrokerRadioNH
  EnableWindow $BrokerRadioNH 0

  ${NSD_CreateLabel} 40u 161u 80% 12u "• REST API 기반 | 곧 지원 예정"
  Pop $0

  ; Shinhan (future)
  ${NSD_CreateRadioButton} 20u 181u 90% 15u "신한투자증권 — 준비 중"
  Pop $BrokerRadioShinhan
  EnableWindow $BrokerRadioShinhan 0

  ${NSD_CreateLabel} 40u 198u 80% 12u "• REST API 기반 | 곧 지원 예정"
  Pop $0

  ; Bottom info box
  ${NSD_CreateGroupBox} 10u 220u 95% 42u "안내"
  Pop $0
  ${NSD_CreateLabel} 20u 234u 85% 20u "키움증권 계좌가 없으시면, 키움증권 홈페이지에서 비대면 계좌개설이 가능합니다."
  Pop $0

  nsDialogs::Show
FunctionEnd

Function BrokerPageLeave
  ; Read selection
  ${NSD_GetState} $BrokerRadioKiwoom $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $BrokerSelection "kiwoom"
  ${Else}
    StrCpy $BrokerSelection "kiwoom"  ; default fallback
  ${EndIf}

  ; Save broker selection to config
  FileOpen $0 "$INSTDIR\config\broker.txt" w
  FileWrite $0 $BrokerSelection
  FileClose $0
FunctionEnd

; ═══════════════════════════════════════════════════════════════
; MAIN INSTALL LOGIC
; ═══════════════════════════════════════════════════════════════

!macro customInstall
  ; ─── Step 1: Create directory structure ─────────────────────
  CreateDirectory "$INSTDIR\python-embed"
  CreateDirectory "$INSTDIR\bridge"
  CreateDirectory "$INSTDIR\config"
  CreateDirectory "$INSTDIR\logs"
  CreateDirectory "$INSTDIR\installer"

  DetailPrint ""
  DetailPrint "═══════════════════════════════════════════════"
  DetailPrint "  ALPHA System 설치를 시작합니다..."
  DetailPrint "═══════════════════════════════════════════════"
  DetailPrint ""

  ; ─── Step 2: Extract embedded Python 3.10 32-bit ────────────
  DetailPrint "📦 Python 런타임 설치 중..."
  SetOutPath "$INSTDIR\python-embed"
  File /r "${BUILD_RESOURCES_DIR}\python-embed\*.*"
  DetailPrint "  ✅ Python 3.10 (32-bit) 설치 완료"
  DetailPrint ""

  ; ─── Step 3: Extract bridge server + dependencies ───────────
  DetailPrint "📦 브릿지 서버 설치 중..."
  SetOutPath "$INSTDIR\bridge"
  File /r "${BUILD_RESOURCES_DIR}\bridge\*.*"
  DetailPrint "  ✅ 브릿지 서버 설치 완료"
  DetailPrint ""

  ; ─── Step 4: Install Kiwoom OpenAPI+ (silent) ───────────────
  DetailPrint "📦 키움 OpenAPI+ 설치 확인 중..."

  ; Check if Kiwoom OpenAPI is already installed
  StrCpy $KiwoomInstallNeeded "1"
  IfFileExists "$PROGRAMFILES\KHOpenAPI\khopenapi.ocx" 0 +2
    StrCpy $KiwoomInstallNeeded "0"
  IfFileExists "$PROGRAMFILES32\KHOpenAPI\khopenapi.ocx" 0 +2
    StrCpy $KiwoomInstallNeeded "0"

  ; Check registry for Kiwoom OpenAPI
  ReadRegStr $0 HKLM "SOFTWARE\Kiwoom\OpenAPI" "InstallPath"
  ${If} $0 != ""
    StrCpy $KiwoomInstallNeeded "0"
  ${EndIf}

  ${If} $KiwoomInstallNeeded == "1"
    DetailPrint "  ⏳ 키움 OpenAPI+를 설치합니다..."
    DetailPrint "  (키움증권 로그인이 필요할 수 있습니다)"
    DetailPrint ""

    ; Extract Kiwoom installer
    SetOutPath "$INSTDIR\installer"
    File "${BUILD_RESOURCES_DIR}\installer\OpenAPISetup.exe"

    ; Run Kiwoom OpenAPI installer
    ; /S = Silent mode (NSIS-based installers)
    ; Note: Kiwoom installer may still show login dialog
    ExecWait '"$INSTDIR\installer\OpenAPISetup.exe" /S' $0

    ${If} $0 == 0
      DetailPrint "  ✅ 키움 OpenAPI+ 설치 완료"
    ${Else}
      DetailPrint "  ⚠️ 키움 OpenAPI+ 설치 중 문제 발생 (코드: $0)"
      DetailPrint "  → 수동 설치가 필요할 수 있습니다"
      DetailPrint "  → 키움증권 홈페이지: https://www.kiwoom.com"

      ; Show message box for manual install guidance
      MessageBox MB_OK|MB_ICONINFORMATION \
        "키움 OpenAPI+ 자동 설치에 실패했습니다.$\n$\n\
        ALPHA System 설치는 계속됩니다.$\n\
        키움증권 홈페이지에서 OpenAPI+를 수동으로 설치해주세요.$\n$\n\
        https://www.kiwoom.com → 트레이딩 → Open API+" \
        /SD IDOK
    ${EndIf}
    DetailPrint ""
  ${Else}
    DetailPrint "  ✅ 키움 OpenAPI+ 이미 설치되어 있습니다"
    DetailPrint ""
  ${EndIf}

  ; ─── Step 5: Register Kiwoom OCX if needed ──────────────────
  DetailPrint "🔧 COM 컴포넌트 등록 중..."
  IfFileExists "$PROGRAMFILES32\KHOpenAPI\khopenapi.ocx" 0 +2
    nsExec::ExecToLog 'regsvr32 /s "$PROGRAMFILES32\KHOpenAPI\khopenapi.ocx"'
  IfFileExists "$PROGRAMFILES\KHOpenAPI\khopenapi.ocx" 0 +2
    nsExec::ExecToLog 'regsvr32 /s "$PROGRAMFILES\KHOpenAPI\khopenapi.ocx"'
  DetailPrint "  ✅ COM 등록 완료"
  DetailPrint ""

  ; ─── Step 6: Create bridge startup batch file ───────────────
  DetailPrint "🔧 브릿지 서버 설정 중..."
  FileOpen $0 "$INSTDIR\bridge\start_bridge.bat" w
  FileWrite $0 '@echo off$\r$\n'
  FileWrite $0 'title ALPHA Bridge Server$\r$\n'
  FileWrite $0 'cd /d "$INSTDIR\bridge"$\r$\n'
  FileWrite $0 '"$INSTDIR\python-embed\python.exe" bridge_server.py --ws$\r$\n'
  FileClose $0
  DetailPrint "  ✅ 브릿지 서버 설정 완료"
  DetailPrint ""

  ; ─── Step 7: Write config file ──────────────────────────────
  DetailPrint "🔧 설정 파일 생성 중..."
  FileOpen $0 "$INSTDIR\config\alpha.json" w
  FileWrite $0 '{$\r$\n'
  FileWrite $0 '  "version": "${VERSION}",$\r$\n'
  FileWrite $0 '  "broker": "$BrokerSelection",$\r$\n'
  FileWrite $0 '  "bridge": {$\r$\n'
  FileWrite $0 '    "host": "127.0.0.1",$\r$\n'
  FileWrite $0 '    "port": 5000,$\r$\n'
  FileWrite $0 '    "ws_port": 5001,$\r$\n'
  FileWrite $0 '    "auto_start": true$\r$\n'
  FileWrite $0 '  },$\r$\n'
  FileWrite $0 '  "server": {$\r$\n'
  FileWrite $0 '    "url": "https://alpha-system-backend.onrender.com"$\r$\n'
  FileWrite $0 '  },$\r$\n'
  FileWrite $0 '  "python": {$\r$\n'
  FileWrite $0 '    "path": "$INSTDIR\\python-embed\\python.exe"$\r$\n'
  FileWrite $0 '  }$\r$\n'
  FileWrite $0 '}$\r$\n'
  FileClose $0
  DetailPrint "  ✅ 설정 파일 생성 완료"
  DetailPrint ""

  ; ─── Step 8: Create desktop shortcut ────────────────────────
  CreateShortCut "$DESKTOP\ALPHA System.lnk" "$INSTDIR\ALPHA System.exe" "" "$INSTDIR\ALPHA System.exe" 0
  DetailPrint "  ✅ 바탕화면 바로가기 생성"

  ; ─── Step 9: Clean up installer files ───────────────────────
  ; Keep installer dir small — remove Kiwoom setup after install
  Delete "$INSTDIR\installer\OpenAPISetup.exe"
  RMDir "$INSTDIR\installer"

  ; ─── Done ───────────────────────────────────────────────────
  DetailPrint ""
  DetailPrint "═══════════════════════════════════════════════"
  DetailPrint "  ✅ ALPHA System 설치가 완료되었습니다!"
  DetailPrint "═══════════════════════════════════════════════"
  DetailPrint ""
  DetailPrint "  바탕화면의 'ALPHA System' 아이콘을 클릭하여"
  DetailPrint "  프로그램을 실행하세요."
  DetailPrint ""
!macroend

; ═══════════════════════════════════════════════════════════════
; UNINSTALL
; ═══════════════════════════════════════════════════════════════

!macro customUnInstall
  ; Stop bridge server if running
  nsExec::ExecToLog 'taskkill /f /im python.exe /fi "WINDOWTITLE eq ALPHA Bridge*"'

  ; Clean up config and logs
  RMDir /r "$INSTDIR\config"
  RMDir /r "$INSTDIR\logs"
  RMDir /r "$INSTDIR\python-embed"
  RMDir /r "$INSTDIR\bridge"

  ; Remove registry entries
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ALPHASystem"

  ; Remove shortcuts
  Delete "$DESKTOP\ALPHA System.lnk"

  ; Note: We do NOT uninstall Kiwoom OpenAPI+ — user may need it for other programs

  DetailPrint ""
  DetailPrint "ALPHA System이 제거되었습니다."
  DetailPrint "키움 OpenAPI+는 별도로 제거하지 않았습니다."
  DetailPrint ""
!macroend
