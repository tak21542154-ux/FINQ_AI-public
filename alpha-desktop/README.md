# 알파시스템 데스크톱 앱

> v9 멀티 자산군 시스템트레이딩 클라이언트 (Electron + React + Vite + TypeScript)

## 빠른 실행 (사용자)

### Windows 설치
- **`AlphaSystem-Desktop-Setup.exe`** 더블클릭 (NSIS 인스톨러, 222KB)
  - SmartScreen 경고 → "추가 정보" → "실행"
  - 설치 위치 선택 후 진행
  - 바탕화면/시작 메뉴에 "알파시스템" 아이콘 생성

### Portable (설치 불필요)
- **`AlphaSystem-Desktop-Portable-v5.zip`** (108MB) 압축 해제
- `win-unpacked\알파시스템.exe` 더블클릭

### 버전 이력
- **v5** (최신): 액션 버튼/입력 포커스/링크 모두 ALPHA-LABEL 빨강 일관
- v4: 메인 컴포넌트 전체 blue → alpha
- v3: LoginScreen ALPHA-LABEL 톤 (α 로고 + 빨간 그라데이션)
- v2: Mock fallback (백엔드 없어도 데모 데이터)
- v1: tailwind 컬러 시스템 ALPHA 통일

## 개발 (개발자)

### 의존성 설치
```bash
cd /home/kai4989/.openclaw/workspace/alpha_system/alpha-desktop
npm install
```

### 개발 서버
```bash
npm run dev      # vite + electron 동시 실행
```

### 프로덕션 빌드
```bash
# 1) Vite 번들
./node_modules/.bin/vite build

# 2) Electron 패키징 (Windows)
CSC_IDENTITY_AUTO_DISCOVERY=false ./node_modules/.bin/electron-builder \
    --win zip --x64 \
    --config.win.signAndEditExecutable=false

# 결과: release/알파시스템-1.0.0-win.zip (108MB)
```

### NSIS Setup.exe 빌드 (wine 필요)
```bash
# WSL 에서는 wine 미설치로 NSIS 실패 → zip 만 가능
# Windows PowerShell 에서 직접 실행:
npm run build:win
# 결과: release/알파시스템 Setup 1.0.0.exe
```

## 구조

```
src/
├── api/              # backend.ts (REST), bridge.ts (키움 OCX WS), mock.ts (fallback)
├── components/
│   ├── trading/      # 호가/차트/주문/포트폴리오/SNIPER/예약매매/통합대시보드
│   ├── login/        # Step1/Step2/Step3
│   └── modals/       # 전략/백테스트/Telegram/CryptoExchange/InstanceAdd
├── hooks/            # useBridgeWS, useBackendWS, useInstanceHydrate, ...
├── screens/          # LoginScreen, TradingScreen, TrainingSystem
├── store/            # useAppStore (Zustand)
└── types/            # TradingInstance, Stock, OrderBook, ...

electron/             # main.ts (Electron main process)
public/icon.ico       # ALPHA-LABEL α 로고
```

## 컬러 시스템 (ALPHA-LABEL)

| 토큰 | 값 | 용도 |
|---|---|---|
| `alpha` | `#FF231F` | α 로고, 액션 버튼, 입력 포커스 |
| `alpha-dark` | `#c41b19` | hover 상태 |
| `beige` | `#a89478` | 보조 버튼 (KRX 표준 단축키 색) |
| `profit` | `#FF231F` | 수익/상승 (KRX) |
| `loss` | `#3691FF` | 손실/하락 (KRX) |
| `warn` | `#FFD60A` | 경고/모의 |
| `success` | `#4CD964` | 확정/체결 |
| `navy-800` | `#1a1a2e` | 배경 |
| `navy-700` | `#2a2a4a` | 카드 |
| `navy-600` | `#3a3a5a` | 경계선 |

## 백엔드 연결

- 기본 URL: `http://localhost:8000` (개발) / `https://api.alphasystem.kr` (운영)
- 백엔드 미가동 시 자동 Mock fallback (4개 데모 인스턴스)
- `useInstanceHydrate.ts` 가 백엔드 응답 실패 시 `api/mock.ts` 사용

## 안전 기능

- **라이센스 만료 카운트다운**: TitleBar 우측 (D-3 / 오늘 만료 / D+5)
- **백엔드 미연결 알림**: Toast (조용히 mock 모드로 전환)
- **자동 재시작**: Electron 크래시 시 (TODO: electron-updater 통합)

## 라이센스

© 2026 Alpha System. All rights reserved.
