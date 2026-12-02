# 알파시스템 — 한국 시스템트레이딩 SaaS (리뉴얼)

> 주식(국내/해외) + 코인(현물/선물) **사용자 사전동의 조건 실행** 시스템 트레이딩 플랫폼.
> 클라이언트 5종(모바일·PC웹·데스크톱·어드민웹·어드민모바일) + FastAPI 백엔드 + Cafe24 홈페이지.

> 🔑 **인수인계 정본(2026-12-02)**: [`HANDOFF/CTO_인계_2026-12-02.md`](HANDOFF/CTO_인계_2026-12-02.md) — 접근·실행·검증 실측·배포·남은 일·자동화 상태. 아래 `00_START_HERE`보다 이 문서가 최신이다.

## 👉 여기서 시작 (다른 AI 모델·개발자 인수인계)

**[`HANDOFF/00_START_HERE.md`](HANDOFF/00_START_HERE.md)** 를 가장 먼저 읽어라. 이 프로젝트를 이어서 코딩하고 실서비스까지 가는 모든 것이 `HANDOFF/`에 정리돼 있다.

- [HANDOFF/README](HANDOFF/README.md) — 문서 세트 인덱스
- [01 로드맵(30일)](HANDOFF/01_ROADMAP_30DAY.md) · [02 작업지시서](HANDOFF/02_WORK_ORDERS.md) · [03 화면기획](HANDOFF/03_SCREEN_SPEC.md) · [04 매매환경](HANDOFF/04_TRADING_ENV.md) · [05 아키텍처](HANDOFF/05_ARCHITECTURE.md)

## 루트에 남긴 canonical 문서
- [INTEGRATION_CONFIG.md](INTEGRATION_CONFIG.md) — URL/계정/WS 계약(단일 진실원)
- [FABLE5_RENEWAL_HANDOFF.md](FABLE5_RENEWAL_HANDOFF.md) — 리뉴얼 요약 + 사장 조치 항목
- [ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md](ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md) — ⚖️ 법적 모델(필독)
- [OCX_COMMUNICATION_ANALYSIS_v1.md](OCX_COMMUNICATION_ANALYSIS_v1.md) — 키움 브리지
- [STRATEGY_SPEC.md](STRATEGY_SPEC.md) · [COIN_TRADING_SPEC.md](COIN_TRADING_SPEC.md) · [FUTURES_TRADING_SPEC.md](FUTURES_TRADING_SPEC.md) — 전략/자산군
- [USER_GUIDE.md](USER_GUIDE.md) — 사용자 가이드

## 빠른 실행
```bash
cd alpha-backend && .venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000   # → :8000/docs
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q                        # 테스트
.venv/bin/python e2e_advanced_strategy.py                                    # 고급전략 E2E
```

## 정리 이력
2026-07-02 Fable5 리뉴얼로 문서 통합. 이전 문서 54개는 [`_archive_docs_pre_fable5/`](_archive_docs_pre_fable5/ARCHIVE_INDEX.md)로 이동(대응표 포함, 삭제 아님).

작업 브랜치: `FINQ_AI` (라이브 `main` 미변경).
