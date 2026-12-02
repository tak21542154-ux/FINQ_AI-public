# 요금 명칭 이원화 (216회차)

=== 1. 이원화 의미 ===
HOMEPAGE_LOG.md 15669-15674: 요금 명칭 이원화는 160회차부터 추적 중이며 회장님(토니) 결정 대기. 랜딩(#pricing)과 백엔드(라이선스/결제/가상계좌)에서 동일 요금제의 이름/기간/금액이 서로 다름.
=== 2. 비교표 ===
랜딩(finqai.php 3060-3126): 무료체험(0원/7일), 스탠다드(문의/월), 프리미엄(문의/월)
백엔드 라이선스(PYAN_DAYS 500-503): trial=7, starter=30, pro=90, vip/gold/platinum/diamond=365
백엔드 토스(PLAN_NAMES 30-34): starter=29,900(30d), pro=49,900(30d), vip=99,900(30d)
백엔드 가상계좌(LICENSE_PRICES 17-19): gold=5M, platinum=8M, diamond=11M; LICENSE_PERIOD_DAYS(20-22): 모두 30일
=== 3. 불일치 목록 ===
A. 이름: 랜딩(스탠다드/프리미엄) vs 백엔드(starter/pro/vip/gold/platinum/diamond)
B. 기간: license_service PLAN_DAYS(gold/platinum/diamond=365) vs virtual_account LICENSE_PERIOD_DAYS(30) vs toss_payment PLAN_DAYS(30)
C. 가격: 토스 월정기(29k-99k) vs 가상계좌 일시(500만-1,100만)
=== 4. 확인필요 === alpha-admin-web/alpha-desktop pricing 문자열 없음; download/consult/trial/doc 추가 확인 필요; trial.py plan_labels(30/90/365일)이 실제 로직과 불일치 존재
=== 5. 해소 방안 === 1) 이름 단일화(grade_names 기준 통일) 2) 두 모델 명시 분리 3) 기간 불일치(30d vs 365d) 먼저 해소 - 파일 변경 없음, 제안만
=== 출처 === FINQ_AI/_homepage_cafe24/finqai.php:3060-3126; FINQ_AI/alpha-backend/app/services/license_service.py:499-503; toss_payment_service.py:29-38; virtual_account.py:16-22; grade_names.py; HOMEPAGE_LOG.md:15669-15674
