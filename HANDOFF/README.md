# 알파시스템 인수인계 문서 세트 (HANDOFF)

> 다른 AI 모델이 이 프로젝트를 넘겨받아 **한 달간 매일 코딩 → 실서비스**까지 갈 수 있도록 만든 문서 세트.
> 작성: Claude Fable5 (2026-07-02). 브랜치 `FINQ_AI`.

## 📖 읽는 순서

1. **[00_START_HERE.md](00_START_HERE.md)** — ⭐ 가장 먼저. 규칙·환경·실행·매일의 코딩 루프.
2. **[01_ROADMAP_30DAY.md](01_ROADMAP_30DAY.md)** — Day 1~30 매일 할 일(오늘 할 일을 여기서 고른다).
3. **[02_WORK_ORDERS.md](02_WORK_ORDERS.md)** — 기능별 정밀 작업지시서.
4. **[03_SCREEN_SPEC.md](03_SCREEN_SPEC.md)** — 화면기획서 + 디자인 시스템.
5. **[04_TRADING_ENV.md](04_TRADING_ENV.md)** — 매매환경(자산군×거래소, 환경변수, 실주문, 배포).
6. **[05_ARCHITECTURE.md](05_ARCHITECTURE.md)** — 시스템 아키텍처·모듈맵·코딩 컨벤션.

## 🔗 함께 보는 기존 문서
- `../INTEGRATION_CONFIG.md` — URL/계정 계약(단일 진실원)
- `../FABLE5_RENEWAL_HANDOFF.md` — 리뉴얼 요약 + 사장 조치 항목
- `../DESIGN_SYSTEM.md`(모바일), `../STRATEGY_SPEC.md`, `../COIN_TRADING_SPEC.md`, `../FUTURES_TRADING_SPEC.md`
- `../ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md` — 법적 모델
- `../OCX_COMMUNICATION_ANALYSIS_v1.md` — 키움 브리지

## ✅ 상태
- 이번 리뉴얼로 완료: 연결통일·실매매 안정화·CRM/수익률·구버전 전략 이식(물타기/절반익절/반복/보유선/종가/RSI)·5자산군·판매용 디자인·빌드.
- 검증: `alpha-backend/e2e_advanced_strategy.py` 전 자산군 PASS, 371 routes, 3앱 tsc 통과.
- 다음: 01_ROADMAP 의 W1(실브로커 검증+배포+분할매매)부터.
