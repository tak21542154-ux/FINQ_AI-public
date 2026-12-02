# CRM 자동화 — 홈페이지 리뉴얼 프로젝트로 이관 (2026-07-19)

메인 세션에서 이관. **CRM 자동화는 홈페이지 가입/상담 유입과 직접 연결되므로 홈페이지 리뉴얼 세션에서 이어서 진행**한다.

## 왜 홈페이지와 연관인가
- 홈페이지 `trial.php`(무료체험)·`consult.php`(상담)에서 회원이 유입 → CRM 라이프사이클 단계(visitor→lead→trial→paid…)로 진입 → 단계 전환 시 자동화(환영/리마인더/윈백)가 발화.
- 최근 추가된 트래킹 비콘(`finq-track.js`)이 first-touch UTM/referrer를 가입에 실어 보냄 → 유입경로별 CRM 자동화 분기 가능.

## 현재 상태 (백엔드에 이미 구현됨)
- **모델**: `alpha-backend/app/models/crm.py` — CustomerLifecycle / CustomerTouchpoint / AutomationAction. 단계: visitor→lead→consult→trial→paid→active→renew→loyal→churned.
- **디스패처**: `alpha-backend/app/services/crm_automation.py`
  - `dispatch_stage_automations()` — 단계 진입 시 AutomationAction 룰 조회·발송(텔레그램, 토큰 없으면 mock, delivery=sent|mock).
  - `seed_default_automations()` — 기본 룰 시드(welcome_trial / trial_d3_reminder / winback_churned), idempotent.
- **어드민 API**: `alpha-backend/app/api/routes/crm_admin.py` (`/api/admin/crm/*`) — summary·customers·stage·notes·automations(GET/POST/PATCH).
- **어드민 UI**: `alpha-admin-web/src/pages/CRM.tsx`.

## 홈페이지 세션에서 이어서 할 일 (제안)
1. **홈페이지 가입/상담 → CRM 자동 연동 실동작 확인**: trial.php·consult.php 제출이 CustomerLifecycle 생성/단계전환을 트리거하는지 E2E 점검. 안 되면 연결.
2. **실시간 알림**: 신규 가입/상담 발생 즉시 관리자에게 알림(텔레그램). (테스트 발송이 회장님 텔레그램에 안 가도록 주의 — pytest는 이미 전역 차단됨.)
3. **유입경로별 자동화 분기**: UTM/referrer(비콘 수집분) 기반 환영 메시지/시나리오 차등.
4. **홈페이지 CRM 위젯**(선택): 상담/체험 신청 폼 개선, 리드 캡처.

## 절대 원칙
- 컴플라이언스: '자동매매' 금지→'시스템 트레이딩', 수익보장·투자자문 표현 금지.
- 실발송 알림은 실제 유입 시에만. 테스트는 mock/차단.
- 브랜치 FINQ_AI, 백엔드=Render 자동배포.

> 원 태스크: 메인 세션 태스크 #32 "CRM 자동화 실동작 + 실시간 알림" → 본 문서로 이관.
