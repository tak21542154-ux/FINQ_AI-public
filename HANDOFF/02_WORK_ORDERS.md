# 02_WORK_ORDERS — 알파시스템 리뉴얼 정밀 작업지시서

> **대상 독자**: 이 문서만 읽고 한 달간 매일 코딩을 이어갈 다음 AI/개발자.
> **원칙**: 추측 금지. 모든 지시는 실제 코드(`파일경로:함수명`) 근거. 모르면 먼저 읽어라.
> **브랜치**: `FINQ_AI` (라이브 `main`=옛 v19, Render 자동배포). **검증 전 main 머지/배포 금지.**
> **루트**: `/home/kai4989/.openclaw/workspace/alpha_system` (WSL Ubuntu). 백엔드 = `alpha-backend/`.
> **상호참조**: 전체 아키텍처는 `HANDOFF/00_START_HERE.md`, 연결 규약은 `INTEGRATION_CONFIG.md`, 법적 모델은 `ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md`.

---

## 0. 공통 규약 (모든 작업지시 공통 — 반드시 먼저 숙지)

### 0.1 실행/테스트 커맨드 (전부 WSL bash 기준)

```bash
# 백엔드 로컬 실행 (SQLite alpha.db)
cd /home/kai4989/.openclaw/workspace/alpha_system/alpha-backend
.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000
# 또는 자동 재시작:  .venv/bin/python watchdog.py

# 테스트 (스케줄러 끄고 — 안 그러면 백그라운드 루프가 테스트를 방해)
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q

# 특정 테스트만
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest tests/test_scheduled_dca.py -q

# 전자산군 E2E (고급전략)
.venv/bin/python e2e_advanced_strategy.py
```

### 0.2 **핵심 패턴 — 새 예약매매 기능은 전부 이 5단계로 추가한다**

기존 물타기(DCA)/절반익절/반복매매/보유선/종가매도가 **모범 사례**다. 새 기능(분할매수·신용거래·MACD진입 등)도 **똑같은 5단계**로 붙인다:

| 단계 | 파일 | 무엇을 |
|------|------|--------|
| ① 컬럼 추가 | `alpha-backend/app/models/models.py` → `class ScheduledStrategy` | ORM 컬럼 선언 (신규 DB 는 `create_all` 이 생성) |
| ② 런타임 마이그레이션 | `alpha-backend/app/db/runtime_migrations.py` → `PENDING_COLUMNS` 튜플 | 기존 DB(로컬 sqlite/기존 Postgres)에 `ALTER TABLE ADD COLUMN` idempotent 추가 |
| ③ API 스키마 | `alpha-backend/app/api/routes/scheduled_strategy.py` → `class ScheduledStrategyCreate` + `create_scheduled()` 의 `ScheduledStrategy(...)` 생성자 | 입력 검증(Pydantic `Field`) + DB 저장 |
| ④ 엔진 로직 | `alpha-backend/app/engine/scheduled_strategy_engine.py` | 순수 판정 함수(`_xxx_should`) + 실행 함수(`_execute_xxx`) 작성 후 `_evaluate_one()` 의 우선순위 체인에 삽입 |
| ⑤ 프론트 폼 | `alpha-mobile/app/scheduled-new.tsx` (등록 폼) + `alpha-mobile/app/(tabs)/scheduled.tsx` (목록) | 토글/입력 추가 후 POST body 에 필드 매핑 |

각 단계 실제 코드 인용은 **부록 A (모범 사례 상세 인용)** 참조 — 새 기능 작성 전 반드시 읽어라.

### 0.3 엔진 평가 체인 (`_evaluate_one` — 우선순위가 곧 매매 순서)

`scheduled_strategy_engine.py:_evaluate_one()` (line 620~745). `status=='entered'` 일 때 아래 순서로 평가하며, **각 분기는 실행 후 `return`** (한 폴링 사이클에 하나만):

```
status == 'entered':
  0) 종가매도(sell_at_close)     line 699  → _execute_exit(reason="close_time")
  1) 차수 물타기(_dca_should_add) line 714  → _execute_dca_add()
  2) 절반매도(half_sell_pct)      line 719  → _execute_half_sell()
  3) 전량 청산(_check_exit_condition) line 727 → _execute_exit()
```

새 진입 지표(MACD 등)는 `pending_entry` 분기의 `_entry_met()` (line 138) 에, 새 청산/포지션 관리 로직은 위 체인의 적절한 우선순위에 삽입한다.

### 0.4 법적 가드레일 (위반 시 서비스 폐쇄 리스크)

- 봇 임의 자동매매 **금지**(자본시장법 §6 무인가 일임매매). **사용자 사전 동의 조건 자동실행(ScheduledStrategy)만 합법**.
- 모든 실주문은 `_audit_real_order()` (engine line 593) → `audit_service.log_order_audit()` 로 **감사로그 필수**. 새 주문 함수 작성 시 성공/실패 양쪽 다 감사 남겨라.
- 신규 진입/청산 조건은 등록 시점 `user_consent_text` 스냅샷에 포함되는 조건이어야 한다(사용자가 동의한 조건만 실행).

### 0.5 브로커 어댑터 계약 (자산군별 메서드 시그니처)

`scheduled_strategy_engine._place_buy` (line 271) / `_execute_exit` (line 344) 가 자산군별로 분기하는 표준:

| 자산군 | 매수 | 매도 | 현재가 | 잔고 |
|--------|------|------|--------|------|
| `stock`/`us_stock` | `broker.buy(sym, int(qty), price, "limit")` | `broker.sell(sym, int(qty), price, "market"|"limit")` | `broker.get_quote(sym)` → `.current_price`/`.price` | `broker.get_balance()` → `.available_cash` |
| `crypto` | `broker.buy_limit(sym, price, qty)` | `broker.sell_market(sym, qty)` / `broker.sell_limit(sym, price, qty)` | `broker.get_ticker(sym)` → `.trade_price` | `List[CryptoBalance]` |
| `spot`/`futures` | `broker.create_order(sym,"buy",qty,price,"limit")` | `broker.create_order(sym,"sell",qty,price,...)` | `broker.fetch_ticker(sym)` → `["last"]` | ccxt dict |

`OrderResult` (증권사) = `dataclass(success, order_no, message, filled_qty, filled_price)` — `alpha-backend/app/adapters/broker_base.py:6`. CCXT 는 dict(`id`,`average`...). 성공판정은 `_order_ok()` (engine line 184), 체결가 추출은 `_fill_price()` (line 197).

---

# 작업지시 목록

- [WO-1] 분할매수/매도 (시간분할 bsec·bcnt / ssec·scnt)
- [WO-2] MACD / 이동평균 교차(MA) / 볼린저(BB) 진입 지표
- [WO-3] 실브로커 체결확인 정밀화 (접수=체결 제거, 체결조회 TR, 이중주문 방지)
- [WO-4] 키움 조건검색 (OnReceiveCondition) → 시그널 전용
- [WO-5] 신용거래 (신용융자 매수 loandt/singb)
- [WO-6] 테마매매
- [WO-7] OCX 브리지 클라우드 토폴로지 (역방향 터널)
- [WO-8] 홈페이지 수익 파이프라인 (체결 → 고객별 → cafe24)
- [WO-9] 결제/라이센스/온보딩 출시
- [WO-10] 보안 로테이션 (FTP 비번/API 키)

각 항목: **배경/목적 · 손대는 파일 · 데이터모델 · API 계약 · 엔진 로직 위치 · 프론트 연동 · 완료판정 · 테스트 지침 · 검증 커맨드**.

---

## [WO-1] 분할매수/매도 (시간분할 — 구버전 bsec·bcnt / ssec·scnt 이식)

### 배경/목적
구버전 ALPHA-LABEL 은 대량 주문을 시장충격 없이 체결하려 **시간분할**을 썼다: `bsec`(분할 간격 초) × `bcnt`(분할 횟수) 로 매수를, `ssec`/`scnt` 로 매도를 N회 나눠 넣었다. 현재 예약매매는 진입/청산을 각각 1회에 전량 처리한다(`_execute_entry`/`_execute_exit`). 이를 **N분할 실행**으로 확장한다. 물타기(DCA)는 "가격 하락 시" 추가매수지만, 분할매수는 "시간 경과 시" 균등 추가매수로 트리거가 다르다 — 별도 기능.

### 손대는 파일
- `alpha-backend/app/models/models.py` (`ScheduledStrategy` 컬럼 추가)
- `alpha-backend/app/db/runtime_migrations.py` (`PENDING_COLUMNS`)
- `alpha-backend/app/api/routes/scheduled_strategy.py` (`ScheduledStrategyCreate` + 생성자)
- `alpha-backend/app/engine/scheduled_strategy_engine.py` (분할 실행 함수 + `_evaluate_one` 체인)
- `alpha-mobile/app/scheduled-new.tsx` (폼)
- `alpha-backend/tests/test_scheduled_split.py` (신규)

### 데이터모델 변경
`ScheduledStrategy` 에 컬럼 추가 (물타기 컬럼 바로 아래에 같은 스타일로):

```python
# ── 시간분할 매수/매도 (구버전 bsec·bcnt / ssec·scnt 이식) ──
buy_split_count   = Column(Integer, default=1)     # bcnt: 매수 분할 횟수 (1=단발)
buy_split_sec     = Column(Integer, default=0)     # bsec: 분할 간격(초). 0=비활성
buy_split_done    = Column(Integer, default=0)     # 런타임: 실행된 매수 분할 수
buy_split_last_at = Column(DateTime(timezone=True), nullable=True)  # 마지막 분할 체결 시각
sell_split_count  = Column(Integer, default=1)     # scnt: 매도 분할 횟수
sell_split_sec    = Column(Integer, default=0)     # ssec
sell_split_done   = Column(Integer, default=0)     # 런타임: 실행된 매도 분할 수
sell_split_last_at= Column(DateTime(timezone=True), nullable=True)
```

`runtime_migrations.py` `PENDING_COLUMNS` 끝에 추가 (기존 `scheduled_strategies` DCA 블록과 동일 패턴):

```python
("scheduled_strategies", "buy_split_count",  "buy_split_count INTEGER NOT NULL DEFAULT 1"),
("scheduled_strategies", "buy_split_sec",    "buy_split_sec INTEGER NOT NULL DEFAULT 0"),
("scheduled_strategies", "buy_split_done",   "buy_split_done INTEGER NOT NULL DEFAULT 0"),
("scheduled_strategies", "buy_split_last_at","buy_split_last_at TIMESTAMP"),
("scheduled_strategies", "sell_split_count", "sell_split_count INTEGER NOT NULL DEFAULT 1"),
("scheduled_strategies", "sell_split_sec",   "sell_split_sec INTEGER NOT NULL DEFAULT 0"),
("scheduled_strategies", "sell_split_done",  "sell_split_done INTEGER NOT NULL DEFAULT 0"),
("scheduled_strategies", "sell_split_last_at","sell_split_last_at TIMESTAMP"),
```

> ⚠️ SQLite 는 `ALTER TABLE ADD COLUMN` 의 DEFAULT 로 `CURRENT_TIMESTAMP` 같은 비상수는 불가하므로 `*_last_at` 은 `TIMESTAMP`(nullable)만. `_add_column_safe` (migrations line 76) 가 Postgres 는 `IF NOT EXISTS` 붙여줌.

### API 계약
`ScheduledStrategyCreate` (routes line 41)에 필드 추가:

```python
buy_split_count: int = Field(default=1, ge=1, le=20)
buy_split_sec:   int = Field(default=0, ge=0, le=3600)
sell_split_count:int = Field(default=1, ge=1, le=20)
sell_split_sec:  int = Field(default=0, ge=0, le=3600)
```

`create_scheduled()` 의 `ScheduledStrategy(...)` 생성자(line 263)에 `buy_split_count=body.buy_split_count, ...` 매핑. 엔드포인트 자체는 기존 그대로:
`POST /api/strategies/scheduled` → `ScheduledStrategyOut`.

### 엔진 로직 위치
- **판정 함수** (새로, 순수함수 — 테스트 용이):
  ```python
  def _buy_split_ready(strategy, now: datetime) -> bool:
      """분할매수 다음 tranche 실행 시점 도달 여부."""
      if (strategy.buy_split_count or 1) <= 1:
          return False
      if (strategy.buy_split_done or 0) >= (strategy.buy_split_count or 1):
          return False
      last = strategy.buy_split_last_at
      if last is None:
          return True  # 첫 tranche 는 진입 즉시
      if last.tzinfo is None:
          last = last.replace(tzinfo=timezone.utc)   # tz 보정 (line 630 패턴 참조)
      return (now - last).total_seconds() >= (strategy.buy_split_sec or 0)
  ```
- **실행 함수**: `_execute_dca_add` (line 464)를 복제해 `_execute_buy_split` 작성. 차이: 수량 = `entry_size_value / buy_split_count`, 갱신 필드는 `buy_split_done += 1`, `buy_split_last_at = now`, 평단은 `_weighted_avg`(line 443) 재사용.
- **체인 삽입**: `_evaluate_one` (line 697) `status=='entered'` 분기에서 **차수 물타기(line 714)보다 먼저** 넣는다 (분할이 우선). 단, `pending_entry` → `entered` 전이는 첫 tranche 로 처리:
  - `_execute_entry` (line 284) 성공 시 `buy_split_done=1, buy_split_last_at=now` 세팅하도록 확장하거나,
  - 진입을 `market`/조건충족 후 `entered` 로 만들고 나머지 tranche 를 entered 체인에서 처리.
- **매도 분할**: `_check_exit_condition`(line 152)이 청산 사유를 반환하면 전량이 아니라 `entry_fill_qty / sell_split_count` 씩 `sell_split_sec` 간격으로 매도. `_execute_half_sell`(line 521)을 일반화한 `_execute_sell_split` 로 구현. `sell_split_done == sell_split_count` 도달 시 status='exited'.

### 프론트 연동
- **클라이언트**: alpha-mobile (Expo). 화면 `alpha-mobile/app/scheduled-new.tsx` — line 72~73 의 `recursive` 토글 패턴을 그대로 복사해 `splitEnabled` + count/sec 입력 추가, line 161~178 의 POST body 매핑 블록에 `buy_split_count` 등 추가.
- 목록 화면 `alpha-mobile/app/(tabs)/scheduled.tsx` 에 "분할 3/5회" 뱃지 표시(선택).

### 완료판정 (acceptance)
- [ ] `buy_split_count=3, buy_split_sec=10` 등록 시 3회에 걸쳐(≈10초 간격) 균등 수량 매수 체결, `entry_fill_qty` 누적·평단 정확.
- [ ] 각 tranche 마다 `_audit_real_order` 감사로그 SUCCESS 기록(BUY, dca 아닌 split 표기).
- [ ] `sell_split_count=2` 청산 시 2회 분할 매도, 마지막에 status='exited', `realized_pnl` 합산.
- [ ] `count=1` 이면 기존 단발 동작과 100% 동일(회귀 없음).

### 테스트 작성 지침
`alpha-backend/tests/test_scheduled_split.py`. `test_scheduled_dca.py` 의 `_strat(**kw)` SimpleNamespace 헬퍼 패턴(line 9)을 그대로 차용. 순수함수 `_buy_split_ready`/`_sell_split_ready` 만 단위 테스트(브로커 mock 불필요):
```python
def test_buy_split_first_tranche_immediate():
    s = _strat(buy_split_count=3, buy_split_sec=10, buy_split_done=0, buy_split_last_at=None)
    assert _buy_split_ready(s, datetime.now(timezone.utc)) is True
def test_buy_split_respects_interval():
    now = datetime.now(timezone.utc)
    s = _strat(buy_split_count=3, buy_split_sec=10, buy_split_done=1,
               buy_split_last_at=now - timedelta(seconds=5))
    assert _buy_split_ready(s, now) is False
def test_buy_split_respects_count():
    s = _strat(buy_split_count=3, buy_split_done=3, buy_split_last_at=None)
    assert _buy_split_ready(s, datetime.now(timezone.utc)) is False
```

### 검증 커맨드
```bash
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest tests/test_scheduled_split.py -q
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -c "from app.db.runtime_migrations import PENDING_COLUMNS; assert any('buy_split_count' in c[1] for c in PENDING_COLUMNS)"
.venv/bin/python e2e_advanced_strategy.py   # 회귀 확인
```

---

## [WO-2] MACD / 이동평균 교차(MA) / 볼린저(BB) 진입 지표

### 배경/목적
현재 진입 조건은 `market`/`price_below`/`price_above`/`rsi_below` 4종(engine `_check_entry_condition` line 89, `_entry_met` line 138). 지표 계산은 **이미 준비됨**: `alpha-backend/app/engine/indicators.py` 에 `macd()`(line 53), `ema()`(line 14)/`sma()`(line 6)/`moving_averages()`(line 98), `bollinger_bands()`(line 80). 남은 일은 이 지표들을 **진입 조건 타입으로 배선**하는 것뿐이다. `rsi_below` 가 이미 캔들 기반 진입의 **완성된 레퍼런스**(부록 A.4).

### 손대는 파일
- `alpha-backend/app/engine/scheduled_strategy_engine.py` (`_entry_met` 확장)
- `alpha-backend/app/api/routes/scheduled_strategy.py` (`entry_condition_type` pattern 확장)
- `alpha-mobile/app/scheduled-new.tsx` (진입 타입 선택 UI)
- `alpha-backend/tests/test_entry_indicators.py` (신규)

### 데이터모델 변경
**컬럼 추가 불필요.** `entry_condition_type`(문자열)과 `entry_value`(float)로 표현. 파라미터가 더 필요하면(예: MACD fast/slow/signal, MA 단기/장기) 기존 `indicators_snapshot`(JSON, models line 500) 대신 재사용하거나, 필요 시 아래 컬럼만:
```python
# 지표 파라미터 (선택 — 기본값이면 컬럼 없이 상수 사용)
entry_indicator_params = Column(JSON, default={})   # {"fast":12,"slow":26,"signal":9} 등
```
(migrations: `("scheduled_strategies","entry_indicator_params","entry_indicator_params TEXT")` — SQLite JSON 은 TEXT.)

### API 계약
`ScheduledStrategyCreate.entry_condition_type` (routes line 49) 의 `Field(pattern=...)` 확장:
```python
entry_condition_type: str = Field(
    default="price_below",
    pattern="^(price_below|price_above|rsi_below|macd_golden|ma_golden|bb_lower|market)$",
)
```
- `macd_golden`: MACD line 이 signal line 을 **상향 돌파**(직전 봉 hist<0, 현재 봉 hist≥0)
- `ma_golden`: 단기 MA(예 5) 가 장기 MA(예 20) 를 **상향 돌파** (골든크로스)
- `bb_lower`: 종가가 볼린저 하단 밴드 **이하** (과매도 반등 진입)

`entry_value` 의미: `ma_golden` 은 미사용(파라미터는 params), `bb_lower` 는 미사용, `macd_golden` 은 미사용. 하위호환을 위해 검증만 완화.

### 엔진 로직 위치
`_entry_met` (engine line 138) — `rsi_below` 블록(line 140~148)을 **패턴 그대로 복제**해 분기 추가:

```python
async def _entry_met(strategy, broker, current_price) -> bool:
    et = strategy.entry_condition_type
    if et == "rsi_below":
        ...  # 기존 (line 140~148)
    if et in ("macd_golden", "ma_golden", "bb_lower"):
        closes = await _recent_closes(broker, strategy.asset_class, strategy.symbol, n=60)
        if not closes or len(closes) < 35:   # macd slow26+signal9 여유
            return False
        from app.engine import indicators as ind
        if et == "macd_golden":
            m = ind.macd(closes)
            hist = [h for h in m["histogram"] if h is not None]
            return len(hist) >= 2 and hist[-2] < 0 <= hist[-1]
        if et == "ma_golden":
            p = (strategy.entry_indicator_params or {})
            short = ind.sma(closes, int(p.get("short", 5)))
            long_ = ind.sma(closes, int(p.get("long", 20)))
            return (short[-2] is not None and long_[-2] is not None
                    and short[-2] <= long_[-2] and short[-1] > long_[-1])
        if et == "bb_lower":
            bb = ind.bollinger_bands(closes)
            return bb["lower"][-1] is not None and current_price <= bb["lower"][-1]
    return _check_entry_condition(strategy, current_price)
```

`_recent_closes` (line 103) 는 이미 stock=`FinanceDataReader`, crypto=어댑터 캔들을 반환하므로 **그대로 재사용**. n 만 60 으로 늘려 호출(MACD 26+9 필요).

### 프론트 연동
- alpha-mobile `scheduled-new.tsx` line 161 근처의 `entry_condition_type` 선택 UI 에 옵션 추가. TS 리터럴 유니온(line 215 `as 'price_below'|'price_above'|'market'`)에 신규 타입 추가.

### 완료판정
- [ ] `entry_condition_type="macd_golden"` 등록 후, MACD 히스토그램이 음→양 전환하는 봉에서 진입 트리거(캔들 fixture 로 검증).
- [ ] `ma_golden` 골든크로스 봉에서만 진입, 데드크로스/횡보에선 진입 안 함.
- [ ] `bb_lower` 종가가 하단밴드 이하일 때만 진입.
- [ ] 캔들 부족(len<35)이면 조용히 보류(진입 안 함, 크래시 없음) — `rsi_below` 와 동일 안전동작.

### 테스트 작성 지침
`tests/test_entry_indicators.py`. 지표 함수는 순수함수이므로 **캔들 리스트 fixture 직접 주입**해 테스트. `_entry_met` 는 async → `broker` 를 `_recent_closes` 를 monkeypatch 하거나, 판정 로직을 순수함수(`_macd_golden(closes)`)로 분리해 그것만 테스트(권장 — DCA 테스트가 이 방식). 예:
```python
def test_macd_golden_detects_cross():
    closes = [100,101,...]  # 하락 후 반등 시퀀스
    m = indicators.macd(closes)
    # 히스토그램 음→양 전환 존재 확인
```

### 검증 커맨드
```bash
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest tests/test_entry_indicators.py tests/test_indicators*.py -q
```

---

## [WO-3] 실브로커 체결확인 정밀화 (접수=체결 제거 · 체결조회 TR · 이중주문 방지)

### 배경/목적 (★가장 위험도 높은 작업 — 실돈)
현재 KIS(한투) `buy`/`sell` 은 **주문 접수(rt_cd=="0")를 곧 체결로 간주**한다:
`alpha-backend/app/adapters/hantu_broker.py:138`
```python
if data.get("rt_cd") == "0":
    return OrderResult(success=True, order_no=..., filled_qty=qty, filled_price=price)
```
→ 실제로는 **미체결(지정가 미도달)일 수 있는데 filled_qty=qty 로 반환**. 예약매매 엔진은 이 값을 진입 체결로 믿고 매도 모니터링을 시작한다 → **유령 포지션** 위험. `db_broker.py`, `kiwoom_bridge_broker.py`(line 175~222) 도 동일 패턴. `order_engine._check_fill` (line 278)은 DB `Order.status=='EXECUTED'` 만 보고 **증권사 체결조회 TR 폴링이 없다**(주석에 "향후 확장").

### 손대는 파일
- `alpha-backend/app/adapters/hantu_broker.py` (buy/sell: 접수와 체결 분리 + 체결조회 메서드 신규)
- `alpha-backend/app/adapters/db_broker.py` (동일)
- `alpha-backend/app/adapters/broker_base.py` (`OrderResult` 에 `accepted` 필드 + `get_order_status` 추상 메서드)
- `alpha-backend/app/engine/order_engine.py` (`_check_fill` line 278 을 증권사 TR 폴링으로 교체)
- `alpha-backend/app/engine/scheduled_strategy_engine.py` (`_execute_entry` line 284: 접수 후 체결 확인 폴링)
- `alpha-backend/tests/test_order_fill_confirmation.py` (신규)

### 데이터모델 변경
`OrderQueue` 에 이미 `broker_order_no`/`filled_qty`/`filled_price` 존재(models line 247~249, 2026-07 추가됨). **이중주문 방지용 멱등키** 컬럼 추가 권장:
```python
# OrderQueue
client_order_id = Column(String(40), nullable=True, index=True)  # 멱등키(중복 제출 차단)
```
migrations: `("order_queue","client_order_id","client_order_id VARCHAR(40)")`.
`ScheduledStrategy` 는 컬럼 불필요 — `status`(pending_entry/entered) 자체가 상태머신.

### API 계약 (증권사 TR — 백엔드 내부, 외부 노출 아님)
KIS 체결조회 TR 을 hantu/db_broker 에 추가:
- **일별 주문체결 조회**: `GET /uapi/domestic-stock/v1/trading/inquire-daily-ccld`
  - tr_id: 모의 `VTTC8001R` / 실전 `TTTC8001R` (3개월 이내). params: `CANO`, `ACNT_PRDT_CD`, `INQR_STRT_DT`, `INQR_END_DT`, `SLL_BUY_DVSN_CD`(00전체), `PDNO`, `ODNO`(주문번호), `CCLD_DVSN`(01체결/02미체결), 등.
  - 응답 `output1[]` 의 `tot_ccld_qty`(총체결수량), `avg_prvs`(체결평균가), `rmn_qty`(잔량)로 판정.
- 신규 메서드:
  ```python
  async def get_order_status(self, order_no: str, code: str = "") -> dict:
      """{'filled_qty': int, 'avg_price': float, 'remaining': int, 'done': bool}"""
  ```

### 엔진 로직 위치
1. **broker buy/sell 정직화** — `hantu_broker.py:buy` (line 122):
   접수 성공 시 `filled_qty=0, filled_price=0` 으로 반환하고 새 필드 `accepted=True` 표시. (지정가는 즉시체결 미확정.)
   ```python
   if data.get("rt_cd") == "0":
       return OrderResult(success=True, accepted=True,
                          order_no=data.get("output",{}).get("ODNO",""),
                          filled_qty=0, filled_price=0.0)
   ```
   (시장가 `ord_dvsn=="01"` 는 즉시체결 가정 유지 가능하나, 안전하게는 체결조회로 확인.)
2. **order_engine._check_fill** (line 278): DB 대신 `adapter.get_order_status(broker_order_no, code)` 폴링. `done==True && filled_qty>0` 이면 True, 실제 `filled_qty/avg_price` 로 `_mark_order_filled`(line 306) 호출. `_execute_order` (line 262)의 `if result.filled_qty>0` 즉시체결 경로는 mock/시장가만 타도록 유지.
3. **scheduled_strategy_engine._execute_entry** (line 284): `_place_buy`(line 271) 가 `accepted` 만 준 경우, DB status='entered' 로 확정하기 전에 **체결조회 폴링**(짧게, 예 15초). 미체결이면 status 유지(`pending_entry` 그대로) + 다음 폴링에서 `get_order_status` 재확인. `entry_fill_price`/`entry_fill_qty` 는 **실제 체결값**만 기록.
4. **이중주문 방지**: `create_and_enqueue`(order_engine line 110)에서 `client_order_id`(예: `f"{strategy_id}-{tier}-{yyyymmddHHMM}"`) 를 부여하고, 동일 `client_order_id` 가 이미 `order_queue` 에 있으면 재제출 스킵. 예약매매 엔진의 `_dca_should_add`/분할은 이미 `dca_current_tier`/`*_done` 로 멱등하지만, 폴링 사이 경합(같은 폴링 두 번) 방지를 위해 `_evaluate_one` 진입 직후 in-memory 락(`_inflight: set[int]`) 도입 권장.

### 프론트 연동
직접 없음(백엔드 내부). 단, 예약매매 상세(`alpha-mobile/app/(tabs)/scheduled.tsx`)에 "미체결 대기중" 상태 노출을 위해 `_to_dict`(routes line 124)에 `entry_pending`(접수했으나 미체결) 플래그 추가 고려.

### 완료판정
- [ ] KIS 모의계좌에서 **체결 안 되는 지정가**(현재가에서 크게 벗어난 가격) 매수 → 엔진이 status='entered' 로 만들지 **않음**(유령 포지션 미발생), 감사로그에 "접수/미체결" 기록.
- [ ] 실제 체결되는 시장가/근접지정가 → `entry_fill_price`=실제 체결평균가, `entry_fill_qty`=실체결수량.
- [ ] 같은 tranche 를 두 폴링이 동시 처리해도 주문 1건만 나감(`client_order_id` 중복 차단 로그).
- [ ] `get_order_status` 가 잔량/체결량을 정확히 반환(모의계좌 왕복 확인).

### 테스트 작성 지침
`tests/test_order_fill_confirmation.py`. 실계좌 없이: `httpx` 응답을 monkeypatch(`test_broker_kis.py`/`test_broker_kis_structure.py` 참조)해 rt_cd=="0"+미체결 output 을 넣고 `OrderResult.filled_qty==0` 확인. `_check_fill` 은 `get_order_status` 를 stub 으로 주입해 done 전이 검증. 실왕복은 `e2e_kis_mock_trade.py` 확장.

### 검증 커맨드
```bash
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest tests/test_order_fill_confirmation.py tests/test_broker_kis*.py -q
# KIS 모의 앱키 입력 후 (env: KIS_APP_KEY/KIS_APP_SECRET/KIS_ACCOUNT):
.venv/bin/python e2e_kis_mock_trade.py
```
> ⚠️ **의존성**: KIS 모의 앱키/계좌번호 필요(로드맵 "남은 것"). 코드는 준비, 키 입력 후 왕복 검증.

---

## [WO-4] 키움 조건검색 (OnReceiveCondition) → **시그널 전용**

### 배경/목적
구버전은 키움 OpenAPI+ 의 조건검색식(HTS 에서 저장한 종목 스크리너)을 `OnReceiveCondition`/`OnReceiveTrCondition` 이벤트로 받아 자동 편입했다. **법적 주의**: 조건검색 결과를 봇이 임의 매수하면 무인가 일임매매다. 따라서 **조건검색은 "시그널/추천"으로만** 구현하고, 실주문은 사용자가 조건검색 결과를 보고 예약매매로 등록하는 경로로만 연결한다(WILD_SNIPER 와 동일 정책 — `main.py:291` "추천만, 실주문 ✗").

### 손대는 파일
- `alpha-backend/broker_bridge/bridge_server.py` (OCX 조건검색 호출 — 사용자 PC 측)
- `alpha-backend/app/adapters/kiwoom_bridge_broker.py` (조건검색 프록시 메서드)
- `alpha-backend/app/api/routes/` 신규 `condition_search.py` (시그널 조회 API)
- `alpha-backend/app/models/models.py` (조건검색 결과 저장 — 또는 `SniperPendingSignal`(models line 506) 재사용)
- alpha-mobile / alpha-desktop 화면 (조건검색 결과 리스트 + "예약매매로 등록" 버튼)

### 데이터모델
신규 컬럼보다 **기존 `SniperPendingSignal`(models line 506) 재사용** 권장: `signal_type='entry'`, `reason='condition:<식이름>'`, `status='pending'`. 조건검색식 목록은 상태 없으니 별도 저장 불필요(호출 시 OCX 가 반환). 필요 시:
```python
class ConditionSearch(Base):
    __tablename__ = "condition_searches"
    id = Column(Integer, primary_key=True)
    instance_id = Column(Integer, ForeignKey("trading_instances.id"), index=True)
    cond_index = Column(String(10))   # 조건식 인덱스
    cond_name  = Column(String(100))  # 조건식 이름
    last_codes = Column(JSON, default=[])   # 최근 편입 종목
    updated_at = Column(DateTime(timezone=True))
```

### API 계약
- `GET /api/condition-search/list?instance_id=` → `[{"index":"0","name":"급등주"}...]` (OCX `GetConditionLoad`/`GetConditionNameList` 프록시)
- `GET /api/condition-search/run?instance_id=&index=&name=` → `{"codes":["005930",...], "signals":[...]}` (`SendCondition` 프록시, 결과를 `SniperPendingSignal` 로 저장)
- **실주문 없음.** "예약매매로 등록"은 기존 `POST /api/strategies/scheduled`(WO 공통) 재사용.

### 엔진 로직 위치
- **사용자 PC bridge** (`broker_bridge/bridge_server.py`): OCX 는 이벤트 기반(`OnReceiveTrCondition`)이라 요청/응답이 비동기. bridge 의 HTTP 핸들러(line 888 `_handle` dispatch)에 `/condition/list`, `/condition/run` 추가. `SendCondition(scrNo, condName, condIndex, 0)` 호출 후 `OnReceiveTrCondition` 콜백에서 종목코드 파싱, 폴링/이벤트-큐로 HTTP 응답에 담아 반환. (bridge 는 이미 `register_realtime`(line 674)/`order_buy`(line 692) 등 OCX 래핑 존재 — 같은 방식.)
- **백엔드 어댑터** (`kiwoom_bridge_broker.py`): `_get("/condition/list")`, `_get("/condition/run", index=, name=)` 프록시 메서드 추가(line 122 `get_quote` 패턴).
- **엔진 루프 불필요** — 조건검색은 사용자 요청 시 on-demand. 자동 편입 없음(법).

### 프론트 연동
- alpha-desktop(Electron, OCX 사용자) + alpha-mobile: "조건검색" 탭 → 조건식 선택 → 결과 종목 리스트 → 각 종목 "예약매매 등록"(scheduled-new 로 딥링크, symbol prefill).

### 완료판정
- [ ] bridge 가동 상태에서 `/api/condition-search/list` 가 HTS 저장 조건식 목록 반환.
- [ ] `/api/condition-search/run` 이 조건 충족 종목코드 리스트 반환, `SniperPendingSignal` 로 영속.
- [ ] **봇이 조건검색 결과를 자동 매수하지 않음**(감사: 실주문 로그 0건). 등록은 사용자 클릭 → 예약매매만.
- [ ] bridge 미가동 시 `ConnectionError` → 사용자에게 "실행_키움.bat 실행" 안내(kiwoom_bridge_broker line 74).

### 테스트 작성 지침
`tests/test_condition_search.py`. bridge 응답을 mock(`_get` monkeypatch)해 어댑터 파싱 검증. OCX 실호출은 사용자 PC 필요 → 단위 테스트는 mock, 실검증은 수동 체크리스트(`broker_bridge/README.md` 갱신).

### 검증 커맨드
```bash
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest tests/test_condition_search.py -q
# 실검증(사용자 PC): 실행_키움.bat → 영웅문 로그인 → curl http://localhost:5000/condition/list
```

---

## [WO-5] 신용거래 (신용융자 매수 — 구버전 loandt/singb 이식)

### 배경/목적
구버전은 신용융자(레버리지) 매수를 지원했다: `singb`(신용구분), `loandt`(대출일). KIS 는 `order-cash`(현금) 대신 **`order-credit`** 을 쓴다. **리스크 경고**: 신용은 반대매매/이자 리스크가 커 사용자 사전 동의 문구에 별도 고지 필수(법). MVP 는 신용**매수**만, 상환은 수동/후속.

### 손대는 파일
- `alpha-backend/app/adapters/hantu_broker.py` (신용매수 메서드 `buy_credit`)
- `alpha-backend/app/adapters/db_broker.py` (동일)
- `alpha-backend/app/models/models.py` (`ScheduledStrategy` 에 신용 플래그)
- `alpha-backend/app/db/runtime_migrations.py`
- `alpha-backend/app/api/routes/scheduled_strategy.py` (스키마 + 동의문구)
- `alpha-backend/app/engine/scheduled_strategy_engine.py` (`_place_buy` 분기)
- `alpha-mobile/app/scheduled-new.tsx` (신용 토글 + 경고 UI)

### 데이터모델 변경
```python
# ScheduledStrategy
use_credit   = Column(Boolean, default=False)   # singb: 신용융자 매수 여부
credit_type  = Column(String(4), default="")    # KIS CRDT_TYPE: 21(자기융자신규) 등
```
migrations: `("scheduled_strategies","use_credit","use_credit BOOLEAN NOT NULL DEFAULT 0")`, `("scheduled_strategies","credit_type","credit_type VARCHAR(4) DEFAULT ''")`.

### API 계약
`ScheduledStrategyCreate` 에 `use_credit: bool = False`, `credit_type: str = ""` 추가.
`create_scheduled` 에서 `use_credit==True` 면 **강화된 동의** 요구: `LEGAL_CONSENT_TEXT`(routes line 31)에 신용 경고 append + 별도 `credit_consent_accepted` 필수. 미동의 시 400.

### 엔진 로직 위치
- **broker**: `hantu_broker.py` 에 `buy_credit` 추가 — `order-cash` 대신 `POST /uapi/domestic-stock/v1/trading/order-credit`. tr_id: 실전 `TTTC0852U`(신용매수) / 모의는 신용 미지원일 수 있으니 mock 폴백. body 에 `CRDT_TYPE`, `LOAN_DT`(대출일). (line 122 `buy` 를 복제·수정.)
- **`_place_buy`** (engine line 271): stock 분기에서 `strategy.use_credit` 이면 `broker.buy_credit(...)` 호출:
  ```python
  if ac in ("stock","us_stock"):
      if getattr(strategy, "use_credit", False) and hasattr(broker, "buy_credit"):
          res = await _call(broker.buy_credit, sym, int(qty), price, strategy.credit_type or "21")
      else:
          res = await _call(broker.buy, sym, int(qty), price, "limit")
  ```
- 매도/청산은 신용상환 구분 필요할 수 있으나 MVP 는 일반 `sell` 로 시작(추후 상환 TR).

### 프론트 연동
- alpha-mobile `scheduled-new.tsx`: stock 자산군일 때만 "신용융자 매수" 토글 노출 + 빨간 경고 박스("이자/반대매매 리스크, 원금 초과 손실 가능"). 신용 체크 시 별도 동의 체크박스 강제.

### 완료판정
- [ ] `use_credit=True` 등록 시 `credit_consent` 없으면 400.
- [ ] 신용매수 주문이 `order-credit` TR 로 전송(로그 확인), 감사로그에 `credit` 표기.
- [ ] 모의계좌 신용 미지원 시 명확한 실패 메시지(무한 재시도 금지).
- [ ] `use_credit=False`(기본) 경로 완전 무변경(회귀 없음).

### 테스트 작성 지침
`tests/test_credit_order.py`: `buy_credit` httpx mock 으로 TR body 에 `CRDT_TYPE` 포함 확인. `_place_buy` 가 `use_credit` 에 따라 `buy` vs `buy_credit` 분기 선택하는지 stub broker 로 검증(부록 A.3 `_place_buy` 참조).

### 검증 커맨드
```bash
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest tests/test_credit_order.py -q
```
> ⚠️ 신용은 실계좌 신용약정 필요 — 모의 왕복 제한적. 실검증 전 법무 고지문구 확정.

---

## [WO-6] 테마매매

### 배경/목적
구버전 "테마매매" = 특정 테마(예: 2차전지, AI)의 종목군을 묶어 자금을 배분·순환매하는 전략. 법적으로 종목군 자동 발굴/편입은 일임 소지 → **"테마 바스켓 사전정의 + 사용자가 바스켓의 각 종목을 예약매매로 등록"** 형태로 합법화. 즉 테마는 **종목 추천 그룹**이고 실행은 예약매매.

### 손대는 파일
- `alpha-backend/app/models/models.py` (또는 신규 `app/models/theme.py`)
- `alpha-backend/app/api/routes/` 신규 `theme.py`
- `alpha-backend/app/services/` 신규 `theme_service.py` (테마별 종목 매핑 — 정적/큐레이션)
- alpha-mobile 테마 화면

### 데이터모델
```python
class ThemeBasket(Base):
    __tablename__ = "theme_baskets"
    id = Column(Integer, primary_key=True)
    name = Column(String(50))         # "2차전지"
    codes = Column(JSON, default=[])  # ["373220","006400",...]
    description = Column(Text, default="")
    is_active = Column(Boolean, default=True)
    updated_at = Column(DateTime(timezone=True))
```

### API 계약
- `GET /api/themes` → 테마 목록. `GET /api/themes/{id}` → 구성 종목 + 현재가.
- `POST /api/themes/{id}/register-scheduled` (body: 각 종목 진입/청산 파라미터) → 바스켓 종목들을 **각각** `ScheduledStrategy` 로 일괄 등록(내부적으로 `create_scheduled` 로직 반복 + 각각 동의 스냅샷).

### 엔진 로직 위치
**엔진 신규 로직 없음** — 등록된 예약매매를 기존 `run_scheduled_strategy_loop`(engine line 787)이 처리. 테마는 등록 UX 편의 계층.

### 프론트 연동
- alpha-mobile "테마" 탭: 카드 리스트 → 테마 선택 → 구성 종목 + 일괄 진입 파라미터 → 일괄 등록(동의 1회로 N종목).

### 완료판정
- [ ] `GET /api/themes` 큐레이션된 테마/종목 반환.
- [ ] 일괄 등록 시 바스켓 종목 수만큼 `ScheduledStrategy` 생성, 각각 `user_consent_text` 스냅샷.
- [ ] 봇이 테마 종목을 임의 편입/매수하지 않음(사용자 등록만).

### 테스트 작성 지침
`tests/test_theme.py`: 테마 CRUD + 일괄등록이 N개 `ScheduledStrategy` 생성하는지, 각 consent 필드 채워지는지 검증(`test_scheduled_*` 의 TestClient 패턴).

### 검증 커맨드
```bash
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest tests/test_theme.py -q
```

---

## [WO-7] OCX 브리지 클라우드 토폴로지 (사용자 PC ↔ 백엔드 역방향 터널)

### 배경/목적
키움 OCX 는 32비트 Windows COM 이라 클라우드(Render, Linux) 에서 못 돈다. 현재 백엔드→사용자PC bridge 는 **백엔드가 사용자 PC 로 HTTP 아웃바운드**(`kiwoom_bridge_broker.py:DEFAULT_BRIDGE_URL=localhost:5000`)를 가정 — **사용자 PC 가 공인 IP/포트포워딩이 없으면 백엔드가 사용자 PC 에 도달 불가**. 해결: **역방향 터널** — 사용자 PC bridge 가 백엔드로 **아웃바운드 WS 연결을 열고**, 백엔드가 그 WS 로 주문/조회 명령을 밀어넣고 응답을 받는다. 참조 분석: `OCX_COMMUNICATION_ANALYSIS_v1.md`.

### 손대는 파일
- `alpha-backend/broker_bridge/bridge_server.py` (WS 클라이언트 모드 — 백엔드로 접속)
- `alpha-backend/app/adapters/kiwoom_bridge_broker.py` (localhost 직접호출 → WS 세션 라우팅)
- `alpha-backend/app/ws/` (백엔드 WS 허브 — bridge 등록/명령 라우팅. 기존 `broker_hub_router`(main.py:281)/`run_bridge_relay`(main.py:144) 확인 후 확장)
- `broker_bridge/bridge_server.py:1019` `BRIDGE_INTERNAL_TOKEN` 인증 재사용

### 데이터모델
```python
class BridgeSession(Base):     # (또는 in-memory dict — 프로세스 재시작 시 재연결)
    __tablename__ = "bridge_sessions"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True)
    instance_id = Column(Integer, index=True)
    connected_at = Column(DateTime(timezone=True))
    last_ping_at = Column(DateTime(timezone=True))
    status = Column(String(20))   # online / offline
```
런타임 WS 매핑(`user_id → websocket`)은 in-memory(허브)로, DB 는 상태 표시용.

### API/프로토콜 계약 (WS 메시지)
- **연결**: bridge → 백엔드 `WSS /ws/bridge?token=<BRIDGE_INTERNAL_TOKEN>&instance_id=`. 인증은 `BRIDGE_INTERNAL_TOKEN`(bridge_server line 1019).
- **명령(백엔드→bridge)**: `{"type":"cmd","id":"<uuid>","method":"buy","args":{"code":"005930","qty":10,"price":70000}}`
- **응답(bridge→백엔드)**: `{"type":"result","id":"<uuid>","ok":true,"data":{"order_no":"...","filled_qty":...}}`
- 백엔드 어댑터는 request/response 를 `id` 로 매칭(future/dict), 타임아웃 15s.

### 엔진 로직 위치
- **bridge (사용자 PC)**: 기존 `--ws` 는 **서버 모드**(`ws://localhost:5001`, bridge_server line 1103 `serve`). 신규 **클라이언트 모드**(`--connect wss://<backend>/ws/bridge`) 추가 — 백엔드로 접속 유지, 수신 명령을 OCX 호출(`order_buy` line 692 등)로 dispatch 후 결과 회신.
- **백엔드 허브**: `run_bridge_relay`(main.py:144) 근처. WS 엔드포인트에서 bridge 등록 → `user_id/instance_id` 매핑 저장 → 어댑터가 명령 전송.
- **`kiwoom_bridge_broker.py`**: `_post("/order/buy",...)`(line 180) 를 "허브를 통해 해당 user 의 WS 세션으로 cmd 전송" 으로 교체. WS 미연결이면 기존 `ConnectionError`("실행_키움.bat 실행")과 동일 UX.

### 프론트 연동
- alpha-desktop: bridge 상태(online/offline) 표시, 재연결 버튼. 인스턴스 화면에 "브리지 연결됨 ✅".

### 완료판정
- [ ] 사용자 PC bridge 가 `--connect` 로 백엔드에 WS 접속 → 백엔드 허브에 online 등록.
- [ ] 백엔드 예약매매 엔진이 KiwoomBridgeBroker 통해 사용자 PC OCX 로 주문 왕복(mock 로 E2E).
- [ ] bridge 끊김 시 어댑터가 즉시 실패(무한대기 금지) + status offline.
- [ ] 토큰 없는 WS 접속 거부(`BRIDGE_INTERNAL_TOKEN` 검증).

### 테스트 작성 지침
`tests/test_bridge_tunnel.py`: 백엔드 WS 허브에 fake bridge WS 클라이언트 붙여 cmd/result 왕복·타임아웃·인증거부 검증. `websockets` 로 in-process 테스트.

### 검증 커맨드
```bash
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest tests/test_bridge_tunnel.py -q
# 실검증: 사용자 PC   python bridge_server.py --connect wss://alpha-system-backend.onrender.com/ws/bridge --token <...>
```

---

## [WO-8] 홈페이지 수익 파이프라인 (체결 → 고객별 집계 → cafe24 표시)

### 배경/목적
CRM 유입은 완료(`gnuboard_ingest.py` + `crm_ingest_hook.php`). 수익 집계도 완료(`profit_aggregator.py:recompute_all_profits`, `profit_aggregation_loop` 300초 배치, main.py:181). **남은 것**: (1) 실체결이 발생하면 즉시(또는 근실시간) 고객 수익이 갱신되도록 체결 지점에서 트리거, (2) 그 수익을 **cafe24 홈페이지에 표시**(고객 마이페이지/랭킹). 현재 파이프라인 끝단(백엔드 `Account.total_profit`)에서 홈페이지로 나가는 경로가 없다.

### 손대는 파일
- `alpha-backend/app/engine/order_engine.py` (`_mark_order_filled` line 306 후 profit 재계산 트리거)
- `alpha-backend/app/engine/scheduled_strategy_engine.py` (`_execute_exit` line 344 청산 후 `recompute_user_profit` 호출)
- `alpha-backend/app/api/routes/` (수익 조회 API — `/api/admin/profit` 이미 존재, 고객용/홈페이지용 추가)
- `alpha_system/_homepage_cafe24/` (마이페이지에 수익 표시 PHP + 백엔드 조회)
- `alpha-backend/app/services/profit_aggregator.py` (필요 시 push 방식 추가)

### 데이터모델
**컬럼 추가 불필요** — `Account.total_profit/total_profit_rate/invested_amount`(models line 63~68) 재사용. 시계열이 필요하면:
```python
class ProfitSnapshot(Base):
    __tablename__ = "profit_snapshots"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, index=True)
    snap_date = Column(String(10), index=True)   # YYYY-MM-DD
    total_profit = Column(Float, default=0.0)
    total_profit_rate = Column(Float, default=0.0)
    created_at = Column(DateTime(timezone=True))
```
(일별 랭킹/차트용. `profit_aggregation_loop` 이 매일 1행 upsert.)

### API 계약
- **체결→집계 트리거**(내부): `order_engine._mark_order_filled` 끝에서 `recompute_user_profit(db, user_id)`(profit_aggregator line 82) 호출. `_execute_exit`(engine line 344) 청산 성공 후 동일.
- **고객용**: `GET /api/profit/me` → `{total_profit, total_profit_rate, invested_amount, realized, unrealized}` (`recompute_account_profit` line 33 결과 형태).
- **홈페이지용**(서버토큰): `GET /api/gnuboard/profit?mb_id=` 또는 `POST /api/gnuboard/profit/batch` — `gnuboard_ingest.py:_verify_server_token`(line 29) 동일 인증. cafe24 PHP 가 마이페이지 로드시 호출.
- **랭킹**(선택): `GET /api/profit/ranking?period=` (익명화된 상위 수익률).

### 엔진 로직 위치
- `order_engine.py:_mark_order_filled`(line 306): DB commit 직후 `try: recompute_user_profit(db, task.user_id) except: pass`.
- `scheduled_strategy_engine.py:_execute_exit`(line 394~406 DB 갱신 블록) 뒤에 `recompute_user_profit` 호출(청산 = 실현손익 확정 시점).
- 기존 300초 배치(`profit_aggregation_loop`)는 안전망으로 유지.

### 프론트 연동
- **cafe24 홈페이지**: `_homepage_cafe24/` 마이페이지 템플릿에 PHP curl → `GET /api/gnuboard/profit?mb_id=$mb_id`(hook 패턴, `crm_ingest_hook.php` line 19 재사용) → 수익률 위젯 렌더. FTP 배포 필요(WO-10 보안 주의).
- alpha-mobile: `GET /api/profit/me` + 기존 예약매매 성과(`/api/strategies/scheduled/performance`, routes line 343) 병합 대시보드.

### 완료판정
- [ ] 예약매매 청산 직후 `Account.total_profit` 이 실현손익 반영해 갱신(300초 안 기다림).
- [ ] `GET /api/profit/me` 가 미실현+실현 합산 정확(수동 계산 대조).
- [ ] cafe24 마이페이지에 고객 수익률 표시(서버토큰 인증, 미인증 거부).
- [ ] `profit_aggregator` 회귀 테스트 통과.

### 테스트 작성 지침
`tests/test_profit_pipeline.py`: Holding + exited ScheduledStrategy fixture 로 `recompute_account_profit`(line 33) 결과 검증(이미 `test_profit*` 있으면 확장). 청산 후 트리거는 `_execute_exit` 를 stub broker 로 돌려 Account 갱신 확인.

### 검증 커맨드
```bash
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest tests/test_profit_pipeline.py -q
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -c "from app.services.profit_aggregator import recompute_all_profits; print('import ok')"
```

---

## [WO-9] 결제 / 라이센스 / 온보딩 (출시)

### 배경/목적
출시에 결제(토스페이먼츠/세틀뱅크)·라이센스·온보딩이 필요. **상당 부분 이미 존재**: `toss_payment_service.py`(billing key/confirm/cancel + `run_billing_loop`), `license_service.py`(create/renew/upgrade/expiry/lock), `onboarding_service.py`, `admin_payment.py`(결제 등록+라이센스 연장, routes). 남은 일은 **사용자 셀프 결제 플로우 완성 + 세틀뱅크 대안 + 앱 온보딩 연결**.

### 손대는 파일
- `alpha-backend/app/services/toss_payment_service.py` (기존 — confirm/webhook 완성)
- `alpha-backend/app/services/license_service.py` (기존)
- `alpha-backend/app/services/onboarding_service.py` (기존)
- `alpha-backend/app/api/routes/admin_payment.py` (기존 admin) + 신규 사용자용 `payment.py`
- (선택) `alpha-backend/app/services/settlebank_service.py` (신규 — 세틀뱅크)
- alpha-mobile 결제/구독 화면, cafe24 결제 페이지

### 데이터모델
`License`(models line 213: type/status/start_date/end_date) 재사용. 결제 이력 테이블 신규:
```python
class Payment(Base):
    __tablename__ = "payments"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True)
    order_id = Column(String(64), unique=True, index=True)   # toss orderId
    payment_key = Column(String(200))                         # toss paymentKey
    amount = Column(Integer)
    method = Column(String(20))     # card / billing / settlebank
    status = Column(String(20))     # ready / done / canceled / failed
    billing_key = Column(String(200), nullable=True)          # 정기결제
    approved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True))
```
migrations 는 신규 테이블이라 `create_all` 자동(runtime_migrations 는 컬럼 추가용).

### API 계약
- `POST /api/payment/checkout` → toss 결제창용 `{orderId, amount, clientKey}`.
- `POST /api/payment/confirm` (toss redirect) → `toss_payment_service.confirm_payment`(service line 151) 호출 → 성공 시 `license_service.renew_license`(line 191) → `Payment` 저장.
- `POST /api/payment/webhook` (toss 웹훅) → 결제상태 동기화.
- `POST /api/payment/billing/issue` → `issue_billing_key`(service line 79), 정기결제는 `charge_billing_key`(line 107) + `run_billing_loop`(line 252).
- 세틀뱅크: 별도 서명/승인 규약(가상계좌/계좌이체) — `settlebank_service.py` 신규.

### 엔진 로직 위치
결제→라이센스 연결은 `admin_payment.py:register_payment`(routes line 70)가 이미 `License.end_date += 30*months`(line 129) 로직 보유 — **사용자 셀프 결제도 같은 함수 재사용**하도록 리팩터. `run_billing_loop`(main.py:? / service line 252)은 정기결제 배치.

### 프론트 연동
- alpha-mobile: 구독 화면 → 토스 결제 SDK(웹뷰) → confirm 콜백. 라이센스 만료 D-3/D-1 알림은 `license_reminder.py` 존재.
- cafe24: 결제 페이지(토스 위젯).
- 온보딩: 가입→앱키 입력→첫 예약매매(=`onboarding_service.record_step("real_run")`, routes line 316 이미 호출됨) 진행도 UI.

### 완료판정
- [ ] 토스 테스트키로 결제 confirm → `Payment.status='done'` + `License.end_date` 연장.
- [ ] 정기결제 billing key 발급·청구 왕복(테스트 환경).
- [ ] 결제 실패/취소 시 라이센스 미연장 + 감사.
- [ ] 온보딩 스텝(signup→apikey→real_run) 진행도 API 반영.

### 테스트 작성 지침
`tests/test_payment_flow.py` (기존 `test_billing_loop.py` 확장): toss API httpx mock 으로 confirm→license 연장 검증. 라이센스 만료/잠금은 `license_service.check_expiry_status`(line 66)/`lock_expired_accounts`(line 96) 단위 테스트.

### 검증 커맨드
```bash
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest tests/test_payment_flow.py tests/test_billing_loop.py -q
```
> ⚠️ **의존성**: 토스페이먼츠 테스트/실 시크릿키(`TOSS_SECRET_KEY` 등 env). 세틀뱅크는 별도 계약.

---

## [WO-10] 보안 로테이션 (FTP 비번 / API 키 로테이션)

### 배경/목적
로드맵/감사: cafe24 FTP 비번·각종 API 키가 코드/문서에 노출됐을 수 있어 **로테이션 + 시크릿 매니저화** 필요. 백엔드 암복호는 이미 키 기반(`_decrypt`, `instance_manager`) — `SECRET_KEY/ENCRYPTION_KEY/BROKER_ENCRYPT_KEY/INSTANCE_ENCRYPT_KEY/CRYPTO_ENCRYPT_KEY` env. 홈페이지 훅 토큰은 `ALPHA_ADMIN_SERVER_TOKEN`(gnuboard_ingest line 31), bridge 는 `BRIDGE_INTERNAL_TOKEN`.

### 손대는 파일
- `alpha-backend/app/core/config.py` (`settings` — env 로만 키 로드, 하드코딩 제거 확인)
- `alpha_system/_homepage_cafe24/data/alpha_env.php` (토큰/URL — git 미포함 확인)
- `.gitignore` (시크릿 파일 확인)
- `alpha-backend/SECURITY_CHECKLIST.md` (로테이션 절차 문서화)
- 운영: Render 환경변수, cafe24 FTP 계정

### 데이터모델
없음(운영/설정 작업). 키 버전 관리가 필요하면 env 에 `*_KEY_V2` 병행 후 재암호화 마이그레이션 스크립트.

### 작업 항목(체크리스트)
1. **노출 스캔**: 저장소 전체에서 하드코딩된 시크릿 grep(키/비번/토큰 리터럴). 발견 시 즉시 로테이션.
2. **FTP 로테이션**: cafe24 FTP 비번 변경 → 배포 스크립트(`_homepage_cafe24` 배포용)의 저장 위치를 env/CI 시크릿으로 이전. 평문 저장 제거.
3. **API 키 로테이션**: 토스/센드그리드/알리고/텔레그램/KIS — 신키 발급 → Render env 갱신 → 구키 폐기. `INTEGRATION_CONFIG.md` 의 env 목록과 대조.
4. **토큰 회전**: `ALPHA_ADMIN_SERVER_TOKEN`(hook↔백엔드), `BRIDGE_INTERNAL_TOKEN`(bridge) 재발급 후 양쪽 동시 갱신(무중단 위해 둘 다 허용 기간 후 구토큰 폐기).
5. **문서화**: `SECURITY_CHECKLIST.md` 에 "분기별 로테이션" 절차 + 담당/주기.

### 완료판정
- [ ] 저장소에 평문 시크릿 0건(스캔 통과).
- [ ] Render env 에 필요한 모든 키 등록(로드맵 env 목록 전부): `SECRET_KEY/ENCRYPTION_KEY/BROKER_ENCRYPT_KEY/INSTANCE_ENCRYPT_KEY/CRYPTO_ENCRYPT_KEY/ALPHA_ADMIN_SERVER_TOKEN/BRIDGE_INTERNAL_TOKEN/KIS_*/GNUBOARD_DB_URL/GNUBOARD_SECRET_KEY/SENDGRID/ALIGO/TELEGRAM`.
- [ ] 구 토큰/키 폐기 후에도 서비스 정상(유입 훅·bridge·결제 왕복).
- [ ] `SECURITY_CHECKLIST.md` 로테이션 절차 최신화.

### 테스트/검증 커맨드
```bash
# 노출 스캔 (예 — 실제 키 패턴에 맞게 조정, node_modules/.venv 제외)
cd /home/kai4989/.openclaw/workspace/alpha_system
grep -rniE "(secret|password|token|api[_-]?key)\s*[:=]\s*['\"][A-Za-z0-9/+=_-]{16,}" \
  --include='*.py' --include='*.php' --include='*.ts' --include='*.env' . \
  | grep -viE 'os.getenv|process.env|example|placeholder|test'
# 토큰 회전 후 유입 훅 왕복
curl -sS -X POST https://alpha-system-backend.onrender.com/api/gnuboard/ingest/signup \
  -H "X-Admin-Server-Token: $ALPHA_ADMIN_SERVER_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"mb_id":"rotate_test","email":"rotate@test.local","event":"signup"}'
```

---

# 부록 A — 모범 사례 상세 인용 (새 기능은 이 코드를 복제해서 만든다)

> 아래는 **이미 커밋된, 작동하는** 물타기/절반익절/반복매매/보유선/종가매도 구현이다. 새 예약매매 기능은 함수명·구조·감사·알림·tz보정·DB갱신 패턴을 **그대로 따라라**.

## A.1 컬럼 선언 — `models.py:ScheduledStrategy` (line 451~477)
물타기/절반매도/반복/보유선/종가 컬럼이 **주석으로 구버전 필드명(tb_multi/holdprc/jonga)까지 매핑**되어 있다. 런타임 필드(`*_current_tier`, `half_sold`, `cycle_count`)와 설정 필드를 구분해 선언:
```python
dca_max_tiers = Column(Integer, default=1)          # 최대 차수(limit_step). 1=단발
dca_drop_pct  = Column(Float, default=0.0)          # 직전 체결가 대비 하락% 트리거(dgap). 0=비활성
dca_multiplier= Column(Float, default=1.0)          # 차수별 매수금액 배수(multi)
dca_current_tier = Column(Integer, default=0)       # 런타임: 체결된 차수 수(step)
dca_last_fill_price = Column(Float, default=0.0)    # 런타임: 마지막 차수 체결가(step_kprc)
half_sell_pct = Column(Float, nullable=True)        # 평단 +N% 도달 시 절반 매도
half_sold     = Column(Boolean, default=False)      # 런타임: 절반매도 완료
recursive     = Column(Boolean, default=False)
recursive_max_cycles = Column(Integer, default=0)   # 0=무제한
cycle_count   = Column(Integer, default=0)
hold_line_pct = Column(Float, nullable=True)        # 진입가 -N% 하드스탑(stop_loss 대체)
sell_at_close = Column(Boolean, default=False)
close_time_kst= Column(String(5), default="15:20")
```
**교훈**: 설정 컬럼은 `default` 로 "기능 off = 기존 동작"을 보장(`dca_max_tiers=1`, `recursive=False`). 신규 기능도 반드시 이 원칙.

## A.2 런타임 마이그레이션 — `runtime_migrations.py:PENDING_COLUMNS` (line 58~72)
```python
("scheduled_strategies", "dca_max_tiers", "dca_max_tiers INTEGER NOT NULL DEFAULT 1"),
("scheduled_strategies", "half_sell_pct", "half_sell_pct FLOAT"),                 # nullable
("scheduled_strategies", "recursive", "recursive BOOLEAN NOT NULL DEFAULT 0"),
("scheduled_strategies", "close_time_kst", "close_time_kst VARCHAR(5) DEFAULT '15:20'"),
```
`_add_column_safe`(line 76): 테이블 없으면 skip(create_all 이 만듦), 컬럼 있으면 skip(idempotent), Postgres 는 `ADD COLUMN IF NOT EXISTS`. **NOT NULL 컬럼엔 반드시 DEFAULT**(기존 행 때문). nullable 은 DEFAULT 생략.

## A.3 API 스키마 + 저장 — `scheduled_strategy.py`
`ScheduledStrategyCreate`(line 41)의 `Field` 검증 (line 65~78):
```python
dca_max_tiers: int   = Field(default=1, ge=1, le=10)
dca_drop_pct:  float = Field(default=0.0, ge=0, le=50)
half_sell_pct: Optional[float] = Field(default=None, ge=0.1, le=100)
recursive: bool = False
close_time_kst: str = Field(default="15:20", pattern="^([01]?[0-9]|2[0-3]):[0-5][0-9]$")
```
`create_scheduled`(line 221)에서 body→ORM 매핑 (line 279~287):
```python
strategy = ScheduledStrategy(..., dca_max_tiers=body.dca_max_tiers,
    dca_drop_pct=body.dca_drop_pct, half_sell_pct=body.half_sell_pct,
    recursive=body.recursive, close_time_kst=body.close_time_kst, ...)
```
**동의 필수**(line 236): `consent_accepted`/`consent_signature` 검증 후 `user_consent_text` 스냅샷 저장(line 256). 신규 조건(신용 등)은 여기에 경고문구 append.

## A.4 엔진 판정 함수(순수) — `scheduled_strategy_engine.py`
- **`_dca_should_add`** (line 451): 활성/남은차수/직전체결가 대비 drop% 판정. `dca_last_fill_price or entry_fill_price` 를 base 로.
- **`_weighted_avg`** (line 443): 가중평균 평단 `(prev_avg*prev_qty + fill*add_qty)/total`.
- **`_check_exit_condition`** (line 152): TP > 보유선(`hold_line_pct`, line 165) > SL > 트레일링 우선순위로 청산사유 반환.
- **`_is_past_close_kst`** (line 430): KST 마감시각 도달(주말 제외).
- **RSI 진입** `_entry_met`(line 138) + `_recent_closes`(line 103): **WO-2 MACD/MA/BB 는 이 두 함수만 확장** — closes 시계열 확보 + indicators 호출.

## A.5 엔진 실행 함수(부수효과) — `_execute_dca_add` (line 464)
새 실행 함수의 **표준 골격**(반드시 이 순서):
```python
async def _execute_dca_add(strategy, broker, current_price) -> bool:
    qty = await _calc_qty(...)                       # ① 수량 계산(percent_balance 잔고조회 포함, line 244)
    if qty <= 0: return False
    res, ok, fill_px = await _place_buy(...)         # ② 자산군별 주문(line 271)
    if res is None or not ok:                        # ③ 실패 = 정직하게 감사+return False
        _audit_real_order(..., result="FAILED ..."); return False
    db = SessionLocal()                              # ④ DB 갱신(평단/수량/차수) + commit
    try:
        s = db.query(ScheduledStrategy).filter(id==...).first()
        s.entry_fill_price = _weighted_avg(...); s.entry_fill_qty += qty; ...
        db.commit()
        strategy.entry_fill_price = s.entry_fill_price  # ⑤ 로컬 객체도 최신화(같은 폴링 후속 판정 정확)
    finally: db.close()
    _audit_real_order(..., result="SUCCESS ...")     # ⑥ 성공 감사(compliance)
    await _notify(...)                               # ⑦ 텔레그램+FCM 알림(line 577)
    return True
```
**5가지 필수**: (a) 실패도 감사, (b) 성공만 DB 확정, (c) 로컬 객체 동기화, (d) 알림, (e) 새 DB 세션은 `try/finally close`.

## A.6 체인 삽입 + 반복매매 재무장 — `_evaluate_one`(line 620) / `_maybe_recurse`(line 747)
- 체인(0.3 참조)은 **각 분기 실행 후 `return`** — 한 폴링에 한 액션.
- `_maybe_recurse`(line 747): 청산 후 `recursive` 면 status→`pending_entry` 로 되돌리고 런타임 필드(fill/tier/half_sold) 초기화 + `cycle_count += 1`, `recursive_max_cycles` 한도 체크.
- **tz 보정 필수**(line 630, 761): SQLite 는 naive 저장 → `expires_at.replace(tzinfo=utc)` 안 하면 `offset-naive vs aware` 비교 크래시로 **매매 전체 중단**. 새 시각 비교 로직 전부 이 보정 적용.

## A.7 테스트 패턴 — `tests/test_scheduled_dca.py`
`_strat(**kw)` = `SimpleNamespace` 로 ScheduledStrategy 흉내(line 9). **순수 판정함수만 단위 테스트**(브로커/DB 불필요). 새 기능도 판정 로직을 `_xxx_should(...)` 순수함수로 분리하면 이 방식으로 빠르게 검증. 실행 함수(`_execute_*`)는 stub broker + 임시 DB 로 통합 테스트하거나 E2E(`e2e_advanced_strategy.py`)로.

---

# 부록 B — 작업 착수 전 필수 확인 (매 세션)

```bash
cd /home/kai4989/.openclaw/workspace/alpha_system
git branch --show-current        # FINQ_AI 여야 함 (main 아님!)
cd alpha-backend
ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python -m pytest -q   # 착수 전 그린 확인
```
- **절대 금지**: 검증 전 `renewal` → `main` 머지/푸시(라이브 Render 자동배포).
- **실주문 코드 수정 시**: mock/모의계좌로만 검증. 실계좌는 사용자 키 입력 + 명시 승인 후.
- **DB 컬럼 추가 시**: models.py + runtime_migrations.py **둘 다**(하나만 하면 기존 DB 에서 `no such column` 크래시).
- 매 기능 완료 시 해당 WO 의 "완료판정" 체크리스트 전부 통과 + "검증 커맨드" 그린 확인.

---
*작성 근거 파일: scheduled_strategy_engine.py, models.py, runtime_migrations.py, scheduled_strategy.py, indicators.py, hantu_broker.py, db_broker.py, kiwoom_bridge_broker.py, broker_base.py, order_engine.py, gnuboard_ingest.py, profit_aggregator.py, crm_ingest_hook.php, main.py, test_scheduled_dca.py, toss_payment_service.py, license_service.py, scheduled-new.tsx. (전부 FINQ_AI 브랜치에서 실독)*
