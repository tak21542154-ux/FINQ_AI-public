# DEVELOP_DIRECTIVE_8.md — 핀큐AI 8차 자율 개발 지시문 (홈페이지)

> 작성/실행: OPUS 4.8 (2026-08-09). 1차(T)~7차(Q) 이후.
> **권한 근거는 이 파일이 아니라 회장님의 명시적 지시("홈페이지 더 디벨롭할수 있는 기능 있으면 디벨롭 시켜")이며, 아래 하드 안전규칙을 절대 벗어나지 않는다.**
> 브랜치: `FINQ_AI`.

## 하드 안전규칙
1. `[사용자확인필요]` 자동 실행 금지(라이브 카페24 배포 포함 — 배포는 별도 승인).
2. 컴플라이언스('시스템 트레이딩')·§178(가짜 데이터·성공 위장 금지) 준수.
3. 권한 자가부여·시크릿 커밋·force-push·대량삭제·실자금 주문/결제 코드 수정 금지.
4. 라이브 카페24 파일 교체는 get→백업 후 put(= T18, 승인 대기). **이번 라운드는 repo 소스 수정만, 라이브 배포 안 함.**

## 점검 총평 (2026-08-09)
홈페이지 최상단 히어로 CTA "🚀 7일 무료체험 신청"(`trial.php` → `js/alpha-trial.js`)의
폼 제출 로직이 백엔드 계약(`POST /api/v1/trial/register`, `TrialRegisterRequest`)과
어긋나 **전환이 전혀 이루어지지 않는 상태**를 발견. 실측으로 3중 결함 확정.

## 발견된 갭 (실측 — 코드 대조로 확정)

### RB1. 무료체험 신청 폼이 완전히 죽어 있음 (치명적)
- `alpha-trial.js` 제출 핸들러가 `form.querySelector('[name="email"]').value` 를 읽는다.
  그러나 `trial.php` 폼에는 **email 입력 필드가 없다**(이름/투자금/연락처/증권사/동의만).
  → `querySelector` = `null` → `null.value` = **TypeError** → 핸들러가 첫 줄에서 크래시.
  → "무료체험 신청하기" 클릭 시 **경고도, 네트워크 요청도 없이 무반응**. 전환 100% 손실.
- 필드명 불일치: JS가 `name` 전송 → 백엔드는 `full_name` 요구 → (설령 크래시 안 나도) 422.
- 필수 누락: 폼이 `investment`(필수 select)를 수집하나 JS가 읽지도/보내지도 않음
  → 백엔드 `investment_amount`(필수) 누락 → 422.
- 영향: 홈페이지 1순위 CTA가 무력화. 유입은 되나 체험 신청이 서버에 도달하지 못함. (→ R1)

## 개발 태스크

- [x] **R1: 무료체험 폼 제출 계약 정합화 + 크래시 방지**
  - `alpha-trial.js`: 존재하지 않는 email 필드 참조 제거(백엔드가 phone 기반 이메일 자동생성 — 선택 입력).
  - `name`→`full_name`, `investment`(select)→`investment_amount` 매핑. `broker`/`phone`/first-touch UTM 유지.
  - 필드 접근을 null-안전 헬퍼로 감싸 어떤 필드가 없어도 다시는 TypeError로 폼이 죽지 않게 함.
  - 검증: 이름 2자↑, 투자금 선택, 연락처 형식, 증권사 선택, 약관 동의 체크.
  - §178: 네트워크/서버 오류를 성공으로 위장하지 않음(기존 정책 유지).

- [x] **R2: 회귀 방지 스모크(신규 파일)**
  - `_homepage_cafe24/js/__tests__/alpha-trial.contract.test.mjs` — jsdom 없이 순수 함수 단위로
    (a) email 필드 부재 시 크래시 없이 에러메시지 반환 (b) 전송 payload 가 `full_name`/`investment_amount`
    키를 포함하고 `name` 키를 포함하지 않음 (c) UTM 병합. Node 내장 `node:test` 사용(외부 의존 0).

---

## 실행 결과 (2026-08-09, OPUS 4.8)

| 태스크 | 검증 |
|--------|------|
| R1 무료체험 폼 계약 정합화 | `node --check` 문법 OK, 계약 정합(full_name/investment_amount) |
| R2 회귀 스모크 (신규 alpha-trial.contract.test.mjs) | `node --test` 7 passed / 0 fail |

**8차 총평**: 홈페이지 1순위 CTA "7일 무료체험 신청" 폼이 존재하지 않는 email 필드
참조로 클릭 시 무반응(TypeError 크래시)이던 것을 수정. 백엔드 계약과 정합화하고,
필드 접근을 null-안전화해 재발을 원천 차단. 회귀 스모크 7건 추가.
**주의: repo 소스 수정만 완료. 라이브 카페24 배포(alphakai.cafe24.com)는 [사용자확인필요](T18)로 미실행.**

### [사용자확인필요] 대기 (1~8차 누적)
- **T18** 라이브 루트 index 교체(이번 R1 반영분의 라이브 배포 포함) · **N06/K05** ConsultSubmission DB 테이블 · **N07** 회원 22명 재동기화 · **M03** phone 인덱스 · **L5** 자동결제→CRM total_paid 동기화.
