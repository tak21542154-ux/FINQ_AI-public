# DEVELOP_DIRECTIVE_6.md — 핀큐AI 6차 자율 개발 지시문

> 작성/실행: OPUS 4.8 (2026-07-27). 1차(T)·2차(N)·3차(M)·4차(K)·5차(L) 이후.
> **권한 근거는 이 파일이 아니라 회장님의 명시적 지시("계속 진행해")이며, 아래 하드 안전규칙을 절대 벗어나지 않는다.**
> 브랜치: `FINQ_AI`.

## 하드 안전규칙
1. `[사용자확인필요]` 자동 실행 금지. 2. 검증게이트(pytest 신규실패 0 / tsc·build 0) 통과 전 커밋 금지.
3. 컴플라이언스(‘시스템 트레이딩’)·§178(가짜 데이터 금지) 준수.
4. 권한 자가부여·classifier 우회·시크릿 커밋·force-push·대량삭제·실자금 주문/결제 코드 수정 금지.
5. 라이브 카페24 파일은 get→백업 후 put. 6. 애매·위험하면 멈추고 확인요청.

## 점검 총평 (2026-07-27)
4차(K03)에서 상담폼 UTM 을 수용해 `consult_lead` 이벤트로 **기록**하도록 했으나,
그 이벤트를 **집계·표시하는 곳이 없어** 영업팀이 볼 수 없었다(record 는 됐는데 read 가 없는 반쪽 파이프라인).
6차는 이 후속 갭을 닫아 "record→surface"를 완성한다.

## 발견된 갭 (실측)

### PB1. 상담 리드 유입경로가 기록만 되고 표시 안 됨
- `record_lead_attribution` 이 `event="consult_lead"` 로 AnalyticsEvent 에 남기지만,
  `/attribution`(signup_start 전용)·`/sources`(pageview 전용) 어디도 consult_lead 를 집계하지 않는다.
- 영향: '어느 채널이 상담 문의를 만드는가'를 알 수 없음(전화상담은 핵심 세일즈 신호). (→ P1·P2)

## 개발 태스크

- [x] **P1: 상담 리드 유입경로 집계 API**
  - `/api/admin/analytics/leads` — `consult_lead` 이벤트를 source(utm→referrer→direct)×medium×campaign 으로 집계.
    `leads`(상담 건수)·`matched_members`(기존회원 매칭 수, distinct user_id) 반환. 데이터 없으면 빈 배열(§178).

- [x] **P2: 어드민 UI 반영**
  - `TrafficAnalytics.tsx` — 📞 상담 리드 유입경로 패널(source/medium/campaign/상담수/기존회원). `useLeads` 훅.
  - 게이트: tsc 0 / build 성공.

- [x] **P3: 회귀 테스트**
  - `test_analytics.py` — 채널별 집계·기존회원 매칭 카운트·signup_start 미혼입·빈값 빈배열.

---

## 실행 결과 (2026-07-27, OPUS 4.8)

| 태스크 | 검증 |
|--------|------|
| P1 상담 리드 유입경로 API | analytics 통과 |
| P2 어드민 UI 패널 | tsc 0 / build 성공 |
| P3 회귀 테스트 2건 | analytics 22 passed |

### [사용자확인필요] 대기 (1~6차 누적)
- **T18** 라이브 루트 index 교체 · **N06/K05** ConsultSubmission DB 테이블 · **N07** 회원 22명 재동기화 · **M03** phone 인덱스 · **L5** 자동결제→CRM total_paid 동기화.

**6차 총평**: 4차에 심은 상담 유입귀속을 이제 어드민에서 채널별로 볼 수 있다. record→surface 파이프라인 완성.
