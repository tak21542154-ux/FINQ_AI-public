# ALPHA System - Electron Desktop Client (All-in-One)

> 고객은 EXE 하나만 설치하면 끝. AI 기반 시스템 트레이딩 데스크톱 클라이언트.

## 📦 설치파일에 포함되는 것

| 구성 요소 | 설명 | 사이즈 |
|-----------|------|--------|
| Electron App | ALPHA 웹 트레이딩 UI | ~120MB |
| Python 3.10 32-bit | 키움 브릿지 런타임 | ~15MB |
| PyQt5 + websockets | Python 의존성 (번들) | ~80MB |
| bridge_server.py | 키움 증권 연동 서버 | ~15KB |
| 키움 OpenAPI+ | 증권사 API (자동 설치) | ~30MB |

**Total: ~250MB (NSIS 압축 후 ~150MB)**

## 🎯 고객 설치 플로우

```
AlphaSystem-Setup.exe 더블클릭
  │
  ├─ 1. 라이선스 동의
  ├─ 2. 설치 경로 선택 (기본: C:\AlphaSystem)
  ├─ 3. 증권사 선택 (키움증권 / LS증권 등)
  ├─ 4. "설치 중..." (자동)
  │     ├─ Python 32-bit 설치
  │     ├─ 키움 OpenAPI+ 자동 설치
  │     ├─ 브릿지 서버 설정
  │     └─ 바탕화면 바로가기 생성
  ├─ 5. 설치 완료!
  │
  └─ 바탕화면 "ALPHA System" 클릭
       ├─ bridge_server.py 자동 실행 (백그라운드)
       ├─ 키움 로그인 창 표시
       └─ ALPHA 트레이딩 UI 로딩
```

## 🏗️ 디렉토리 구조

```
FINQ_AI/
├── package.json                    # Electron 루트 패키지
├── electron-builder.yml            # 빌드 설정 (NSIS All-in-One)
├── LICENSE.txt                     # 사용권 계약
│
├── electron/
│   ├── main.js                     # 메인 프로세스 (Python/Bridge 관리)
│   ├── preload.js                  # contextBridge API
│   ├── offline.html                # 오프라인 폴백
│   ├── installer.nsh               # NSIS 커스텀 (증권사 선택 + 자동설치)
│   └── assets/
│       ├── icon.svg / .png / .ico  # 앱 아이콘
│       └── generate-icons.js       # 아이콘 생성 스크립트
│
├── build-resources/                # 빌드 시 번들되는 리소스
│   ├── python-embed/               # Python 3.10 32-bit embeddable
│   │   ├── python.exe
│   │   ├── Lib/site-packages/      # PyQt5, websockets 등
│   │   └── ...
│   ├── bridge/
│   │   └── bridge_server.py        # 키움 브릿지 서버
│   ├── installer/
│   │   └── OpenAPISetup.exe        # 키움 OpenAPI+ 설치파일
│   └── config/
│       └── alpha.json              # 기본 설정
│
├── scripts/
│   ├── prepare-build.js            # 빌드 준비 (Python 다운로드 등)
│   └── build-windows.bat           # Windows 빌드 원클릭
│
├── broker_bridge/                  # 브릿지 서버 소스
│   └── bridge_server.py
└── alpha-web-trading/              # Next.js 웹 앱 (Railway 배포)
```

## 🚀 빌드 방법

### 자동 빌드 (Windows)

```batch
scripts\build-windows.bat
```

### 수동 빌드

```bash
# 1. npm 의존성 설치
npm install

# 2. 빌드 리소스 준비 (Python 다운로드, 의존성 설치)
npm run build:prepare

# 3. 키움 OpenAPI+ 설치파일 복사
# build-resources/installer/OpenAPISetup.exe

# 4. EXE 빌드
npm run build:win

# 출력: dist-electron/AlphaSystem-Setup-1.0.0.exe
```

## ⚙️ 설치 후 디렉토리 (고객 PC)

```
C:\AlphaSystem\
├── ALPHA System.exe          # 메인 앱
├── python-embed\             # Python 런타임 (내장)
│   ├── python.exe
│   └── Lib/site-packages/
├── bridge\                   # 브릿지 서버
│   ├── bridge_server.py
│   └── start_bridge.bat
├── config\
│   ├── alpha.json            # 설정
│   └── broker.txt            # 증권사 선택
├── logs\                     # 로그
└── resources\                # Electron 리소스
```

## 🔐 보안

- `contextIsolation: true` — 프로세스 격리
- `nodeIntegration: false` — 렌더러 Node.js 차단
- `preload.js` — 최소한의 API만 노출
- 관리자 권한 — Kiwoom OCX 등록에만 사용
- 외부 링크 → 기본 브라우저

## 📋 빌드 전 체크리스트

- [ ] `build-resources/installer/OpenAPISetup.exe` 배치
- [ ] `electron/assets/icon.png` (512x512) 실제 로고로 교체
- [ ] `electron/assets/icon.ico` (256x256) 생성
- [ ] `package.json` 버전 업데이트
- [ ] `LICENSE.txt` 내용 확인
- [ ] Railway 배포 URL 동작 확인
- [ ] Windows 32-bit 환경에서 테스트
