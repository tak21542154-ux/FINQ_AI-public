# OCX 통신 흐름 정밀 분석 v1
**작성일**: 2026-05-22 / **대상**: 알파시스템 데스크톱 ↔ Kiwoom OCX ↔ 사용자 매매 전체 파이프라인

---

## 1. 실제 아키텍처 다이어그램 (관찰된 흐름)

```
[사용자 클릭]
      │ React onClick (OrderPanel.tsx)
      ▼
┌─────────────────────────────────────────────────────────┐
│  Electron Renderer (Vite React, app.asar)               │
│  - HTTP POST → http://localhost:8000/api/order          │ (alpha-backend 경로)
│  - HTTP POST → http://localhost:5000/order/buy          │ (bridge 직접 경로 ─ 이중화)
│  - WS 구독   → ws://localhost:5001                      │
└────────────┬───────────────────────────────┬────────────┘
             │ (경로 A: 백엔드 경유)         │ (경로 B: 직접)
             ▼                                ▼
   ┌──────────────────┐            ┌──────────────────────┐
   │ alpha-backend    │ ──HTTP──▶ │ bridge_server.py     │
   │ FastAPI :8000    │            │ PyQt5 32-bit :5000   │
   │ realtime_quote_  │            │ + WS :5001 broadcast │
   │   streamer       │            │ + KiwoomOCX (QAxW)   │
   └──────────────────┘            └──────────┬───────────┘
                                              │ dynamicCall
                                              ▼
                                  KHOPENAPI.KHOpenAPICtrl.1 (ActiveX)
                                              │
                              ┌───────────────┼──────────────────┐
                              ▼               ▼                  ▼
                          opstarter.exe  opversionup.exe   ASTx/INISAFE
                          (실행기)        (자동 버전체크)   (보안 모듈 다운)
                              │               │                  │
                              └───────────────┴──────────────────┘
                                              │ TCP
                                              ▼
                                         키움 서버
                                              │
                            OnEventConnect / OnReceiveTrData
                            OnReceiveRealData / OnReceiveChejanData
                                              │
                                              ▼ _ws_broadcast()
                              asyncio.run_coroutine_threadsafe → ws clients
```

**핵심 파일**:
- `/home/kai4989/.openclaw/workspace/alpha_system/broker_bridge/bridge_server.py:153` `KiwoomOCX` class
- `/home/kai4989/.openclaw/workspace/alpha_system/broker_bridge/bridge_server.py:517` `login()` (5분 timeout × 3회)
- `/home/kai4989/.openclaw/workspace/alpha_system/broker_bridge/bridge_server.py:904` `_ws_broadcast()` (thread-safe)
- `/home/kai4989/.openclaw/workspace/alpha_system/alpha-backend/app/services/realtime_quote_streamer.py:39` `mark_bridge_live()` (bridge live → 네이버 폴링 skip)

---

## 2. 무한 업데이트 / OnEventConnect 미수신 원인 분석

### 원인 1: opversionup 팝업 미차단 → 무한 루프
`opversionup.exe` 가 버전 처리 팝업을 띄우면, **OCX 를 탑재한 프로그램이 모두 종료된 상태에서 [확인]을 눌러야** 정상 진행됨 ([wikidocs 85329](https://wikidocs.net/85329)). bridge_server.py 가 살아있는 상태로 [확인] 누르면 → 처리 미완료 → 다음 `CommConnect()` 마다 같은 팝업 재출현 → 무한 루프.

### 원인 2: ASTx/INISAFE 보안 모듈은 process-level singleton 이 아님
ASTx (AhnLab Safe Transaction) 는 [브라우저+키움 동시 실행 시 모듈을 재초기화](https://namu.wiki/w/AhnLab%20Safe%20Transaction)함. 사용자가 인터넷뱅킹/공인인증서 사이트 방문 → ASTx 핸들 점유 → 다음 키움 CommConnect 가 핸들 못 받음 → OnEventConnect 미발화.

### 원인 3: 32-bit Python 강제 의무
KHOPENAPI.KHOpenAPICtrl.1 은 32-bit OCX. **64-bit Python 에서는 setControl 은 성공한 듯 보이나 OnEventConnect 자체가 발화하지 않는 silent fail** ([wikidocs 4241](https://wikidocs.net/4241)). 현재 bridge 가 정말 32-bit 인지 startup 로그에 명시 안 됨.

### 원인 4: `QEventLoop.exec_()` blocking 중 메시지 펌프 부족
PyQt 의 QEventLoop 는 Qt 메시지만 처리하고 **COM 메시지(WM_COPYDATA 등)는 통과시키지 못함**. KOAPY 등 production wrapper 는 `pythoncom.PumpWaitingMessages()` 를 보조 타이머로 함께 돌림 ([breadum/kiwoom](https://github.com/breadum/kiwoom)). 현 코드는 QEventLoop 단독.

### 원인 5: 로그인 5분 timeout 누락 시 opstarter taskkill — 보안모듈 다운로드 중단
`bridge_server.py:546` 에서 timeout 시 `taskkill /F /IM opstarter.exe`. 사용자가 ASTx 다운로드 중이면 **반쯤 받은 보안 모듈이 corrupt → 다음 재시도도 실패** → 영구 무한 루프.

---

## 3. 즉시 적용 가능한 패치 5개

### 패치 1: 32-bit Python 검증 가드 (bridge_server.py:38 직후 삽입)
**우리 시스템 영향**: 64-bit 환경에서 silent fail 을 즉시 fatal 로 전환.
**reference**: [wikidocs 4241](https://wikidocs.net/4241)
**구체 변경**:
```python
import struct
if struct.calcsize("P") != 4:
    _log("[FATAL] 64-bit Python 감지. KHOPENAPI.KHOpenAPICtrl.1 은 32-bit 만 지원.")
    sys.exit(2)
_log(f"[bridge] 32-bit Python 확인 OK (pointer size={struct.calcsize('P')})")
```
**검증**: `python -c "import struct; print(struct.calcsize('P'))"` → `4`
**위험도**: 하

### 패치 2: pythoncom 메시지 펌프 보조 타이머 (KiwoomOCX.__init__ 끝부분)
**우리 시스템 영향**: COM 이벤트(OnEventConnect) 발화율 향상.
**reference**: [breadum/kiwoom Login 패턴](https://github.com/breadum/kiwoom/blob/main/tutorials/2.%20Login.py)
**구체 변경**:
```python
import pythoncom
def _pump_com():
    try: pythoncom.PumpWaitingMessages()
    except Exception: pass
    QTimer.singleShot(50, _pump_com)
QTimer.singleShot(50, _pump_com)
```
**검증**: 로그인 timeout 빈도 측정 (전후 비교)
**위험도**: 하

### 패치 3: opversionup 팝업 사전 자동 처리 (login() 호출 직전)
**우리 시스템 영향**: 무한 업데이트 사이클 차단.
**reference**: [sn1ezny/kiwoom_OpenAPI_Update](https://github.com/sn1ezny/kiwoom_OpenAPI_Update), KOAPY QDialogHandler
**구체 변경**:
```python
import subprocess
# 모든 OCX 호스트 종료 → opversionup 단독 실행 → 끝나면 bridge 재시작
subprocess.run(["taskkill", "/F", "/IM", "opstarter.exe"], capture_output=True, timeout=5)
subprocess.run(["taskkill", "/F", "/IM", "opversionup.exe"], capture_output=True, timeout=5)
time.sleep(1)
# pywinauto 로 opversionup 실행 + 확인 버튼 자동 클릭 (BLOCKING, 최대 90초)
# C:\OpenAPI\opversionup.exe 가 끝날 때까지 wait → 그 다음 KiwoomOCX() 생성
```
**검증**: `C:\OpenAPI\version.dat` mtime 이 갱신되는지 확인
**위험도**: 중 (pywinauto 의존 추가)

### 패치 4: WebSocket heartbeat + 클라이언트 측 exponential backoff
**우리 시스템 영향**: EXE ↔ bridge ws 가 따로 노는 문제. 30초 ping 없으면 클라이언트가 dead 판단.
**reference**: [dev.to robust ws reconnection](https://dev.to/hexshift/robust-websocket-reconnection-strategies-in-javascript-with-exponential-backoff-40n1)
**구체 변경**:
- bridge_server.py handler 내부: 30초 주기 `await websocket.ping()` (websockets lib 의 ping_interval=30, ping_timeout=10 옵션으로 한 줄)
- EXE 측 `useBridgeWS.ts`: `delay = Math.min(1000 * 2 ** attempt, 30000) + Math.random()*500` 재연결 + 메시지 큐 보존
**검증**: bridge 강제 재시작 시 EXE 가 5초 내 자동 재구독 + 누락 메시지 0
**위험도**: 하

### 패치 5: OnReceiveChejanData → ws push 경로에 sequence_no + ack
**우리 시스템 영향**: 매수 클릭 후 "체결 완료" 가 화면에 안 뜨는 문제 진단 가능.
**reference**: [Kite Connect WS streaming](https://kite.trade/docs/connect/v3/websocket/), CoinAPI 정규화 패턴
**구체 변경**:
- `_on_chejan_data` 마다 `seq = monotonic counter` 부여, `_ws_broadcast({"type":"chejan","seq":seq,"data":...})`
- 클라이언트가 마지막 seq 보다 1 큰 게 아니면 → `/chejan?since=<seq>` REST 로 누락분 backfill
**검증**: bridge log 의 seq 와 EXE devtools 의 마지막 수신 seq 일치 확인
**위험도**: 중

---

## 4. 장기 개선 — 새 아키텍처 제안

**4-A. KOAPY 스타일 gRPC 분리 (~3주)**: 32-bit OCX 를 [KOAPY](https://github.com/elbakramer/koapy) 처럼 gRPC 서버로 격리. 비즈니스 로직은 64-bit alpha-backend. 현재 3개 포트(5000/5001/8000) → 단일 8000.

**4-B. Kiwoom REST API 마이그레이션 (~3개월)**: [openapi.kiwoom.com](https://openapi.kiwoom.com/) 정식 REST 가 OCX 대체. opstarter/opversionup/ASTx/INISAFE **전부 제거**. Linux/Railway 24/7 가능. 한계: 초당 5건.

**4-C. KIS 듀얼 백엔드**: [python-kis](https://github.com/Soju06/python-kis) + [koreainvestment/open-trading-api](https://github.com/koreainvestment/open-trading-api) 로 키움 다운 시 자동 fallback.

**4-D. 양방향 RPC**: 단방향 ws broadcast + REST 명령 → Socket.IO 일원화. 매수 클릭 → ack → 체결 push 가 같은 connection.

---

## 5. 참고 reference

- [KOAPY (elbakramer/koapy)](https://github.com/elbakramer/koapy) — 32-bit OCX 를 gRPC 서버로 격리한 production-grade 패턴
- [breadum/kiwoom](https://github.com/breadum/kiwoom) — PumpWaitingMessages + QEventLoop 표준 결합 예제
- [sn1ezny/kiwoom_OpenAPI_Update](https://github.com/sn1ezny/kiwoom_OpenAPI_Update) — opversionup 자동 처리 (Go 구현, 참고용)
- [Kiwoom REST API 공식](https://openapi.kiwoom.com/) — OCX 대안, 미설치형 + Win/Mac/Linux 지원
- [python-kis (Soju06)](https://github.com/Soju06/python-kis) — KIS REST/WS production 라이브러리, Linux 24/7
- [koreainvestment/open-trading-api](https://github.com/koreainvestment/open-trading-api) — KIS 공식 샘플 (LLM-friendly)
- [wikidocs 4241 — 로그인 이벤트 처리](https://wikidocs.net/4241) — 32-bit Python 의무 + QEventLoop 표준 패턴
- [wikidocs 85329 — opversionup 처리](https://wikidocs.net/85329) — 버전 팝업 무한 루프 차단 절차
- [dev.to ws exponential backoff](https://dev.to/hexshift/robust-websocket-reconnection-strategies-in-javascript-with-exponential-backoff-40n1) — heartbeat + jitter 패턴
- [Kite Connect v3 WebSocket](https://kite.trade/docs/connect/v3/websocket/) — 매매 ack + 체결 push 통합 RPC 모델
- [QDialogHandler (KOAPY)](https://elbakramer.github.io/koapy/_modules/koapy/backend/kiwoom_open_api_plus/utils/pyside2/QDialogHandler.html) — pywinauto 기반 보안/버전 팝업 자동 dismiss
