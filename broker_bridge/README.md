# 알파시스템 증권사 브릿지

고객 PC에서 실행하는 로컬 서버입니다.
키움/대신 등 COM API 증권사를 웹 트레이딩과 연결합니다.

## 설치 방법

### Windows
1. `install_bridge.bat` 더블클릭
2. 키움 OpenAPI+ 모듈 사전 설치 필요

### API 목록
| Method | Path | 설명 |
|--------|------|------|
| GET | /health | 서버 상태 |
| GET | /brokers | 지원 증권사 목록 |
| POST | /connect | 증권사 연결 |
| POST | /disconnect | 연결 해제 |
| GET | /balance | 예수금 조회 |
| GET | /quote?code=005930 | 시세 조회 |
| GET | /orderbook?code=005930 | 호가 조회 |
| POST | /order/buy | 매수 주문 |
| POST | /order/sell | 매도 주문 |
