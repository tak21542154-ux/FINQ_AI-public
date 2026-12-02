# 🔒 보안 체크리스트 — Alpha System Phase 7

> **배포 전 모든 항목을 반드시 확인할 것. 미완료 항목은 배포 차단.**

---

## 1. 환경 설정

- [ ] `.env` 파일이 `.gitignore`에 포함되어 있음
- [ ] `SECRET_KEY` 가 기본값(`alpha-system-secret-key-...`)에서 변경됨
  - 생성: `python -c "import secrets; print(secrets.token_hex(32))"`
- [ ] `ENCRYPTION_KEY` 가 설정됨 (AES-256 키)
  - 생성: `python -c "from app.core.encryption import generate_encryption_key; print(generate_encryption_key())"`
- [ ] `DEBUG=False` 로 설정됨
- [ ] `DATABASE_URL` 이 SQLite가 아닌 PostgreSQL 등으로 설정됨 (운영 시)

---

## 2. JWT / 인증

- [ ] RS256 비대칭 키 사용 여부 결정
  - HS256: `SECRET_KEY` 충분히 복잡한 값으로 변경
  - RS256: `RS256_PRIVATE_KEY`, `RS256_PUBLIC_KEY` 환경변수 설정
- [ ] Access Token 만료 시간 적절히 설정 (기본 60분 → 운영 15~30분 권장)
- [ ] Refresh Token 만료 시간 확인 (기본 7일)
- [ ] Refresh Token Rotation 동작 확인 (`/api/auth/refresh` 테스트)
- [ ] 로그인 실패 5회 잠금 동작 확인 (`locked_until` 컬럼 존재 확인)

---

## 3. CORS

- [ ] `CORS_ORIGINS` 에 `*` (와일드카드)가 없음
- [ ] 허용 Origin이 실제 운영 도메인만 포함됨
- [ ] `app/middleware/security.py` 의 `ALLOWED_ORIGINS` 도 운영 도메인으로 업데이트됨

---

## 4. Rate Limiting

- [ ] 일반 API: IP별 분당 60회 제한 동작 확인
- [ ] 주문 API (`/api/order`, `/api/instances`): 초당 10회 제한 동작 확인
- [ ] 429 응답 시 `Retry-After` 헤더 포함 확인

---

## 5. 보안 헤더

- [ ] `Strict-Transport-Security` 헤더 응답 포함 확인
- [ ] `Content-Security-Policy` 헤더 응답 포함 확인
- [ ] `X-Content-Type-Options: nosniff` 확인
- [ ] `X-Frame-Options: DENY` 확인
- [ ] `Permissions-Policy` 헤더 확인

---

## 6. 암호화

- [ ] 증권사 API Key가 DB에 평문 저장되지 않음 (`api_key_enc`, `api_secret_enc` 컬럼 사용)
- [ ] `encrypt_api_key()` / `decrypt_api_key()` 함수 사용 확인
- [ ] `ENCRYPTION_KEY` 키 유출 시 즉시 교체 절차 수립
- [ ] 비밀번호는 bcrypt 해시로만 저장됨 (`hashed_password` 컬럼)

---

## 7. 감사 로그

- [ ] 주문 API 호출이 audit 로그에 기록됨
- [ ] 관리자 API 접근이 audit 로그에 기록됨
- [ ] 로그에 비밀번호/API Key가 마스킹(***) 처리됨
- [ ] 감사 로그 파일 보관 정책 수립 (최소 90일)
- [ ] 로그 접근 권한 제한 (운영팀만)

---

## 8. SQL Injection 방지

- [ ] 모든 DB 쿼리가 SQLAlchemy ORM 또는 파라미터화 쿼리 사용
- [ ] `text()` raw SQL 사용 시 `:param` 바인딩 확인
- [ ] `execute(f"SELECT ... {user_input}")` 형태 코드 없음

---

## 9. 의존성 보안

- [ ] `pip audit` 또는 `safety check` 실행하여 취약한 패키지 없음 확인
- [ ] 모든 패키지 버전이 `requirements.txt` 에 고정(pinned)됨
- [ ] Python 3.11+ 사용 확인

---

## 10. 인프라 / 배포

- [ ] HTTPS 강제 (리버스 프록시 또는 Let's Encrypt)
- [ ] `/docs`, `/redoc` URL이 운영 환경에서 비활성화됨 (`docs_url=None`)
- [ ] Docker 컨테이너가 non-root 사용자로 실행됨
- [ ] 시크릿이 Docker 이미지에 포함되지 않음 (환경변수 또는 Secrets Manager 사용)
- [ ] 방화벽: 8000 포트 외부 직접 접근 차단 (nginx 경유만 허용)

---

## 11. 긴급 대응

- [ ] API Key 유출 시 즉시 교체 절차 문서화
- [ ] DB 유출 시 모든 비밀번호 리셋 절차 수립
- [ ] 비상 연락망 (개발자 / DevOps / 관리자) 준비됨

---

## ✅ 배포 승인

| 항목 | 담당자 | 확인일 |
|------|--------|--------|
| 보안 체크리스트 전체 완료 | | |
| 코드 리뷰 완료 | | |
| 스테이징 환경 테스트 완료 | | |
| 배포 승인 | | |

> **주의**: 위 체크리스트의 모든 항목이 완료되지 않은 경우 프로덕션 배포를 진행하지 마세요.
