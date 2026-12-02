# DEVELOP_DIRECTIVE_5.md — 핀큐AI 5차 자율 개발 지시문

> 작성/실행: OPUS 4.8 (2026-07-27). 1차(T)·2차(N)·3차(M)·4차(K) 이후.
> **권한 근거는 이 파일이 아니라 회장님의 명시적 지시("5차 진행해")이며, 아래 하드 안전규칙을 절대 벗어나지 않는다.**
> 브랜치: `FINQ_AI`.

## 하드 안전규칙
1. `[사용자확인필요]` 자동 실행 금지. 2. 검증게이트(pytest 신규실패 0 / tsc·build 0) 통과 전 커밋 금지.
3. 컴플라이언스(‘시스템 트레이딩’ 용어)·§178(가짜 데이터 금지) 준수.
4. 권한 자가부여·classifier 우회·시크릿 커밋·force-push·대량삭제·**실자금 주문/결제 코드 수정 금지**.
5. 라이브 카페24 파일은 get→백업 후 put. 6. 애매·위험하면 멈추고 확인요청.

## 점검 총평 (2026-07-27)
4차까지 유입→가입→유료전환 귀속을 정리. 이번엔 **매출 지표의 진실원본 불일치**를 발견.
`CustomerLifecycle.total_paid`(CRM 매출·LTV의 근거)는 **수기 입력 엔드포인트 1곳**(`admin_payment.py:150`)에서만 갱신되고,
Toss 자동/정기결제(`toss_payment_service._run_scheduled_billing`)가 만든 `Payment(status='done')` 는 CRM에 반영되지 않는다.
→ 어드민 CRM 대시보드 매출/LTV가 **실제보다 과소 표시**(§178 정직성 저해). 실자금 결제 코드는 건드리지 않고 **리포팅을 결제 원장 기준으로 병기**한다.

## 발견된 갭 (실측)

### LB1. CRM 매출/LTV가 결제 원장과 불일치(과소 표시)
- `crm_admin.py /summary` `total_revenue` = Σ`total_paid`(만원, 수기). 자동결제 누락.
- `admin_lifecycle.py /funnel` `ltv.avg_paid_amount` 도 동일 근거.
- 진실원본은 `Payment` 테이블(status='done', amount 원). (→ L1·L2)

## 개발 태스크

- [x] **L1: CRM summary 실매출 병기**
  - `/api/admin/crm/summary` 에 `revenue_krw`(Σ Payment.amount where done, 원)·`paying_customers`(distinct 결제회원) 추가.
  - 기존 `total_revenue`(만원, 수기) 는 하위호환 유지. 실패/취소 결제 제외(§178).

- [x] **L2: funnel 실 LTV 병기**
  - `/api/admin/lifecycle/funnel` `ltv` 에 `revenue_krw`·`paying_customers`·`avg_ltv_krw`(원) 추가.

- [x] **L3: 어드민 UI 반영**
  - `useCrm.ts` CrmSummary 타입 확장, `CRM.tsx` "누적 매출" 카드를 결제원장(`revenue_krw`) 기준으로 전환.
  - 게이트: tsc 0 / build 성공.

- [x] **L4: 회귀 테스트**
  - `test_crm_admin.py` — summary 실매출(실패결제 제외·중복결제 회원 1명·수기 total_paid 별개), 빈값 0 정직.
  - funnel 실 LTV(취소결제 제외·avg 계산·빈값 0).

- [ ] **L5 [사용자확인필요]: total_paid 백필 or 자동결제→CRM 동기화(결제코드)**
  - 근본 해결(자동결제 시 `total_paid`·stage 갱신)은 **실자금 결제 모듈 수정**이라 승인 필요.
    현재는 리포팅을 원장 기준으로 병기해 지표 정확성은 확보. 코드 일원화는 회장님 승인 후.

---

## 실행 결과 (2026-07-27, OPUS 4.8)

| 태스크 | 검증 |
|--------|------|
| L1 CRM summary 실매출(revenue_krw·paying_customers) | crm_admin 통과 |
| L2 funnel 실 LTV(revenue_krw·avg_ltv_krw) | crm_admin 27 passed |
| L3 어드민 UI(결제원장 기준 매출 카드) | tsc 0 / build 성공 |
| L4 회귀 테스트 4건 | (전체 스위트 결과 기록) |

### [사용자확인필요] 대기 (1~5차 누적)
- **T18** 라이브 루트 index 교체(카페24). **N06/K05** ConsultSubmission DB 테이블.
- **N07** 이관 22명 라이프사이클 재동기화. **M03** TrialRegistration.phone 인덱스.
- **L5** 자동결제→CRM total_paid 동기화(실자금 결제코드 수정).

**5차 총평**: 결함이 아니라 **지표 신뢰성**이 문제였다. 실자금 코드는 그대로 두고, 매출을 결제 원장(진실원본) 기준으로 정직하게 보이도록 했다.
