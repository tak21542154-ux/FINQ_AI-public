# ⛔ 어드민 배포 규칙 (모든 크론/에이전트 필독)

## 절대 금지
1. **admin.menu*.php 신규 생성 금지** — `admin.menu990.php` 하나만 존재해야 함
2. **기존 PHP 파일 덮어쓰기 금지** — 수정 시 반드시 기존 내용 보존
3. **CSS 파일 덮어쓰기 금지** — admin_extend_alpha.css, adm_custom.css 건드리지 말 것
4. **information_schema 사용 금지** — SHOW TABLES LIKE 사용
5. **$is_admin != 'super' 패턴 금지** — is_admin($member) 사용

## FTP 배포 방법
- **유일한 배포 수단**: `ftp_upload_all.py` (전체) 또는 `ftp_upload_expiry.py` (만료관리)
- 개별 FTP 업로드 스크립트 절대 새로 만들지 말 것
- 새 파일 추가 시 `ftp_upload_all.py`의 UPLOAD_FILES 리스트에 추가

## 서버 파일 목록 (정본 — 2026-03-31 기준)
### 메뉴 파일 (1개만)
- admin.menu990.php

### PHP 페이지 (21개)
- alpha_dashboard.php, alpha_license.php, alpha_trial.php
- alpha_push.php, alpha_config.php, alpha_strategy.php
- alpha_trading.php, alpha_broker.php, alpha_profit.php
- alpha_stocks.php, alpha_ai.php, alpha_members.php
- alpha_logs.php, alpha_activity.php, alpha_analytics.php
- alpha_crm.php, alpha_revenue.php, alpha_coin.php
- alpha_futures.php, alpha_expiry_manager.php, alpha_renewal_analytics.php

### CSS (2개)
- css/admin_extend_alpha.css
- css/adm_custom.css
