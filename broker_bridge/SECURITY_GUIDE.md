# 키움 증권 보안 모듈 충돌 회피 가이드

## 🛡️ 문제 상황

키움 OpenAPI 사용 시 **ASTx**(안랩) 및 **nProtect** 보안 모듈이 자동 설치되며, 이들이 다음 충돌을 일으킴:

1. **Python 프로세스 차단**: 보안 모듈이 python.exe를 악성 프로그램으로 오탐지
2. **OCX 로드 실패**: QAxWidget 초기화 시 보안 모듈이 COM 객체 생성 차단
3. **로그인 Hang**: 보안 모듈 업데이트 다운로드 중 UI 멈춤 (2분+ 무응답)
4. **메모리 누수**: nProtect 프로세스가 메모리를 점유하고 해제하지 않음

---

## ✅ 해결 방법

### 1. 보안 모듈 예외 등록 (필수)

#### ASTx (안랩)
1. `C:\Program Files\AHNLAB\ASTx` 폴더 이동
2. `ASTxTray.exe` 우클릭 → 관리자 권한 실행
3. **설정 → 프로세스 제외 → 추가**
   - `C:\Users\<사용자명>\AppData\Local\Programs\Python\Python311\python.exe`
   - `C:\Windows\System32\pythonw.exe`

#### nProtect KeyCrypt
1. 작업 표시줄 알림 영역에서 nProtect 아이콘 우클릭
2. **환경 설정 → 프로세스 예외 등록**
   - 위와 동일한 Python 경로 추가

---

### 2. 키움 OpenAPI+ 재설치 (OCX 등록 초기화)

증상이 지속되면 OpenAPI+ 완전 제거 후 재설치:

```bash
# 1. 제어판에서 "Kiwoom OpenAPI+" 제거
# 2. 레지스트리 정리 (관리자 권한 cmd)
reg delete "HKEY_CLASSES_ROOT\KHOPENAPI.KHOpenAPICtrl.1" /f
reg delete "HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\KHOPENAPI" /f

# 3. 잔여 파일 삭제
rmdir /s /q "C:\OpenAPI+"
rmdir /s /q "C:\KiwoomFlash3"

# 4. 키움 홈페이지에서 최신 버전 재설치
# https://www.kiwoom.com/h/customer/download/VOpenApiInfoView
```

---

### 3. OCX 로드 검증 (Python 테스트)

재설치 후 OCX가 정상 등록되었는지 확인:

```python
from PyQt5.QtWidgets import QApplication
from PyQt5.QAxContainer import QAxWidget

app = QApplication([])
ocx = QAxWidget()

try:
    ocx.setControl("KHOPENAPI.KHOpenAPICtrl.1")
    print("✅ OCX 로드 성공")
except Exception as e:
    print(f"❌ OCX 로드 실패: {e}")
    print("→ 보안 모듈 예외 등록 확인 필요")
```

---

### 4. 로그인 Hang 방지 (COM 메시지 펌프)

보안 모듈 업데이트 다운로드 중 UI 블록을 방지하려면 `pythoncom` 메시지 펌프 사용:

```python
# bridge_server.py에 이미 적용됨 (v3.1 패치)
import pythoncom
from PyQt5.QtCore import QTimer

def _pump_com():
    try:
        pythoncom.PumpWaitingMessages()
    except:
        pass
    QTimer.singleShot(50, _pump_com)

QTimer.singleShot(50, _pump_com)
```

---

### 5. 메모리 누수 모니터링

nProtect 프로세스가 메모리 과다 점유 시 주기적 재시작:

```bash
# 작업 스케줄러로 매일 새벽 3시 자동 재시작 설정
schtasks /create /tn "KiwoomRestart" /tr "taskkill /f /im opstarter.exe && ping 127.0.0.1 -n 5 > nul && C:\OpenAPI+\opstarter.exe" /sc daily /st 03:00
```

---

## 📋 체크리스트

실전 배포 전 반드시 확인:

- [ ] ASTx 프로세스 예외 등록 (python.exe, pythonw.exe)
- [ ] nProtect 프로세스 예외 등록
- [ ] OpenAPI+ 최신 버전 설치 확인
- [ ] OCX 로드 테스트 (python 스크립트 실행)
- [ ] COM 메시지 펌프 활성화 (bridge_server.py 확인)
- [ ] 메모리 모니터링 (Task Manager에서 nProtect 확인)

---

## 🚨 긴급 대응

운영 중 보안 모듈 충돌 발생 시:

1. **즉시 조치**: 작업 관리자에서 `ASTxSvc.exe`, `npkcmsvc.exe` 프로세스 강제 종료
2. **임시 우회**: Windows 방화벽 예외 규칙 추가 (python.exe 허용)
3. **재시작**: Bridge 프로세스 재시작 전 보안 모듈 프로세스 정리
4. **장기 대응**: 키움 REST API 마이그레이션 (보안 모듈 불필요)

---

## 📚 참고 자료

- 키움 OpenAPI+ 매뉴얼: https://www.kiwoom.com/h/customer/download/VOpenApiInfoView
- Python COM 연동: https://github.com/mhammond/pywin32
- 보안 모듈 이슈: https://github.com/breadum/kiwoom/issues

---

**마지막 업데이트**: 2025-05-25  
**버전**: v3.1 긴급 패치  
**작성자**: Hermes (JARVIS)
