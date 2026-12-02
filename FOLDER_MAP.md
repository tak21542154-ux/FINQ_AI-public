# 📁 폴더 지도 — 구버전 ↔ 신버전 비교 (2026-07-03 정리)

> 구버전/백업/일회성은 전부 `_legacy/` 아래로 이동 (git mv — 히스토리 보존).
> 신버전(판매 대상)은 루트에 그대로. 비교분석은 아래 대응표로.

## 구버전 ↔ 신버전 대응표

| 역할 | 구버전 (`_legacy/`) | 신버전 (루트) | 비고 |
|---|---|---|---|
| 백엔드 API | `_legacy/backend_v19_old/` | `alpha-backend/` (FastAPI, 372 routes) | 구버전은 Render main 에 아직 배포 중 |
| 매매 엔진 | `_legacy/alpha-trading-engine/` | `alpha-backend/app/engine/` (scheduled_strategy_engine ★) | 합법 사전동의 모델로 재설계 |
| 어드민 | `_legacy/alpha-admin_html_old/` (정적 HTML), `_legacy/_archive_react_admin_web/` (구 React) | `alpha-admin-web/` (React/Vite — **단일 어드민**) | 홈페이지 어드민(cafe24 adm)은 뷰만 유지 |
| 데스크톱 | (바탕화면 `ALPHA-LABEL/` — 저장소 밖 원본) | `alpha-desktop/` (Electron) | 구 OCX 로직은 04_TRADING_ENV 에 분석 |
| 모바일 | 없음 | `alpha-mobile/` (Expo) + `alpha-admin-mobile/` | 신규 |
| 웹 트레이딩 | 없음 | `alpha-web-trading/` | 신규 |
| 홈페이지 | `D:\_archive_alpha\homepage_backups\` (저장소 밖으로 이동, 2026-08-23) | `_homepage_cafe24/` (배포 소스) + `_homepage_new_files/` | 백업은 참조용 — 수정 금지 |
| 회원 DB 원본 | `_legacy/original_db/`, `data/original_members.json` | 백엔드 DB + cafe24 `alpha_member_full` | 스크랩 원본 |
| 입금 관리 | `payment-bot/` (수동 확인 봇) | 백엔드 `deposit_telegram_bot.py` (자연어 해석 v2) | payment.db 는 sync 스크립트가 참조 — 이동 금지 |
| 보고서 | 없음 | `daily_report.py`(일일) + `weekly_report.py`(주간 매출 — /주간보고) | 주간은 2026-07-03 신규 |

## 루트에 남긴 것 (활성)

- **신버전 앱 6종**: alpha-backend / alpha-mobile / alpha-desktop / alpha-admin-web / alpha-web-trading / alpha-admin-mobile
- **홈페이지**: _homepage_cafe24 (배포 소스), _homepage_new_files
- **문서**: HANDOFF/ (00~07 ★진입점), docs/, *_SPEC.md, INTEGRATION_CONFIG.md, FABLE5_RENEWAL_HANDOFF.md
- **운영 도구**: payment-bot, broker_bridge(OCX), sender-bot, _claude_bot_listener, popbill_sms.py, ai_stock_reporter.py, ai_coin_reporter.py, crm_automation.py, auto_dm_handler.py, kakao_sender_pc.py, meta_publisher.py — ⚠️ 사장 PC 크론이 참조 가능성 있어 위치 유지
- **빌드**: electron/, installer/, build-resources/, e2e-tests/, tests/, scripts/
- **참고 자료**: _ref_* 3종(외부 레포 참고용), _spec_받은것, reference_screenshots, 영업교육, launch_kit, landing-page, store_metadata, content, ai-trading-lab(실험)

## `_legacy/` 안내

| 폴더 | 내용 |
|---|---|
| `backend_v19_old/` | 구버전 백엔드 (expiry cron 등 — cafe24 크론이 서버 쪽 사본을 쓰므로 저장소 이동 무영향) |
| `alpha-trading-engine/` | 구 매매엔진 스펙/코드 (admin_config.py 의 NEXTTRADE 상태 체크가 이 경로 참조 — 반영됨) |
| `alpha-admin_html_old/` | 정적 HTML 어드민 (대시보드/고객상세 등) |
| `homepage_backups/` | **저장소 밖 `D:\_archive_alpha\homepage_backups\` 로 이동됨 (2026-08-23)** — 1.5GB 이미지 백업이 worktree 마다 복제되어 C 드라이브를 채우던 원인. 토큰 등 과거 평문 포함, 수정·배포 금지 |
| `_archive_react_admin_web/` | 구 React 어드민 |
| `original_db/` | 구프로그램 회원 DB 원본 |
| `stock-analyzer/`, `moim_project/` | 별개 실험 프로젝트 |
| `oneoff_scripts/` | 적용 완료된 일회성 패치/스크래퍼 (rollback_*, fix_server_submenu, update_admin_menu, scrape_permissions) |
| (기존) desktop_* / wsl_* | 데스크톱 구버전 워크스페이스 |

## ⏳ 끊긴/대기 중 작업 (토큰 단절로 중단된 것 포함 — 전부 추적됨)

| 작업 | 상태 | 재개 방법 |
|---|---|---|
| 실전 국내주식 체결 검증 | 예수금 0원 대기 | 44830120 에 ~35만원 입금 → 장중 `KIS_REAL_FILL=1 scripts/verify_kis_real.py` |
| 해외주식 주문 접수/취소 검증 | 미국 장중 필요 | 22:30 KST 이후 `KIS_US_ORDER=1 scripts/verify_kis_overseas.py` (모의 KIS_MOCK=1 먼저) |
| 국내주식 호가창(orderbook) 확인 | 장마감이라 빈 값 | 평일 장중 재확인 (시세는 수정 완료) |
| ~~체결 대사 엔진 연결~~ | **완료 (2026-08-23)** — 예약매매·수동주문 양쪽 연결, 국내(TTTC8001R)+해외(TTTS3035R) | 해외 라이브 왕복은 미장 필요 |
| ~~선물옵션 어댑터~~ | **완료** — `app/adapters/kis_derivatives_broker.py` (325줄) | 실계좌 왕복 검증은 미완 |
| ~~키움 조건검색/테마매매~~ | **완료** — 조건검색(`kiwoom_condition_ws`+`/api/condition`), 테마(네이버 테마 API 3종+ThemePanel) | 2026-08-23 코드 확인 |
| 레거시 시크릿 폴백 제거 | TODO(보안) 표시 3곳 | 사장이 새 키/env 설정 후 삭제 |
| Render 테스트 서버 / Cafe24 업로드 / EAS / PG | 사장 액션 | 텔레그램 안내(2026-07-03) 참조 |
