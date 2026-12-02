# 알파시스템 통합 연결 설정 (Single Source of Truth)

> Fable5 리뉴얼 — 모든 클라이언트/홈페이지가 **단일 백엔드 + 단일 계정**으로 붙는다.
> 이 문서가 URL·엔드포인트·계정 계약의 유일한 기준이다. 값이 바뀌면 여기부터 고친다.

## 1. 백엔드 (단일 진실원)

| 용도 | 값 |
|---|---|
| REST base | `https://alpha-system-backend.onrender.com` |
| WebSocket base | `wss://alpha-system-backend.onrender.com` |
| 로컬 개발 | `http://localhost:8000` / `ws://localhost:8000` |

- 배포: Render (main 푸시 시 autoDeploy). **리뉴얼 작업은 `FINQ_AI` 브랜치에서 하고, 검증 완료 전까지 main에 머지/배포 금지** (사업 방침: 신버전 출시 전 판매/배포 금지).
- ⚠️ 죽은 URL (전부 제거 대상): `openclaw-workspace-production-e49e.up.railway.app` (Railway 만료), `api.alphasystem.kr` (미프로비저닝).

## 2. 인증 계약 (모든 클라이언트 공통)

```
POST /api/auth/login     body {username, password}
POST /api/auth/register  body {username, email, password, full_name?}
POST /api/auth/refresh   body {refresh_token}
→ {access_token, refresh_token, token_type:"bearer", user_id, username, user:{id,username,email,is_admin,...}}
```

- 인증 요청: `Authorization: Bearer <access_token>` 헤더 필수.
- access 60분 만료 → 401 시 `/api/auth/refresh`로 갱신 후 원요청 재시도. 갱신 실패 시에만 로그아웃.
- **로그인 우회 금지**: 백엔드 검증 없이 입장시키는 코드 제거. 오프라인이면 "연결 실패"를 표시하고 입장 차단.
- 어드민: 로그인 응답 `user.is_admin === true` 확인.
- 홈페이지(그누보드) 계정 ↔ 백엔드 계정: `POST /api/sso/gnuboard-login` (HMAC, `GNUBOARD_SECRET_KEY`)로 연결 — 단일 계정.

## 3. WebSocket 엔드포인트

| 경로 | 용도 | 사용 클라이언트 |
|---|---|---|
| `/ws/realtime` | 실시간 시세/체결 브로드캐스트 | 모바일, 데스크톱, 웹 |
| `/ws/ui` | 브리지 중계 UI 채널 | 웹/어드민 (OCX 시세) |
| `/ws/coin` | 코인 실시간 | 어드민/웹 |
| `/ws/broker` | 사용자 PC 브리지 outbound 업링크 | broker_bridge (고객 PC) |

## 4. 클라이언트별 환경변수 (기준값)

| 클라이언트 | REST 변수 | WS 변수 |
|---|---|---|
| alpha-mobile (Expo) | `EXPO_PUBLIC_API_URL` | `EXPO_PUBLIC_WS_URL` |
| alpha-desktop (Electron/Vite) | `VITE_API_URL` | `VITE_WS_URL` |
| alpha-admin-web (Vite) | `VITE_API_URL` | `VITE_WS_URL` |
| alpha-web-trading (Vite) | `VITE_API_URL` | `VITE_WS_URL` (백엔드) / `VITE_BRIDGE_WS_URL` (브리지, 별도!) |
| alpha-admin-mobile (Capacitor) | `VITE_API_URL` | — |

- **모든 기본값(fallback)은 위 Render URL로 통일.** localhost는 개발 전용(`import.meta.env.DEV` 등으로 분기).
- 웹/어드민 빌드 CI(GitHub Actions, Cloudflare Pages)에 `VITE_API_URL`/`VITE_WS_URL` 주입 필수.
- `VITE_WS_URL`을 백엔드용과 브리지용으로 겸용 금지 — 브리지는 `VITE_BRIDGE_URL`/`VITE_BRIDGE_WS_URL`로 분리.

## 5. 실거래 토폴로지 (하이브리드 — 확정)

- **국내주식**: 기본 KIS REST (클라우드 백엔드가 직접 주문, 24시간 무인). 고객이 KIS 앱키 발급 → TradingInstance에 암호화 저장.
- **키움 OCX 브리지**: 데스크톱 사용자 옵션 (구버전 방식). 고객 PC `broker_bridge`가 `/ws/broker`로 백엔드에 **outbound 접속** → 백엔드가 중계 (localhost 고정 제거). 사용자별 세션 매핑.
- **코인**: 업비트/빗썸/CCXT REST (ExchangeCredential 암호화 저장).
- 실거래는 법적 준수를 위해 **ScheduledStrategy(사용자 사전동의) 경로**로만 브로커 직접 호출. 수동 주문은 명시적 "모의/실전" 선택.

## 6. 홈페이지(Cafe24 그누보드) 연동

- 회원 마스터: 백엔드 Postgres로 일원화. 그누보드 가입/결제/문의 → 백엔드 웹훅 또는 주기 동기화로 유입 → CRM lifecycle 자동 반영.
- 어드민웹 Homepage 페이지: 작동하는 프록시 `/api/admin/cafe24/*` 사용 (MySQL 직결 `/api/gnuboard/*`는 Cafe24 외부접속 제약 확인 전까지 보조).
- 수익률: 매매기록 → 고객별 PnL 집계 잡 → `Account.total_profit`/전용 집계 → 어드민/홈페이지 표시.
- 보안: FTP 비밀번호·API키·토큰을 환경변수/시크릿으로 이전 (하드코딩 제거).
