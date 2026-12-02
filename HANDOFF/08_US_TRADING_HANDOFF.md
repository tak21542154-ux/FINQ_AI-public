# 08 — 미국주식 모의투자 매매 인수인계 (다른 PC에서 이어서)

> 이 PC(kai4989)는 알파 리뉴얼 작업을 종료하고 NAS 중앙관리로 전환.
> **미국주식 모의투자 매매 검증은 이 문서대로 다른 PC에서 진행한다.**
> 작성: 2026-07-04 · KIS 모의계좌 실키 확보 상태.

---

## 0. 결론 먼저 (지금 상태)

- 코드는 **정상**. 예약매매 엔진이 kis_us(한국투자 해외주식) 어댑터로 AAPL 시세($308.63) 조회 +
  주문 시도까지 도달함을 확인(2026-07-04). **버그(async 경로 미배선→Alpaca 폴백)는 수정 완료**(커밋 a2b1a6d4).
- 유일한 미체결 사유: **KIS 모의서버가 "모의투자 영업일이 아닙니다"로 거부** — KIS 해외주식 모의투자는
  **한국 영업일** 기준 게이팅. 한국 주말/장외엔 미국장이 열려 있어도 주문을 안 받음.
- → **한국 평일 + 미국장 세션이 겹치는 시간에 실행하면 체결됨.**
  미국장(서머타임): **한국시간 화~토 새벽 22:30~05:00**. 실제 주문 가능 창 = **한국 평일 밤**
  (월·화·수·목 22:30~24:00 이후). 권장: **화·수·목 밤 23:00경**.

## 1. 다른 PC 준비 (5분)

```bash
# 1) 리뉴얼 소스 받기 (둘 중 하나)
#    GitHub(전체 이력, 권장):
git clone git@github.com:tak21542154-ux/openclaw-workspace.git
#    또는 NAS 중앙 허브:
git clone "\\192.168.45.103\homes\애플 백업\_Git저장소\리뉴얼프로젝트.git"

cd openclaw-workspace/alpha_system/alpha-backend   # (GitHub 클론 시)
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

## 2. KIS 모의계좌 키 (.env 에 설정 — 이미 확보됨)

`alpha-backend/.env` 에 아래 넣기 (실키는 사장 텔레그램/이 세션 기록 참조):
```
KIS_MOCK_ACCOUNT_C=6004566201
KIS_MOCK_APP_KEY_C=PSJBBD6V3X2QnrsHs4eP3JOEhQPv9hyGxixg
KIS_MOCK_APP_SECRET_C=<이 세션 .env 참조>
```
> ⚠️ KIS 토큰 발급은 **키당 1분에 1회** 제한. 모의서버 주문은 **초당 1건** — 간격 1.2초 이상.

## 3. 백엔드 기동 + 계정/전략 세팅

```bash
cd alpha-backend
python -m uvicorn main:app --host 0.0.0.0 --port 8000 &
```
- 이미 등록된 전략이 로컬 sqlite(alpha.db)에 있으면 재사용. 없으면 아래로 재등록.
- boss 계정(다이아 등급) 없으면: 회원가입 후 `apply_deposit(db, user, grade="diamond")` 로 승급
  (무료체험 등급은 us_stock 차단됨 — 반드시 유료 등급).

**AAPL 전략 재등록 (필요 시):**
```bash
# 로그인 → 토큰
TOK=$(curl -s -X POST localhost:8000/api/auth/login -H 'Content-Type: application/json' \
  -d '{"username":"boss","password":"alpha2026!"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['access_token'])")
# kis_us 인스턴스
curl -s -X POST localhost:8000/api/instances -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d '{
  "name":"미국주식 모의","broker_type":"kis_us","account_no":"6004566201",
  "api_key":"...","api_secret":"...","is_mock":true,"asset_class":"us_stock","auto_start":true}'
# AAPL 시장가 진입 전략 (인스턴스 id 넣기)
curl -s -X POST localhost:8000/api/strategies/scheduled -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d '{
  "instance_id":<ID>,"asset_class":"us_stock","symbol":"AAPL","symbol_name":"애플",
  "entry_condition_type":"market","entry_value":0,"entry_size_type":"shares","entry_size_value":1,
  "take_profit_pct":2.0,"stop_loss_pct":1.5,"use_market_exit":true,"expires_in_days":5,
  "consent_accepted":true,"consent_signature":"유경탁"}'
```

## 4. 체결 관찰 (한국 평일 밤 미장 세션)

```bash
# 전략 상태 폴링 (엔진 30초 주기)
watch -n 30 "sqlite3 alpha.db \"SELECT id,symbol,status,entry_fill_price,entry_fill_qty FROM scheduled_strategies WHERE symbol='AAPL'\""
# 백엔드 로그에서 주문 결과
grep -iE 'AAPL|해외|체결|주문|영업일' /tmp/alpha_backend.log | tail
```
- `status: pending_entry → entered` = 매수 체결. 이후 TP+2%/SL-1.5% 자동 관리.
- 여전히 "모의투자 영업일이 아닙니다" 나오면 → 아직 KIS 모의 해외 세션 밖. 한국 평일 23시경 재시도.

## 5. 검증 스크립트 (실서버 왕복)

```bash
KIS_APP_KEY=... KIS_APP_SECRET=... KIS_ACCOUNT_NO=6004566201 KIS_MOCK=1 KIS_US_ORDER=1 \
  python scripts/verify_kis_overseas.py   # 저가 지정가 접수→취소 (무체결 안전 테스트)
```

## 6. 실전 전환 시

- 실전계좌(4483012001)에 예수금 입금 후 is_mock=false. 실전은 영업일 게이팅 없이 미장 세션에 바로 체결.
- ⚠️ 실전은 실제 돈 — 소액(1주)부터. 호가단위/체결조회는 hantu_broker/kis_overseas 이미 반영됨.

## 알아둘 것
- 이 문서 + 전체 매매환경: `HANDOFF/04_TRADING_ENV.md`, `07_DEV_PLAN.md` 참조.
- kis_us 어댑터: `app/adapters/kis_overseas_broker.py` (시세 NAS→NYS 폴백, 시장가=±5% 지정가 에뮬).
- 엔진: `app/engine/scheduled_strategy_engine.py` (_get_current_price us_stock 분기, _evaluate_one).
