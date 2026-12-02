# CAFE24 원클릭 배포 패키지 (D17/D20)

작성: 2026-07-08 · 대상: alphakai.cafe24.com (그누보드5 / Cafe24 웹호스팅)
로컬 검증: `alpha-backend/tests/test_d17_20_cafe24_local.py` (14개 통과 — 라이브 접근 없이 프록시 정합·가입훅 시뮬 고정)

> ⚠ 이 문서에는 시크릿 실값을 절대 기재하지 않는다. 모든 키/토큰은 "이름"만 언급한다.

---

## 1. 무엇을 어디에 올리나 (파일 ↔ Cafe24 경로 매핑)

Cafe24 웹 루트는 FTP 기준 `/www` 이다.

| 로컬 파일 (저장소) | Cafe24 업로드 경로 | 용도 |
|---|---|---|
| `_homepage_cafe24/adm/alpha_profit.php` | `/www/adm/alpha_profit.php` | 어드민 수익 통계 페이지 (v2.1 — 가짜 샘플/rand 폴백 제거, §178) |
| `_homepage_cafe24/hooks/crm_ingest_hook.php` | `/www/hooks/crm_ingest_hook.php` | 회원가입/문의 → 백엔드 CRM 유입 훅 (`hooks/` 폴더 없으면 생성) |
| `_homepage_cafe24/data/alpha_env.php.example` | (복사 후) `/www/data/alpha_env.php` | 환경설정 — 아래 §3 참조. **example 그대로 올리지 말고 값 채운 사본** |

이미 배포되어 있어야 하는 전제 파일(변경 없음, 참고):

| 파일 | 경로 | 비고 |
|---|---|---|
| `adm/alpha_license_api.php` | `/www/adm/alpha_license_api.php` | 백엔드 `/api/admin/cafe24/*` 프록시의 upstream |
| `adm/admin.menu992.php` 등 메뉴 | `/www/adm/` | 수익 통계 메뉴(992200) 노출 |

## 2. 가입 훅 include 지점 (D20)

그누보드 **회원가입 완료 지점**에 아래 2줄을 추가한다.
권장 위치: `/www/bbs/register_form_update.php` — 회원 INSERT 와 `goto_url()` 리다이렉트 **사이** (즉, 파일 끝부분의 성공 처리 직전).

```php
// ── 알파 CRM 유입 훅 (실패해도 가입 흐름을 막지 않음 — 로그만) ──
include_once(G5_DATA_PATH.'/alpha_env.php');                 // /www/data/alpha_env.php
include_once(G5_PATH.'/hooks/crm_ingest_hook.php');          // /www/hooks/crm_ingest_hook.php
if (function_exists('alpha_crm_ingest')) {
    alpha_crm_ingest($mb_id, $mb_email, $mb_name, 'signup');
}
```

- 문의(체험신청) 유입도 원하면 해당 처리 지점(예: `bbs/write_update.php` 의 상담 게시판 분기)에서 `alpha_crm_ingest($mb_id, $wr_email, $wr_name, 'inquiry')` 호출.
- 훅은 백엔드 `POST /api/gnuboard/ingest/signup` 을 `X-Admin-Server-Token` 헤더로 호출한다.
  - 페이로드: `{mb_id, email, full_name, event}` — 백엔드 `SignupIn` 스키마와 1:1 (테스트로 고정).
  - 백엔드 동작: User upsert → CustomerLifecycle 단계 동기화(lead/trial/…) → 터치포인트 기록.
  - fail-closed: 백엔드에 `ALPHA_ADMIN_SERVER_TOKEN` 미설정이면 503, 헤더 없음/틀림이면 401.

## 3. 환경설정 — 양쪽에 같은 값 (이름만 기재)

### Cafe24 쪽: `/www/data/alpha_env.php`
`data/alpha_env.php.example` 를 복사해 값을 채운다. (FTP 로 올린 뒤 권한 600~700 권장)

| 상수 | 값 | 짝이 되는 백엔드 env |
|---|---|---|
| `ALPHA_API_URL` | 백엔드 공개 URL (예: Railway 배포 URL) | — |
| `ALPHA_ADMIN_SERVER_TOKEN` | 랜덤 32자+ | `ALPHA_ADMIN_SERVER_TOKEN` (동일 값) |
| `ALPHA_API_KEY` | 랜덤 32자+ | `CAFE24_API_KEY` (동일 값) |
| `ALPHA_DB_HOST/USER/PASS/NAME` | Cafe24 MySQL 접속 정보 | — (alpha_license_api.php 용) |

### 백엔드 쪽: `alpha-backend/.env`
| env | 용도 |
|---|---|
| `CAFE24_API_URL` | `https://alphakai.cafe24.com/adm/alpha_license_api.php` (기본값 있음) |
| `CAFE24_API_KEY` | 홈페이지 `ALPHA_API_KEY` 와 동일 값. 미설정 시 `/api/admin/cafe24/*` 503, `/api/admin/profit` 은 어드민 JWT 만 허용 |
| `ALPHA_ADMIN_SERVER_TOKEN` | 홈페이지 훅 토큰과 동일 값. 미설정 시 ingest 503 (fail-closed) |
| `CAFE24_PUSH_ENABLED=1` (선택) | 청산 내역 → `/www` DB `alpha_trade_history` 주기 push 배치 |

## 4. D17 수익 페이지 데이터 흐름 (정합 확인 완료)

```
alpha_profit.php ──GET /api/admin/profit?key=<ALPHA_API_KEY>──▶ 백엔드 admin_monitor.py
  ← 200 {summary, members, member_rank[rank,name,total_profit,roi,win_rate,trades],
          strategy_perf[strategy,roi,win_rate,max_dd,sharpe]}
```

- 백엔드는 응답 전 `recompute_all_profits()` 로 **실집계**(D16) — 가짜/랜덤 없음.
- `member_rank.name` 은 마스킹(`홍**`)되어 내려온다 — 실명 노출 없음.
- `monthly_sales` 는 백엔드가 제공하지 않음 → PHP 가 Cafe24 자체 `alpha_payment` 테이블에서 집계(결제 데이터 정본이 Cafe24 이므로 정상 설계).
- 일별 PnL 차트는 Cafe24 `alpha_trade_history` 기반 — 백엔드 `POST /api/admin/cafe24/push-trades` (또는 `CAFE24_PUSH_ENABLED=1` 배치)가 채운다.
- **v2.1 변경**: API/DB 에 데이터가 없을 때 표시하던 하드코딩 샘플 순위·매출과 `rand()` PnL 을 전부 제거(§178). 이제 데이터 없으면 "데이터 없음" 빈 상태를 표시한다.

## 5. 배포 방법

### A. 수동 (FTP 클라이언트)
1. FileZilla 등으로 Cafe24 FTP 접속 (호스트/계정은 Cafe24 관리콘솔에서 확인)
2. §1 표의 매핑대로 업로드 (`/www/hooks` 폴더는 새로 생성)
3. `/www/data/alpha_env.php` 값 채우기 (§3)
4. `/www/bbs/register_form_update.php` 에 훅 include 추가 (§2)

### B. 스크립트 (자격증명이 준비되면 원클릭)
`_homepage_cafe24/adm/ftp_upload_all.py` 가 이미 어드민 PHP 일괄 업로드를 지원하며,
자격증명은 **환경변수로만** 읽는다 (소스 하드코딩 금지):

```bash
# 백엔드 .env 또는 셸 환경에 저장 (실값은 여기에 쓰지 말 것)
CAFE24_FTP_HOST=alphakai.cafe24.com
CAFE24_FTP_USER=<cafe24 FTP 계정>
CAFE24_FTP_PASS=<cafe24 FTP 비밀번호>

cd _homepage_cafe24/adm
CAFE24_FTP_PASS=... python ftp_upload_all.py
```

> 현재 로컬 환경에는 `CAFE24_FTP_*` 자격증명이 없어 **라이브 배포는 실행하지 않았다**.
> 위 3개 env 가 `.env` 에 저장되는 즉시, `ftp_upload_all.py` 의 `UPLOAD_FILES` 목록에
> `alpha_profit.php`(이미 포함 여부 확인) + `hooks/crm_ingest_hook.php`(→ `/www/hooks/`) 를
> 추가한 자동배포 스크립트로 원클릭 배포가 가능하다.

## 6. 배포 후 검증 체크리스트

1. `https://alphakai.cafe24.com/adm/alpha_profit.php` 접속 → 상단 배지가 `✅ API 서버 연결됨` 인지
   - `⚠️ API 미연결` 이면: `ALPHA_API_URL`/`ALPHA_API_KEY`(=백엔드 `CAFE24_API_KEY`) 재확인
2. 홈페이지에서 테스트 회원가입 → 백엔드 어드민 CRM 에 해당 회원이 `lead` 단계로 유입됐는지
   - 실패 시 Cafe24 PHP error_log 에서 `[alpha_crm_ingest]` 라인 확인 (401=토큰 불일치, 503=백엔드 토큰 미설정)
3. 백엔드에서 `POST /api/admin/cafe24/push-trades` (어드민 JWT) 1회 실행 → 수익 페이지 일별 PnL 차트 채워지는지
4. 로컬 회귀: `pytest -q tests/test_d17_20_cafe24_local.py` (14 passed)

## 7. 남은 것 / 비고

- 라이브 FTP 배포: `CAFE24_FTP_*` 자격증명 확보 시 즉시 가능 (§5-B)
- `register_form_update.php` 는 그누보드 코어 파일이라 저장소에 없음 — 라이브에서 §2 패치 필요
- 용어 준수: 페이지/문서 전반 '시스템트레이딩' 사용, 수익보장·일임 표현 없음 (백엔드 `/api/admin/profit` 응답에 disclaimer 포함됨)
