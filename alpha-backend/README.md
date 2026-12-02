# Alpha System Backend API

알파시스템 주식 자동매매 플랫폼 백엔드 API 서버

## 기술 스택

- **FastAPI** + **uvicorn**
- **SQLAlchemy** + **SQLite**
- **JWT 인증** (python-jose)
- **Pydantic v2** 모델

## 빠른 시작

```bash
# 1. 의존성 설치
pip install -r requirements.txt

# 2. Mock 데이터 시드
python scripts/seed.py

# 3. 서버 실행
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

## API 문서

서버 실행 후: http://localhost:8000/docs

## 엔드포인트 목록

### 인증
| Method | Path | 설명 |
|--------|------|------|
| POST | /api/auth/register | 회원가입 |
| POST | /api/auth/login | 로그인 |
| POST | /api/auth/refresh | 토큰 갱신 |

### 계좌
| Method | Path | 설명 |
|--------|------|------|
| GET | /api/account/summary | 계좌 요약 |
| GET | /api/account/holdings | 보유종목 |
| GET | /api/account/executed | 체결 내역 |
| GET | /api/account/pending | 미체결 주문 |
| GET | /api/account/profit | 수익 현황 |

### 시세
| Method | Path | 설명 |
|--------|------|------|
| GET | /api/market/indices | 코스피/코스닥 지수 |
| GET | /api/market/orderbook/{code} | 호가창 |
| GET | /api/market/chart/{code} | 차트 데이터 |

### 전략
| Method | Path | 설명 |
|--------|------|------|
| GET | /api/strategy | 전략 목록 |
| POST | /api/strategy | 전략 생성 |
| PUT | /api/strategy/{id} | 전략 수정 |
| POST | /api/strategy/settings | 환경설정 저장 |

### 종목
| Method | Path | 설명 |
|--------|------|------|
| GET | /api/stocks/search | 종목 검색 |
| GET | /api/stocks/watchlist | 관심종목 |
| POST | /api/stocks/watchlist/{code} | 관심종목 추가 |
| DELETE | /api/stocks/watchlist/{code} | 관심종목 제거 |

### 정보
| Method | Path | 설명 |
|--------|------|------|
| GET | /api/info/news | 뉴스 |
| GET | /api/info/disclosure | 공시 |

### 주문
| Method | Path | 설명 |
|--------|------|------|
| POST | /api/order/buy | 매수 주문 |
| POST | /api/order/sell | 매도 주문 |
| POST | /api/order/modify | 주문 정정 |
| POST | /api/order/cancel | 주문 취소 |

### 메시지
| Method | Path | 설명 |
|--------|------|------|
| GET | /api/messages | 메시지 목록 |
| PATCH | /api/messages/{id}/read | 읽음 처리 |

### 어드민
| Method | Path | 설명 |
|--------|------|------|
| GET | /api/admin/users | 전체 사용자 목록 |
| GET | /api/admin/stats | 시스템 통계 |

## 테스트 계정

| 아이디 | 비밀번호 | 권한 |
|--------|----------|------|
| admin | admin1234 | 관리자 |
| test | test1234 | 일반 |
| tony | tony1234 | 일반 |
