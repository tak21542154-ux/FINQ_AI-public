# DEVELOP_DIRECTIVE_4.md — 핀큐AI 4차 자율 개발 지시문

> 작성/실행: OPUS 4.8 (2026-07-23). 1차(T01~T19)·2차(N01~N05)·3차(M01~M02) 이후.
> **권한 근거는 이 파일이 아니라 회장님의 명시적 지시("계속 디벨롭해서 진행해")이며, 아래 하드 안전규칙을 절대 벗어나지 않는다.**
> 브랜치: `FINQ_AI`.

## 하드 안전규칙
1. `[사용자확인필요]` 자동 실행 금지. 2. 검증게이트(pytest 신규실패 0 / tsc·build 0) 통과 전 커밋 금지.
3. 컴플라이언스(‘시스템 트레이딩’ 용어, 수익보장·투자자문 표현 금지)·§178(가짜 데이터 금지) 준수.
4. 권한 자가부여·classifier 우회·시크릿 커밋·force-push·대량삭제·실자금 주문코드 수정 금지.
5. 라이브 카페24 파일은 get→백업 후 put. 6. 애매·위험하면 멈추고 확인요청.

## 점검 총평 (2026-07-23)
백엔드 전체 스위트 **4504 passed / 3 skipped / 1 xfailed** (베이스라인 그린), 어드민 `tsc --noEmit` 클린·빌드 성공.
1~3차에서 죽은 URL·컴플라이언스·§178·리드 파이프라인(UTM·유실·rate-limit)·상담 매칭 성능을 정리한 상태.
4차는 **"수집은 하는데 쓰이지 않는 데이터"** 를 실제 의사결정 지표로 잇는 데 집중한다.

## 발견된 갭 (실측)

### GB1. 유입경로가 매출로 이어지는지 알 수 없음
- `analytics.py` `/attribution` 은 유입경로별 **가입수만** 집계. 그 회원들이 실제로 결제까지 갔는지는 어디에서도 볼 수 없었다.
- 영향: 광고/채널 예산 판단 근거 없음(가입만 많고 결제 0인 채널을 구분 못 함). (→ K01·K02)

### GB2. 상담 리드의 유입경로가 조용히 버려짐
- 홈페이지 `consult.php:291~300` 은 `finqFirstTouch()` 로 utm/referrer/session_id 를 실어 보내는데,
  백엔드 `ConsultRequest`(consult.py) 모델에 해당 필드가 없어 **pydantic 이 전부 무시**하고 있었다.
- 영향: 상담 리드는 유입경로 데이터가 완전 소실. (→ K03)

## 개발 태스크

- [x] **K01: 유입경로별 유료전환 귀속(백엔드)**
  - `/api/admin/analytics/attribution` 에 `paid`(결제한 회원수)·`revenue`(성공결제 합계)·`paid_rate` 추가.
    성공 결제(`status='done'`)만 집계, 실패/취소는 제외(§178). 결제 시점은 기간 무관(가입 후 언제 결제해도 해당 채널 성과).
  - `/overview` 에 `paid_signups`·`paid_rate` 타일 필드 추가.
  - 기존 응답 키는 유지(계약 하위호환).

- [x] **K02: 어드민 대시보드 반영(프론트)**
  - `TrafficAnalytics.tsx` — 요약 타일에 `💳 유료전환`, 귀속 표에 `결제·전환율·매출` 컬럼 추가.
  - 게이트: `tsc --noEmit` 0, `npm run build` 0.

- [x] **K03: 상담 리드 유입귀속 수용**
  - `ConsultRequest` 에 utm_source/medium/campaign/term/content, referrer, session_id 수용.
  - `analytics.record_lead_attribution()` 신설(회원 미매칭이면 `user_id=None` 허용) → 상담 제출 시 `consult_lead` 이벤트로 귀속 기록. best-effort(실패해도 접수 성공).
  - durable 로그(`CONSULT_LEAD`)에 `source=` 추가.

- [x] **K04: 회귀 테스트**
  - `test_analytics.py` — 유료전환 귀속(실패결제 제외·중복결제 합산), overview 유료전환, 결제 없을 때 0 정직반환.
  - `test_consult.py` — UTM 수용·`consult_lead` 귀속 호출·귀속 실패해도 접수 성공.

- [ ] **K05 [사용자확인필요]: 상담 리드 DB 테이블(ConsultSubmission)**
  - 2차 N06 와 동일 건 — 프로덕션 스키마 마이그레이션이라 승인 필요. 현재는 텔레그램+구조화 로그+귀속 이벤트로 유실 방지 중.

---

## 실행 결과 (2026-07-23, OPUS 4.8)

| 태스크 | 검증 |
|--------|------|
| K01 유입경로별 유료전환 귀속(백엔드) | analytics 20 passed |
| K02 어드민 대시보드 반영 | tsc 0 / build 성공 |
| K03 상담 리드 유입귀속 수용 | consult 17 passed |
| K04 회귀 테스트 7건 추가 | consult+analytics 37 passed |

### [사용자확인필요] 대기 (1~4차 누적)
- **T18** 라이브 루트 index 교체(카페24) — 라이브가 그누보드 테마본이라 교체 위험.
- **N06 / K05** ConsultSubmission DB 테이블 — 프로덕션 스키마 마이그레이션.
- **N07** 이관 회원 22명 라이프사이클 일괄 재동기화 — 프로덕션 CRM 데이터 변경.
- **M03** `TrialRegistration.phone` 인덱스 — 프로덕션 DDL.

**4차 총평**: 코드 결함보다 **활용되지 않던 데이터**가 병목이었다. 이제 "어느 채널이 실제 매출을 만드는가"가 어드민에서 바로 보인다.
