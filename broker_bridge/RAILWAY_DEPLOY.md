# Railway 배포 가이드

## 🚀 배포 구조

```
[Windows 로컬 머신]                  [Railway Cloud]
키움 OCX 브릿지                      프록시 서버
bridge_server.py                    (REST 엔드포인트만)
(실제 주문 실행)                     
       ↑                                   ↑
       └─────── WebSocket ─────────────────┘
              wss://bridge.railway.app
```

**핵심 전략**: 
- Windows 로컬에서 OCX 직접 구동
- Railway는 외부 접근용 프록시 역할만 수행
- 실제 주문은 WebSocket으로 로컬 전달

---

## 📋 배포 단계

### 1. Railway 프로젝트 생성

```bash
# Railway CLI 설치
npm install -g @railway/cli

# 로그인
railway login

# 프로젝트 생성
cd ~/.openclaw/workspace/alpha_system/broker_bridge
railway init
railway link
```

### 2. 환경변수 설정

Railway 대시보드에서 설정:

```
TELEGRAM_BOT_TOKEN=<발급받은 봇 토큰 — Railway 환경변수에만 넣는다>
TELEGRAM_CHAT_ID=545308521
LOCAL_BRIDGE_URL=ws://로컬Windows머신IP:5001
```

### 3. 배포

```bash
railway up
```

---

## 🔧 로컬 Windows 설정

### bridge_server.py 수정 (프록시 연동)

```python
# bridge_server.py 최상단 추가
RAILWAY_PROXY = os.getenv("RAILWAY_PROXY_URL", None)

if RAILWAY_PROXY:
    # Railway 프록시에 연결하여 외부 요청 수신
    async def connect_to_proxy():
        uri = f"{RAILWAY_PROXY}/ws"
        async with websockets.connect(uri) as websocket:
            async for message in websocket:
                # Railway에서 받은 명령을 로컬 OCX로 실행
                handle_proxy_command(message)
```

### Windows 방화벽 설정

```powershell
# 5001 포트 외부 접근 허용
New-NetFirewallRule -DisplayName "Alpha Bridge WS" -Direction Inbound -LocalPort 5001 -Protocol TCP -Action Allow
```

### 자동 시작 설정

```powershell
# 작업 스케줄러 등록
schtasks /create /tn "AlphaBridge" /tr "C:\Python311\python.exe C:\FINQ_AI\broker_bridge\bridge_server.py --ws" /sc onstart /ru SYSTEM
```

---

## ⚠️ 보안 고려사항

1. **WebSocket 인증**: 토큰 기반 인증 추가 필요
2. **IP 화이트리스트**: Railway IP만 허용
3. **SSL/TLS**: wss:// 필수 (Railway 자동 제공)

---

## 📊 모니터링

### Railway 대시보드
- CPU/메모리 사용량
- WebSocket 연결 상태
- 에러 로그

### 로컬 Windows
- `bridge_server.py` 로그 파일
- Windows 작업 관리자 (python.exe 프로세스)
- 텔레그램 알림 (에러 발생 시 자동 전송)

---

## 🚨 장애 대응

**증상**: Railway 프록시 다운
- **조치**: 로컬 브릿지는 계속 작동 (주문 실행 가능)
- **영향**: 외부에서 REST API 접근 불가

**증상**: Windows 로컬 브릿지 다운
- **조치**: 작업 스케줄러 자동 재시작 (1분 대기 후)
- **영향**: 실제 주문 실행 불가 (치명적)

---

## 💰 비용

- Railway Starter: $5/월 (500시간 무료)
- Windows 로컬 전기세: ~$10/월

**대안**: AWS EC2 Windows 인스턴스 ($30/월)

---

**작성일**: 2026-05-25  
**담당**: Hermes (JARVIS)
