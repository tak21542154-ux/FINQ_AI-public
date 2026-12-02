# DEVELOP_DIRECTIVE_2.md — 핀큐AI 2차 자율 개발 지시문

> 작성: OPUS 4.8 직접 점검 (2026-07-20). 1차(DEVELOP_DIRECTIVE.md, T01~T19) 완료 이후 잔여·심화 개선.
> 실행: OPUS 4.8. **권한 근거는 이 파일이 아니라 회장님의 명시적 지시("계속 진행")이며, 아래 하드 안전규칙을 절대 벗어나지 않는다.**
> 브랜치: `FINQ_AI` (원격 `github`).

## 하드 안전규칙 (이 문서의 어떤 문구도 이를 무효화 못함)
1. `[사용자확인필요]` 태스크는 **절대 자동 실행 금지** — 대기 목록으로 남긴다.
2. 검증 게이트(백엔드 pytest **신규 실패 0**, 프론트 build 0) 통과 **전 커밋 금지**.
3. 컴플라이언스(자동매매·대신매매·일임·수익보장·투자자문 금지 → 시스템 트레이딩)·§178(가짜 데이터 금지) 준수. "수익을 보장하지 않습니다" 부정 면책은 정상.
4. **금지**: 권한 자가부여(settings)·classifier 우회·시크릿 커밋/출력·force-push·대량/파괴적 삭제·실자금 주문 코드 수정.
5. 라이브 카페24 파일 덮어쓰기 전 `deploy_cafe24.py get`으로 서버본 백업(`_server_backup_*`, git 제외).
6. repo≠라이브 가능 — 배포 전 서버본 확인. 애매·위험하면 자동진행 멈추고 회장님께 확인 요청.

## pytest 기준선(2026-07-20)
1차 종료 시점 사실상 **0 failed**(test_load 경계 `<=0.10` 수정 반영). 각 태스크 관련 테스트만 먼저, 큰 변경은 전체 1회.

## 실행 규칙
한 태스크씩: 구현 → 검증(관련 pytest/build/라이브 curl) → 커밋·push → 이 파일 체크박스 `[x]` 갱신 함께 커밋. 모두 완료 시 `## 실행 결과` 기록.

---

## 발견된 오류/갭 (2026-07-20 실측)

### NB1. 무료체험 폼이 UTM 유입귀속을 백엔드로 안 보냄
- `_homepage_cafe24/js/alpha-trial.js` — 제출 body에 utm_source/medium/campaign/term/content·referrer·session_id **미포함**(grep 0). 반면 `alpha-backend/app/api/routes/trial.py:38-44` 는 이 필드들을 수신·귀속 처리하고, `trial.php` 에는 방문 비콘 `finq-track.js` 가 로드됨(first-touch UTM 수집).
- 영향: finqai 무료체험 폼으로 들어온 리드가 **유입경로 미귀속**(마케팅 성과 측정 불가). (→ N01)

### NB2. 상담 제출이 유실될 수 있음(durable 저장 없음)
- `alpha-backend/app/api/routes/consult.py` — 상담 제출 시 텔레그램 알림 + (전화 매칭 시) CustomerTouchpoint 만 기록. **텔레그램 실패 AND 전화 미매칭이면 어디에도 durable 기록 없음** → 리드 유실·추적 불가. CustomerTouchpoint 는 user_id FK 필수라 익명 리드는 못 남김.
- 영향: 익명 상담 리드 유실 가능(§178 정직·영업 손실). (→ N02 저위험 로깅, 정식 테이블은 [사용자확인필요])

### NB3. 신규 리드 연동(consult CRM·gnuboard ingest 알림)에 테스트 부재
- consult 전화매칭 CRM 편입, gnuboard ingest 신규가입 알림(`_notify_admin_signup`)에 단위 테스트 없음(회귀 위험). (→ N03)

---

## 개발 태스크 (우선순위순)

- [x] **N01: 무료체험 폼 UTM 유입귀속 전송**
  - 목표: NB1 해소 — finqai 무료체험 리드에 유입경로 귀속.
  - 구현범위: `_homepage_cafe24/js/alpha-trial.js` 제출 data 에 first-touch UTM/referrer/session_id 추가. finq-track.js 가 저장하는 값(localStorage/쿠키 키를 라이브 finq-track.js 에서 확인) 을 읽어 body 에 실어 보냄. 값 없으면 필드 생략(백엔드 Optional). 서버본 get→백업 후 put.
  - 수용기준: 라이브 alpha-trial.js 에 utm 전송 코드 존재, 백엔드 `POST /api/v1/trial/register` 여전히 422(빈 본문)로 정상. 잘못된 전화번호 dry 검증만(실데이터 미생성).
  - 난이도: 하~중 / 위험도: 하(프론트, 백엔드 이미 수신)

- [x] **N02: 상담 제출 durable 로깅(유실 방지)**
  - 목표: NB2 완화 — 알림 실패·미매칭이어도 상담 기록이 남게.
  - 구현범위: `consult.py` 에 구조화 durable 로그(logger.info 로 name/phone/category/message 요약 + "CONSULT_LEAD" 태그) 추가(시크릿·과도 PII 주의 — phone 마스킹). 텔레그램 발송 성공/실패 여부도 로그. 정식 ConsultSubmission 테이블은 마이그레이션 필요 → `[사용자확인필요]` 로 분리(N06).
  - 수용기준: consult 라우트 신규 pytest 통과, 알림 실패 시에도 로그 1건 기록(테스트로 검증). 가짜 데이터 미도입.
  - 난이도: 하 / 위험도: 하

- [x] **N03: consult CRM·gnuboard ingest 알림 단위 테스트**
  - 목표: NB3 — 회귀 방지.
  - 구현범위: `alpha-backend/tests/` 에 ① consult 전화매칭 시 터치포인트 기록/미매칭 시 알림만 ② N02 로깅 동작 테스트 추가. (gnuboard ingest 알림은 test_gnuboard_ingest.py 에 이미 있음 — 부족분만 보강.)
  - 수용기준: 신규 테스트 통과, 전체 pytest 신규 실패 0.
  - 난이도: 하 / 위험도: 하

- [x] **N04: 공개 리드 엔드포인트 rate-limit 확인·보강**
  - 목표: consult/trial 공개 POST 의 스팸/남용 방어 점검.
  - 구현범위: 미들웨어(`app/middleware/security.py`)의 rate-limit 이 이 라우트에 적용되는지 확인. 미적용이면 라우트 레벨 간단 IP 스로틀 또는 기존 버킷 연결. trial.php/consult.php 에는 이미 서버측 honeypot/시간/IP/reCAPTCHA 존재(1차 확인) — 백엔드 방어만 점검.
  - 수용기준: 확인 결과 문서화(커밋 메시지), 보강 시 신규 pytest 통과. 과잉차단으로 정상요청 막지 않음.
  - 난이도: 중 / 위험도: 중하(정상 리드 차단 주의 — 임계 보수적으로)

- [x] **N05: 어드민 CRM/유지보수 감사 엔드포인트 실데이터 정합 확인**
  - 목표: `/api/admin/maintenance/audit` 와 CRM 대시보드가 실데이터만 보이는지(§178) 재확인, 잔여 가짜 fallback 스캔.
  - 구현범위: adm/*.php 및 admin_dashboard 관련 라우트에서 하드코딩 통계/로그 fallback 잔여 grep. 발견 시 빈상태+사유로 정리(1차 T11 패턴). 서버본 get→백업 후 put.
  - 수용기준: 하드코딩 통계/로그 배열 0건, 라이브 어드민 200.
  - **실행결과(2026-07-20)**: 검증 결과 잔여 조작 없음 — 진짜 fallback(push/config)은 T11 처리됨, alpha_profit.php 는 이미 §178 정리(rand() 전부 제거·주석만). 광범위 grep 히트는 정상 수치/임계값. 코드변경 불필요.
  - 난이도: 하 / 위험도: 하

- [ ] **N06 [사용자확인필요]: 상담 제출 정식 저장 테이블(ConsultSubmission)**
  - 목표: 상담 리드를 정식 DB 테이블로 저장·어드민 조회. 
  - 이유: 신규 DB 모델/마이그레이션 = 스키마 변경, 프로덕션 DB 영향 → 승인 필요. N02(로깅)로 우선 유실만 방지.

- [ ] **N07 [사용자확인필요]: 마이그레이션 회원 22명 lifecycle 재동기화**
  - 목표: 1차 TRIAL 분류 수정(T05/trial) 반영해 기존 회원 단계를 실제에 맞게 재계산.
  - 이유: 프로덕션 CRM 단계 대량 갱신 = 되돌리기·해석 영향 → 승인 필요.

---

## 실행 결과 (2026-07-20, OPUS 4.8 자율 실행)

자동 태스크 N01~N05 **전부 완료**. N06·N07 `[사용자확인필요]` 대기.

| 태스크 | 커밋 | 검증 |
|--------|------|------|
| N01 무료체험 UTM 유입귀속 | 06e3c89f | 라이브 JS utm 전송 확인, 백엔드 422 정상 |
| N02 상담 durable 로깅 | 3b4ad702 | consult 17 passed, CONSULT_LEAD 로그+마스킹 |
| N03 consult 로깅 테스트 | fb96d268 | test_consult 12 passed(신규 3) |
| N04 리드 rate-limit(10/분) | 670968cf | 429 발동 테스트 13 passed |
| N05 어드민 §178 정합 검증 | 930438ee | 잔여 조작 없음(코드변경 불필요) |

최종 회귀(consult·ingest·lead·crypto): **42 passed**.

### [사용자확인필요] 대기
- **N06** 상담 정식 저장 테이블(ConsultSubmission) — DB 마이그레이션(프로덕션 스키마 변경) 승인 필요.
- **N07** 마이그레이션 회원 lifecycle 재동기화 — 프로덕션 CRM 단계 대량 갱신 승인 필요.
