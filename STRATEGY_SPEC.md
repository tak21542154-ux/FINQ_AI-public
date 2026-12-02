# 알파시스템 전략매매 구조 v1.0
> 작성: 메인에이전트 (2026-03-28 토니 지시)
> 메인 전략(원본 로직) + 서브 전략(확장) 분리

---

## 1. 전체 구조

```
📊 전략매매
├── 🔴 메인 전략 (원본 알파시스템 로직 — 핵심)
│   ├── 매수전략: dgap + 차수(1~10) + 배수(multi) + 분할매수
│   └── 매도전략: 목표수익 + 절반매도 + 보유선 + 손절
│
└── 🔵 서브 전략 (확장 — 별도 메뉴)
    ├── 모멘텀
    ├── 손절추적 (트레일링 스탑)
    ├── 그리드
    └── DCA (적립식)
```

---

## 2. 🔴 메인 전략 (원본 로직 — 최우선)

### 2-1. 매수전략

| 파라미터 | 설명 | 기본값 | 범위 |
|----------|------|--------|------|
| **dgap** | 기준가 대비 하락폭 (다음 차수 진입) | -5% | -1% ~ -20% |
| **multi** | 배수 (3차부터 증가) | 1→1→4→4... | 1~10 |
| **limit_step** | 최대 차수 | 3차 | 1~10차 |
| **bsec** | 분할매수 간격 | 10초 | 1~60초 |
| **bcnt** | 분할매수 횟수 | 10회 | 1~50회 |
| **pd_amt** | 1회 매수금액 | 500,000원 | 10만~1억 |

### 2-2. 매도전략 (차수별 설정)

| 파라미터 | 설명 | 기본값 | 범위 |
|----------|------|--------|------|
| **target** | 목표수익률 | 1~2차: 5%, 3차~: 2~3% | 0.5%~50% |
| **target_gravity** | 절반매도 기준 | 50% (목표 50% 도달 시 절반) | 0~100% |
| **ssec** | 분할매도 간격 | 10초 | 1~60초 |
| **scnt** | 분할매도 횟수 | 5회 | 1~50회 |
| **holdv** | 보유선 | -3% | 0%~-20% |
| **cut** | 손절선 | -7% | -1%~-50% |

### 2-3. 차수별 동작 흐름

```
종목 선택 → 1차 매수 (pd_amt × multi × 분할)
    ↓ 기준가 대비 dgap% 하락
2차 매수 (pd_amt × multi × 분할)
    ↓ 기준가 대비 dgap% 하락
3차 매수 (pd_amt × 4배수 × 분할)  ← 3차부터 배수 증가
    ↓ ...최대 limit_step차까지

매도 조건:
- 평균매수가 대비 target% 도달 → 분할매도
- target_gravity 50% 도달 → 절반 먼저 매도
- holdv 이탈 → 다음 차수 진행
- cut 이탈 → 전량 손절
```

### 2-4. UI — 전략매매 패널 (StrategyPanel.tsx 개선)

```
┌─────────────────────────────────────────┐
│ ⚡ 전략매매 — DS단석 (017860)           │
├─────────────────────────────────────────┤
│ [매수전략]                              │
│  하락폭: -4%  |  배수: 1배수  |  3차    │
│  분할: 10초 × 10회  |  1회금: 80만원    │
│  [AI] [연속매수금지]                    │
│                                         │
│ [매도전략] — 차수별 탭 (1차|2차|3차|...) │
│  목표: 5%  |  절반매도: 50%             │
│  보유선: -3%  |  손절: -7%              │
│  분할: 10초 × 5회                       │
├─────────────────────────────────────────┤
│ [보유현황]                              │
│  수량: 262주  |  평균: 19,415원         │
│  손익: -1.94%  |  3/3 진행중            │
├─────────────────────────────────────────┤
│ [차수별 테이블]                         │
│  차수 | 매수가   | 수량 | 매입금       │
│  1차  | 19,814  | 131  | 2,595,640    │
│  2차  | 19,415  | 262  | 5,086,920    │
│  3차  | 18,640  | 262  | 4,883,680    │
│  합계 | 19,027  | 524  | 9,970,600    │
├─────────────────────────────────────────┤
│ 예상손절: 17,700원  |  총투입: 9,972,000│
│ [전략실행] [정지] [설정]                │
└─────────────────────────────────────────┘
```

### 2-5. DB 스키마 (tb_multi 동일)

```sql
CREATE TABLE alpha_strategy_main (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shcode VARCHAR(10) NOT NULL,          -- 종목코드
    hname VARCHAR(50) DEFAULT '',         -- 종목명
    pd_amt INTEGER DEFAULT 500000,        -- 1회 매수금액
    dgap REAL DEFAULT 5.0,               -- 하락폭 %
    multi INTEGER DEFAULT 1,             -- 기본 배수
    limit_step INTEGER DEFAULT 3,        -- 최대 차수
    target REAL DEFAULT 5.0,             -- 목표수익률
    target_gravity INTEGER DEFAULT 50,   -- 절반매도 기준
    holdv REAL DEFAULT -3.0,             -- 보유선
    cut REAL DEFAULT -7.0,               -- 손절선
    bsec INTEGER DEFAULT 10,             -- 분할매수 간격(초)
    bcnt INTEGER DEFAULT 10,             -- 분할매수 횟수
    ssec INTEGER DEFAULT 10,             -- 분할매도 간격(초)
    scnt INTEGER DEFAULT 5,              -- 분할매도 횟수
    step INTEGER DEFAULT 0,              -- 현재 차수
    step_data TEXT DEFAULT '[]',         -- 차수별 매수 내역 JSON
    step_stg TEXT DEFAULT '[]',          -- 1~10차 차수별 전략 JSON
    status VARCHAR(20) DEFAULT 'ready',  -- ready/running/stopped/completed
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## 3. 🔵 서브 전략 (별도 메뉴)

기존 StrategyConfigModal.tsx의 기능을 **서브 전략** 메뉴로 분리.

### 3-1. 서브 전략 종류

| 전략 | 설명 | 기존 파일 |
|------|------|-----------|
| **모멘텀** | RSI/MACD/EMA 기반 매매 | StrategyConfigModal.tsx |
| **손절추적** | 트레일링 스탑 (고점 대비 N% 하락 시 매도) | StrategyConfigModal.tsx |
| **그리드** | 가격 범위 내 N등분 분할매매 | coin_strategy_engine.py |
| **DCA** | 정해진 주기로 정액 매수 | coin_strategy_engine.py |

### 3-2. UI — 서브 전략 페이지 (SubStrategy.tsx 신규)

```
┌─────────────────────────────────────────┐
│ 🔵 서브 전략                            │
├─────────────────────────────────────────┤
│ [모멘텀] [손절추적] [그리드] [DCA]      │ ← 탭
├─────────────────────────────────────────┤
│ 전략명: 삼성전자 모멘텀                 │
│ 종목: 005930 삼성전자                   │
│                                         │
│ 매수조건:                               │
│  RSI < 30 AND MACD 골든크로스           │
│  거래량 > 전일 200%                     │
│                                         │
│ 매도조건:                               │
│  목표가: +8%  |  손절: -5%              │
│  트레일링: 고점 대비 -3%                │
│                                         │
│ 투자금: 1,000,000원                     │
│                                         │
│ [백테스트] [저장] [실행]                │
└─────────────────────────────────────────┘
```

### 3-3. DB 스키마

```sql
CREATE TABLE alpha_strategy_sub (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(100) NOT NULL,           -- 전략명
    type VARCHAR(20) NOT NULL,            -- momentum/trailing/grid/dca
    shcode VARCHAR(10),                   -- 종목코드
    hname VARCHAR(50),                    -- 종목명
    config TEXT DEFAULT '{}',             -- 전략별 설정 JSON
    invest_amount INTEGER DEFAULT 1000000,-- 투자금
    status VARCHAR(20) DEFAULT 'ready',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## 4. 메뉴 구조 (프론트엔드)

```
📊 알파시스템 메인 메뉴
├── 🏠 실시간매매 (현재 TradingScreen.tsx)
├── ⚡ 전략매매 (메인 전략 — 원본 로직)     ← 핵심
│   ├── 전략 설정 (dgap/차수/배수)
│   ├── 전략 실행 (실시간 모니터링)
│   └── 차수별 현황 테이블
├── 🔵 서브 전략 (모멘텀/손절추적/그리드/DCA) ← 별도
│   ├── 전략 목록
│   ├── 전략 생성/편집
│   └── 백테스트
├── 📈 트레이닝 (백테스트)
├── 🎯 테마
├── 📊 호가플레이어
├── 📊 멀티호가창
└── 📊 세력분석
```

---

## 5. API 엔드포인트

### 메인 전략
- `POST /api/strategy/main` — 메인 전략 생성
- `GET /api/strategy/main` — 목록
- `GET /api/strategy/main/{id}` — 상세
- `PUT /api/strategy/main/{id}` — 수정
- `POST /api/strategy/main/{id}/start` — 실행
- `POST /api/strategy/main/{id}/stop` — 정지
- `GET /api/strategy/main/{id}/status` — 차수별 현황

### 서브 전략
- `POST /api/strategy/sub` — 서브 전략 생성
- `GET /api/strategy/sub` — 목록
- `PUT /api/strategy/sub/{id}` — 수정
- `POST /api/strategy/sub/{id}/backtest` — 백테스트
- `POST /api/strategy/sub/{id}/start` — 실행

---

## 6. 절대 규칙

1. **메인 전략 = 원본 알파시스템 로직 (dgap/차수/배수)** — 이게 핵심
2. **서브 전략 = 기존 StrategyConfigModal의 기능** — 별도 메뉴
3. **메인 전략 UI는 원본 스크린샷과 최대한 동일하게**
4. **서브 전략은 기존 코드 재활용 (새로 만들지 말 것)**
