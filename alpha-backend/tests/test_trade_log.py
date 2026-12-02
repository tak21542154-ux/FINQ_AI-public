"""TradeLog 매매 감사 추적 테스트 (2026-07).

커버리지:
  - record_trade 기록 / 계좌 마스킹 / is_mock 구분 / 계좌 원문 미저장
  - 로깅 실패가 매매를 깨지 않음(예외 삼킴) — 서비스 + 배선 헬퍼 이중 안전망
  - order_engine 실행 경로: submit / fill 기록
  - scheduled_strategy_engine: entry / exit / dca / half_sell / split 기록
  - 조회 API: 내 로그 / 어드민 필터 / 비관리자 403 / 계좌 원문 미노출
"""
from __future__ import annotations

import asyncio
import os
import sys
import uuid
from datetime import datetime, timezone, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest
from fastapi.testclient import TestClient

import main  # noqa: E402
from app.db.database import SessionLocal, engine, Base  # noqa: E402
from app.db.runtime_migrations import apply_runtime_migrations  # noqa: E402
from app.models.trade_log import TradeLog  # noqa: E402
from app.services.trade_log_service import record_trade, mask_account_no  # noqa: E402
from app.adapters.broker_base import OrderResult  # noqa: E402

# 신규 테이블(및 누락 테이블) 보장 — TestClient lifespan 미실행 케이스 대비.
Base.metadata.create_all(bind=engine)
# ★새 «컬럼» 은 create_all 이 안 붙인다★ 이 모듈은 개발용 sqlite 파일을 그대로 쓰는데
#   `create_all` 은 «없는 테이블» 만 만들고 기존 테이블에 컬럼을 더하지 않는다. 운영은
#   기동 lifespan 이 이 함수를 부르지만 `TestClient(app)` 는 lifespan 을 안 태운다 —
#   그래서 컬럼이 하나 늘 때마다 이 파일만 `no such column` 으로 무너졌다
#   (`exit_fill_qty`, 2026-09-18). `test_strategy_check_diagnostics` 와 같은 처방이다.
apply_runtime_migrations(engine)

client = TestClient(main.app)


def _uniq(prefix: str = "SYM") -> str:
    return f"{prefix}{uuid.uuid4().hex[:8]}"


def _logs_for(user_id=None, symbol=None):
    db = SessionLocal()
    try:
        q = db.query(TradeLog)
        if user_id is not None:
            q = q.filter(TradeLog.user_id == user_id)
        if symbol is not None:
            q = q.filter(TradeLog.symbol == symbol)
        return q.all()
    finally:
        db.close()


# ─────────────────────────────────────────────────────────────────────────────
# record_trade / 마스킹 / is_mock / 원문 미저장
# ─────────────────────────────────────────────────────────────────────────────

class TestRecordTrade:
    def test_record_trade_inserts_row(self):
        sym = _uniq()
        rid = record_trade(
            user_id=8801, event="submit", source="manual", symbol=sym,
            side="BUY", qty=5, price=70000, broker="mock", is_mock=True,
        )
        assert rid is not None
        rows = _logs_for(symbol=sym)
        assert len(rows) == 1
        r = rows[0]
        assert r.event == "submit"
        assert r.side == "BUY"
        assert r.qty == 5
        assert r.created_at is not None

    def test_mask_account_no_variants(self):
        # 앞4·뒤2만 노출
        assert mask_account_no("12345678901") == "1234*****01"
        assert mask_account_no(None) is None
        assert mask_account_no("") is None
        # 6자 이하 → 첫 글자만 남김(원문 유출 방지)
        assert mask_account_no("123456") == "1*****"
        assert mask_account_no("1") == "*"

    def test_record_trade_masks_account_no(self):
        sym = _uniq()
        record_trade(
            user_id=8802, event="fill", source="scheduled", symbol=sym,
            account_no="98765432-11", is_mock=False,
        )
        r = _logs_for(symbol=sym)[0]
        # 원문이 그대로 저장되면 안 된다
        assert r.account_no != "98765432-11"
        assert r.account_no.startswith("9876")
        assert r.account_no.endswith("11")
        assert "*" in r.account_no

    def test_account_original_not_stored(self):
        sym = _uniq()
        original = "1002123456789"
        record_trade(user_id=8803, event="fill", source="manual", symbol=sym,
                     account_no=original)
        r = _logs_for(symbol=sym)[0]
        assert original not in (r.account_no or "")

    def test_is_mock_distinction(self):
        sym_m, sym_r = _uniq(), _uniq()
        record_trade(user_id=8804, event="fill", source="manual", symbol=sym_m, is_mock=True)
        record_trade(user_id=8804, event="fill", source="manual", symbol=sym_r, is_mock=False)
        assert _logs_for(symbol=sym_m)[0].is_mock is True
        assert _logs_for(symbol=sym_r)[0].is_mock is False

    def test_record_trade_swallows_db_error_returns_none(self):
        """세션 오류가 나도 예외를 던지지 않고 None 반환(매매 흐름 보호)."""
        class _BoomSession:
            def add(self, obj):
                raise RuntimeError("boom-add")
            def commit(self):
                pass
            def rollback(self):
                pass
            def close(self):
                pass

        # 예외가 호출부로 전파되면 안 된다.
        rid = record_trade(_BoomSession(), user_id=8805, event="submit",
                           source="manual", symbol=_uniq())
        assert rid is None


# ─────────────────────────────────────────────────────────────────────────────
# order_engine 배선 — submit / fill + 예외 삼킴
# ─────────────────────────────────────────────────────────────────────────────

class TestOrderEngineWiring:
    @pytest.fixture(autouse=True)
    def reset_singleton(self):
        from app.engine import order_engine as oe_mod
        oe_mod.OrderEngine._instance = None
        yield
        oe_mod.OrderEngine._instance = None

    def test_records_submit_and_fill(self):
        from app.engine.order_engine import OrderEngine, OrderTask
        engine_ = OrderEngine()
        uid = 8810
        code = _uniq("STK")
        task = OrderTask(
            queue_id=99999, order_number=_uniq("ORD"), user_id=uid,
            stock_code=code, stock_name="테스트종목",
            order_type="BUY", order_price=70000.0, order_quantity=5,
            broker_type="mock",
        )
        result = OrderResult(success=True, order_no="BRX", message="ok")
        result.filled_qty = 5
        result.filled_price = 70000.0
        adapter = MagicMock()
        adapter.buy = AsyncMock(return_value=result)

        async def _run():
            with patch("app.engine.order_engine.broker_registry") as reg:
                reg.get_adapter.return_value = adapter
                ok = await engine_._execute_order(task)
            assert ok is True

        asyncio.run(_run())
        events = {r.event for r in _logs_for(user_id=uid, symbol=code)}
        assert "submit" in events
        assert "fill" in events

    def test_helper_swallows_record_error(self):
        """record_trade 가 예외를 던져도 배선 헬퍼가 삼켜 매매를 깨지 않는다."""
        from app.engine.order_engine import _trade_log, OrderTask
        task = OrderTask(
            queue_id=1, order_number="X", user_id=1,
            stock_code="A", stock_name="B",
            order_type="BUY", order_price=1.0, order_quantity=1,
        )
        with patch("app.services.trade_log_service.record_trade",
                   side_effect=RuntimeError("boom")):
            # 예외가 전파되면 테스트 실패
            _trade_log(task, "submit", qty=1, price=1.0)


# ─────────────────────────────────────────────────────────────────────────────
# scheduled_strategy_engine 배선 — entry/exit/dca/half/split
# ─────────────────────────────────────────────────────────────────────────────

class _FakeBroker:
    """예약 매매 엔진용 최소 브로커 — buy/sell 성공 반환. is_mock 로 모의 구분.

    get_order_fills / get_holding_qty 를 정의하지 않아 체결 재폴링/잔고교차확인은
    건너뛴다(테스트 결정성).
    """
    def __init__(self, is_mock=True):
        self.is_mock = is_mock

    def buy(self, code, qty, price, order_type="limit", credit=False):
        return OrderResult(success=True, order_no="B-ORD", message="ok",
                           filled_qty=int(qty), filled_price=float(price))

    def sell(self, code, qty, price, order_type="limit"):
        return OrderResult(success=True, order_no="S-ORD", message="ok",
                           filled_qty=int(qty), filled_price=float(price))


def _mk_instance(*, user_id: int, name: str):
    """실제 TradingInstance 행 하나 — `instance_name` 이 이 이름을 읽는지 재기 위한 것.

    ★고유 id★ `_mk_strategy` 와 같은 이유로 `SystemRandom` 을 쓴다(같은 스위트의
    다른 파일이 전역 RNG 를 seed(42) 로 고정하고 복원하지 않는다).
    """
    import random
    from app.models.models import TradingInstance
    iid = random.SystemRandom().randint(10 ** 8, 2 * 10 ** 9)
    db = SessionLocal()
    try:
        db.add(TradingInstance(
            id=iid, user_id=user_id, name=name, broker_type="mock",
            asset_class="stock", account_no="0000000000", is_mock=True,
            status="stopped",
        ))
        db.commit()
    finally:
        db.close()
    return SimpleNamespace(id=iid, user_id=user_id, name=name)


def _mk_strategy(**overrides):
    """실제 ScheduledStrategy 행을 고유 id 로 저장 + 동일 속성 네임스페이스 반환.

    ★고유 id★ — 실행마다 새 멱등키를 만들어 이전 run 의 OrderExecution 예약이
    재실행을 차단(스킵)하지 않게 한다(테스트 반복 실행 안정성).

    ★`SystemRandom` 을 쓰는 이유★ — 전역 `random` 모듈을 쓰면 안 된다.
    같은 스위트의 다른 테스트들(`test_backtester.py`, `test_stock_recommender.py`,
    `test_futures_strategy_engine.py`)이 `random.seed(42)` 로 **전역 RNG 를 고정하고
    복원하지 않는다.** 그러면 이 헬퍼의 `randint` 가 **매 실행 같은 id 열**을 뱉고,
    `alpha.db` 는 실행 간 유지되므로 두 번째 실행부터
    `UNIQUE constraint failed: scheduled_strategies.id` 로 깨진다.
    `SystemRandom` 은 OS 엔트로피를 쓰므로 seed() 의 영향을 받지 않는다.
    """
    import random
    from app.models.models import ScheduledStrategy
    sid = random.SystemRandom().randint(10 ** 8, 2 * 10 ** 9)
    now = datetime.now(timezone.utc)
    fields = dict(
        id=sid, user_id=8900 + (sid % 1000), instance_id=7700 + (sid % 1000),
        asset_class="stock", symbol=_uniq("SS"), symbol_name="예약테스트",
        entry_condition_type="market", entry_value=0.0,
        entry_size_type="shares", entry_size_value=10.0,
        take_profit_pct=2.0, stop_loss_pct=1.5, use_market_exit=True,
        dca_max_tiers=3, dca_drop_pct=5.0, dca_multiplier=1.0,
        dca_current_tier=1, dca_last_fill_price=100.0,
        split_buy_count=1, split_buy_done=0, split_buy_interval_sec=30,
        split_sell_count=1, split_sell_done=0, split_sell_interval_sec=30,
        status="pending_entry", entry_fill_price=100.0, entry_fill_qty=10.0,
        expires_at=now + timedelta(days=1), user_consent_at=now,
    )
    fields.update(overrides)
    db = SessionLocal()
    try:
        db.add(ScheduledStrategy(**fields))
        db.commit()
    finally:
        db.close()
    ns = SimpleNamespace(**fields)
    return ns


def _run(coro):
    return asyncio.run(coro)


class TestScheduledWiring:
    def test_entry_records_entry_event(self):
        from app.engine.scheduled_strategy_engine import _execute_entry
        s = _mk_strategy()
        _run(_execute_entry(s, _FakeBroker(is_mock=True), 100.0))
        rows = _logs_for(symbol=s.symbol)
        assert any(r.event == "entry" and r.source == "scheduled" for r in rows)
        entry = [r for r in rows if r.event == "entry"][0]
        assert entry.side == "BUY"
        assert entry.strategy_id == s.id
        assert entry.is_mock is True

    def test_exit_records_exit_event(self):
        from app.engine.scheduled_strategy_engine import _execute_exit
        s = _mk_strategy(status="entered")
        _run(_execute_exit(s, _FakeBroker(is_mock=False), 105.0, "take_profit"))
        rows = _logs_for(symbol=s.symbol)
        exits = [r for r in rows if r.event == "exit"]
        assert exits, "exit 이벤트 미기록"
        assert exits[0].side == "SELL"
        assert exits[0].is_mock is False   # 실계좌 구분

    def test_dca_records_dca_event(self):
        from app.engine.scheduled_strategy_engine import _execute_dca_add
        s = _mk_strategy(status="entered", dca_current_tier=1)
        _run(_execute_dca_add(s, _FakeBroker(), 90.0))
        rows = _logs_for(symbol=s.symbol)
        assert any(r.event == "dca" and r.source == "dca" for r in rows)

    def test_half_sell_records_half_sell_event(self):
        from app.engine.scheduled_strategy_engine import _execute_half_sell
        s = _mk_strategy(status="entered", entry_fill_qty=10.0)
        _run(_execute_half_sell(s, _FakeBroker(), 110.0))
        rows = _logs_for(symbol=s.symbol)
        assert any(r.event == "half_sell" and r.side == "SELL" for r in rows)

    def test_split_buy_records_split_event(self):
        from app.engine.scheduled_strategy_engine import _split_buy_tranche
        s = _mk_strategy(split_buy_count=2, split_buy_done=0)
        _run(_split_buy_tranche(s, _FakeBroker(), 100.0, first=True))
        rows = _logs_for(symbol=s.symbol)
        assert any(r.event == "split" and r.side == "BUY" for r in rows)

    def test_split_sell_records_split_event(self):
        from app.engine.scheduled_strategy_engine import _split_sell_tranche
        s = _mk_strategy(status="entered", split_sell_count=2,
                         split_sell_done=0, entry_fill_qty=10.0)
        _run(_split_sell_tranche(s, _FakeBroker(), 105.0, "take_profit", first=True))
        rows = _logs_for(symbol=s.symbol)
        assert any(r.event == "split" and r.side == "SELL" for r in rows)

    def test_auto_hold_scale_partial_sell(self):
        """#8 자동보유선 — 레벨 도달 시 남은 비중의 scale% 부분매도 + 레벨 증가."""
        from app.engine.scheduled_strategy_engine import _execute_auto_hold_scale
        from app.models.models import ScheduledStrategy
        s = _mk_strategy(status="entered", entry_fill_qty=10.0,
                         auto_hold_enabled=True, auto_hold_scale_pct=30.0,
                         auto_hold_first_pct=3.0, auto_hold_step_pct=3.0, auto_hold_level=0)
        ok = _run(_execute_auto_hold_scale(s, _FakeBroker(), 110.0, 0))
        assert ok is True
        rows = _logs_for(symbol=s.symbol)
        assert any(r.source == "auto_hold" and r.side == "SELL" for r in rows), "자동보유선 부분매도 미기록"
        db = SessionLocal()
        try:
            row = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == s.id).first()
            assert row.auto_hold_level == 1                       # 레벨 1 증가
            assert abs((row.entry_fill_qty or 0) - 7.0) < 1e-6    # 10 - 30% = 7 남음
        finally:
            db.close()

    def test_entry_reject_records_reject_event(self):
        """브로커 거절 시 reject 이벤트 기록(성공 가정 금지)."""
        from app.engine.scheduled_strategy_engine import _execute_entry

        class _RejectBroker(_FakeBroker):
            def buy(self, code, qty, price, order_type="limit", credit=False):
                return OrderResult(success=False, message="잔고 부족")

        s = _mk_strategy()
        _run(_execute_entry(s, _RejectBroker(is_mock=True), 100.0))
        rows = _logs_for(symbol=s.symbol)
        assert any(r.event == "reject" for r in rows)
        assert not any(r.event == "entry" for r in rows)   # 거절인데 진입 기록 금지


# ─────────────────────────────────────────────────────────────────────────────
# 조회 API — 내 로그 / 어드민 필터 / 403 / 계좌 원문 미노출
# ─────────────────────────────────────────────────────────────────────────────

class TestTradeLogAPI:
    def test_my_trade_logs_returns_own(self):
        sym = _uniq("API")
        # override_auth fixture 가 current_user.id=1 로 통과시킨다.
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     side="BUY", qty=3, price=1000)
        r = client.get(f"/api/trade-logs?symbol={sym}")
        assert r.status_code == 200
        data = r.json()
        assert data["count"] >= 1
        assert all(it["symbol"] == sym for it in data["items"])
        assert data["items"][0]["user_id"] == 1

    def test_my_trade_logs_search_matches_symbol_name(self):
        """종목«이름»으로도 좁혀진다 — 고객이 아는 것은 코드가 아니라 이름이다."""
        sym = _uniq("SRC")
        other = _uniq("OTH")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     symbol_name="삼성전자", side="BUY", qty=1, price=1000)
        record_trade(user_id=1, event="fill", source="manual", symbol=other,
                     symbol_name="카카오", side="BUY", qty=1, price=1000)
        r = client.get("/api/trade-logs?search=삼성&limit=1000")
        assert r.status_code == 200
        items = r.json()["items"]
        assert any(it["symbol"] == sym for it in items)
        assert not any(it["symbol"] == other for it in items)

    def test_my_trade_logs_search_matches_symbol_code_partially(self):
        """코드 일부로도 좁혀진다(`symbol` 완전일치와 달리 부분일치)."""
        sym = _uniq("PART")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     side="BUY", qty=1, price=1000)
        r = client.get(f"/api/trade-logs?search={sym[4:10]}&limit=1000")
        assert r.status_code == 200
        assert any(it["symbol"] == sym for it in r.json()["items"])

    def test_my_trade_logs_search_wildcard_is_literal(self):
        """고객이 친 `%` 는 검색 «문자»다 — 전체 목록을 돌려주면 안 된다."""
        sym = _uniq("WILD")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     side="BUY", qty=1, price=1000)
        r = client.get("/api/trade-logs?search=%25&limit=1000")
        assert r.status_code == 200
        assert not any(it["symbol"] == sym for it in r.json()["items"])

    def test_my_trade_logs_symbol_filter_still_exact(self):
        """기존 `symbol` 칸의 뜻은 안 바뀐다 — PC 가 그 완전일치를 쓴다."""
        sym = _uniq("EXACT")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     side="BUY", qty=1, price=1000)
        r = client.get(f"/api/trade-logs?symbol={sym[:6]}&limit=1000")
        assert r.status_code == 200
        assert not any(it["symbol"] == sym for it in r.json()["items"])

    # ── 자산군으로 좁히기(조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²²) ────────────────────────────
    def test_my_trade_logs_filter_by_asset_class(self):
        """자산군 칸으로 좁혀진다 — 코인만 돌린 줄과 국내주식 줄이 갈린다."""
        kr = _uniq("ACKR")
        coin = _uniq("ACSPOT")
        record_trade(user_id=1, event="fill", source="manual", symbol=kr,
                     asset_class="stock", side="BUY", qty=1, price=1000)
        record_trade(user_id=1, event="fill", source="manual", symbol=coin,
                     asset_class="spot", side="BUY", qty=1, price=1000)
        r = client.get("/api/trade-logs?asset_class=spot&limit=1000")
        assert r.status_code == 200
        items = r.json()["items"]
        assert any(it["symbol"] == coin for it in items)
        assert not any(it["symbol"] == kr for it in items)

    def test_my_trade_logs_asset_class_accepts_kr_derivatives(self):
        """★다섯이 아니라 일곱★ 타임라인 라우트에 없는 `kr_futures`·`kr_options` 도
        매매일지에는 실려 온다(PC 국내 선물옵션 계좌) — 422 로 막으면 그 고객은
        제 기록을 좁힐 길이 0곳이다."""
        for ac in ("kr_futures", "kr_options"):
            sym = _uniq("ACD")
            record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                         asset_class=ac, side="BUY", qty=1, price=1000)
            r = client.get(f"/api/trade-logs?asset_class={ac}&limit=1000")
            assert r.status_code == 200, ac
            assert any(it["symbol"] == sym for it in r.json()["items"]), ac

    def test_my_trade_logs_asset_class_unknown_is_422_not_silent(self):
        """표 밖의 값은 **조회 실패**여야 한다. 조용히 무시하고 전체를 돌려주면
        화면은 「코인만」이라 적고 국내주식 줄까지 세운다(§178)."""
        r = client.get("/api/trade-logs?asset_class=bond_kr&limit=1000")
        assert r.status_code == 422

    def test_my_trade_logs_asset_class_narrows_total_not_just_page(self):
        """`total` 도 좁힌 수다 — 안 그러면 [더 보기] 가 안 걸러진 뒤를 이어 붙인다."""
        coin = _uniq("ACTOT")
        for _ in range(3):
            record_trade(user_id=1, event="fill", source="manual", symbol=coin,
                         asset_class="futures", side="BUY", qty=1, price=1000)
        record_trade(user_id=1, event="fill", source="manual", symbol=_uniq("ACTOTX"),
                     asset_class="stock", side="BUY", qty=1, price=1000)
        both = client.get("/api/trade-logs?limit=1").json()
        only = client.get("/api/trade-logs?asset_class=futures&limit=1").json()
        assert only["total"] < both["total"]
        assert only["total"] >= 3

    def test_my_trade_logs_asset_class_omitted_keeps_all(self):
        """칸을 안 보내면 종전과 같다 — 자산군이 NULL 인 옛 줄도 그대로 온다."""
        legacy = _uniq("ACNULL")
        record_trade(user_id=1, event="recover", source="system", symbol=legacy,
                     side="BUY", qty=1, price=1000)
        r = client.get("/api/trade-logs?limit=1000")
        assert r.status_code == 200
        assert any(it["symbol"] == legacy for it in r.json()["items"])

    # ── [자산군] 칸에 «있는 것만» 세운다(조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ) ────────────────
    # 이 다섯은 `symbol` 로 «내 줄만» 떼어 본다 — `asset_classes` 는 종목·기간을 적용한
    # 뒤 센 값이라, 그렇게 해야 다른 테스트가 쌓아 둔 자산군에 흔들리지 않는다.
    def test_my_trade_logs_reports_present_asset_classes_only(self):
        """★고를 수 있는데 반드시 0건인 갈래를 없앤다(§178)★ 코인만 돌린 고객에게
        일곱 갈래를 통째로 세우면 여섯은 고를 때마다 0건이다."""
        sym = _uniq("ACPRES")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     asset_class="spot", side="BUY", qty=1, price=1000)
        r = client.get(f"/api/trade-logs?symbol={sym}&limit=1000")
        assert r.status_code == 200
        assert r.json()["asset_classes"] == ["spot"]

    def test_my_trade_logs_asset_classes_ignores_asset_filter(self):
        """좁힌 뒤에 세지 않는다 — 고른 갈래만 남으면 [전체] 로 되돌아갈 칸이 사라진다."""
        sym = _uniq("ACBACK")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     asset_class="spot", side="BUY", qty=1, price=1000)
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     asset_class="stock", side="BUY", qty=1, price=1000)
        r = client.get(f"/api/trade-logs?symbol={sym}&asset_class=spot&limit=1000")
        assert r.status_code == 200
        body = r.json()
        # 줄은 좁혀졌는데 고를 칸은 둘 다 남아 있다.
        assert all(it["asset_class"] == "spot" for it in body["items"])
        assert set(body["asset_classes"]) == {"spot", "stock"}

    def test_my_trade_logs_asset_classes_ignores_event_filter(self):
        """[구분] 으로 좁혀도 [자산군] 칸은 줄지 않는다 — 두 셀렉트가 서로를 지우면
        고객은 한 칸을 고른 뒤 다른 칸을 되돌릴 수 없다([기기]×[구분] 과 같은 잣대)."""
        sym = _uniq("ACEVT")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     asset_class="spot", side="BUY", qty=1, price=1000)
        record_trade(user_id=1, event="reject", source="manual", symbol=sym,
                     asset_class="stock", side="BUY", qty=1, price=1000)
        r = client.get(f"/api/trade-logs?symbol={sym}&event=fill&limit=1000")
        assert r.status_code == 200
        assert set(r.json()["asset_classes"]) == {"spot", "stock"}

    def test_my_trade_logs_asset_classes_ordered_like_route_table(self):
        """차례는 `TRADE_LOG_ASSET_CLASSES` 를 따른다 — 거꾸로 쌓아도 그 차례다."""
        from app.api.routes.trade_logs import TRADE_LOG_ASSET_CLASSES
        sym = _uniq("ACORD")
        for ac in ("kr_options", "crypto", "stock"):
            record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                         asset_class=ac, side="BUY", qty=1, price=1000)
        got = client.get(f"/api/trade-logs?symbol={sym}&limit=1000").json()["asset_classes"]
        assert got == sorted(got, key=lambda a: TRADE_LOG_ASSET_CLASSES.index(a))
        assert got == ["stock", "crypto", "kr_options"]

    def test_my_trade_logs_asset_classes_skips_empty_legacy_rows(self):
        """자산군이 NULL 인 옛 줄은 갈래로 안 올린다 — 올리면 셀렉트에 빈 칸이 선다."""
        sym = _uniq("ACNUL2")
        record_trade(user_id=1, event="recover", source="system", symbol=sym,
                     side="BUY", qty=1, price=1000)
        body = client.get(f"/api/trade-logs?symbol={sym}&limit=1000").json()
        assert body["total"] >= 1              # 줄 자체는 온다(종전 그대로)
        assert body["asset_classes"] == []     # 「한 건도 없다」 — `undefined` 와 다르다

    # ── [구분] 칸에 «있는 것만» 세운다(조각 ᵈʳᵛ-ᵗˡᵉᵛᵖʳᵉˢ) ──────────────────
    # `asset_classes` 와 **같은 기준**이다. 이 다섯도 `symbol` 로 «내 줄만» 떼어 본다.
    def test_my_trade_logs_reports_present_events_only(self):
        """★고를 수 있는데 반드시 0건인 갈래를 없앤다(§178)★ 수동 주문만 내는 고객에게
        열네 갈래를 통째로 세우면 열은 고를 때마다 0건이다."""
        sym = _uniq("EVPRES")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     asset_class="spot", side="BUY", qty=1, price=1000)
        r = client.get(f"/api/trade-logs?symbol={sym}&limit=1000")
        assert r.status_code == 200
        assert r.json()["events"] == ["fill"]

    def test_my_trade_logs_events_ignores_event_filter(self):
        """좁힌 뒤에 세지 않는다 — 고른 갈래만 남으면 [전체] 로 되돌아갈 칸이 사라진다."""
        sym = _uniq("EVBACK")
        for ev in ("fill", "reject"):
            record_trade(user_id=1, event=ev, source="manual", symbol=sym,
                         asset_class="spot", side="BUY", qty=1, price=1000)
        r = client.get(f"/api/trade-logs?symbol={sym}&event=fill&limit=1000")
        assert r.status_code == 200
        body = r.json()
        # 줄은 좁혀졌는데 고를 칸은 둘 다 남아 있다.
        assert all(it["event"] == "fill" for it in body["items"])
        assert set(body["events"]) == {"fill", "reject"}

    def test_my_trade_logs_events_ignores_asset_filter(self):
        """[자산군] 으로 좁혀도 [구분] 칸은 줄지 않는다 — 두 셀렉트가 서로를 지우면
        고객은 한 칸을 고른 뒤 다른 칸을 되돌릴 수 없다."""
        sym = _uniq("EVASSET")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     asset_class="spot", side="BUY", qty=1, price=1000)
        record_trade(user_id=1, event="reject", source="manual", symbol=sym,
                     asset_class="stock", side="BUY", qty=1, price=1000)
        r = client.get(f"/api/trade-logs?symbol={sym}&asset_class=spot&limit=1000")
        assert r.status_code == 200
        assert set(r.json()["events"]) == {"fill", "reject"}

    def test_my_trade_logs_events_narrowed_by_days(self):
        """기간은 적용한다 — 30일에 없는 갈래를 세우면 그 회에도 0건이다."""
        sym = _uniq("EVDAYS")
        record_trade(user_id=1, event="cancel", source="manual", symbol=sym,
                     asset_class="spot", side="BUY", qty=1, price=1000)
        got = client.get(f"/api/trade-logs?symbol={sym}&days=1&limit=1000").json()["events"]
        assert got == ["cancel"]
        # 이 종목에 줄이 하나뿐이라 «다른 종목» 으로 좁히면 갈래가 0개다.
        other = client.get(f"/api/trade-logs?symbol={sym}X&days=1&limit=1000").json()["events"]
        assert other == []                     # 「한 건도 없다」 — `undefined` 와 다르다

    def test_my_trade_logs_events_keeps_value_verbatim(self):
        """★§178 — 값을 고쳐 적지 않는다★ 화면 표 밖의 구분도 원문 그대로 올린다.
        고쳐 적으면 화면은 그 갈래를 세우는데 라우트의 같음비교가 안 맞아
        «고를 수 있는데 0건» 이 되살아난다."""
        sym = _uniq("EVRAW")
        record_trade(user_id=1, event="amend", source="manual", symbol=sym,
                     asset_class="spot", side="BUY", qty=1, price=1000)
        body = client.get(f"/api/trade-logs?symbol={sym}&limit=1000").json()
        assert body["events"] == ["amend"]
        # 그 값으로 실제로 좁혀진다 — 갈래만 세우고 못 좁히면 0건이 된다.
        narrowed = client.get(f"/api/trade-logs?symbol={sym}&event=amend&limit=1000").json()
        assert narrowed["total"] >= 1

    # ── 어느 전략이 낸 줄인가 (`instance_name` · 조각 ᵈʳᵛ-ᵗˡⁱⁿˢᵗ) ─────────────
    def test_my_trade_logs_carries_instance_name(self):
        """★같은 갈래의 전략을 둘 이상 돌리는 고객이 «어느 것을 고칠지» 가릴 수 있다★

        종전에는 응답에 `instance_id` 숫자만 실려 두 기기 모두 그리지 못했고,
        「예약매매 · 거절」 줄이 셋 중 어느 전략인지 말하는 자리가 0곳이었다.
        """
        inst = _mk_instance(user_id=1, name="나스닥 눌림목")
        sym = _uniq("INST")
        record_trade(user_id=1, event="reject", source="scheduled", symbol=sym,
                     instance_id=inst.id, side="BUY", qty=1, price=1000,
                     message="주문가능금액 부족")
        r = client.get(f"/api/trade-logs?symbol={sym}")
        assert r.status_code == 200
        items = r.json()["items"]
        assert len(items) == 1
        assert items[0]["instance_id"] == inst.id
        assert items[0]["instance_name"] == "나스닥 눌림목"

    def test_my_trade_logs_instance_name_is_none_without_instance(self):
        """§178 — 인스턴스가 없는 줄(수동 주문)에 이름을 지어내지 않는다."""
        sym = _uniq("INSTN")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     side="BUY", qty=1, price=1000)
        items = client.get(f"/api/trade-logs?symbol={sym}").json()["items"]
        assert items[0]["instance_id"] is None
        assert items[0]["instance_name"] is None

    def test_my_trade_logs_instance_name_not_leaked_across_users(self):
        """★남의 인스턴스 이름을 내주지 않는다★ 이름은 고객이 직접 지은 값이다."""
        other = _mk_instance(user_id=999_001, name="남의 전략 이름")
        sym = _uniq("INSTX")
        # 다른 사람의 인스턴스 id 가 내 줄에 적혀 있어도 이름은 안 실린다.
        record_trade(user_id=1, event="reject", source="scheduled", symbol=sym,
                     instance_id=other.id, side="BUY", qty=1, price=1000)
        items = client.get(f"/api/trade-logs?symbol={sym}").json()["items"]
        assert items[0]["instance_id"] == other.id
        assert items[0]["instance_name"] is None

    def test_my_trade_logs_instance_name_blank_is_none(self):
        """§178 — 공백만 있는 이름은 이름이 아니다(화면이 「」 만 세우면 안 된다)."""
        inst = _mk_instance(user_id=1, name="   ")
        sym = _uniq("INSTB")
        record_trade(user_id=1, event="reject", source="scheduled", symbol=sym,
                     instance_id=inst.id, side="BUY", qty=1, price=1000)
        items = client.get(f"/api/trade-logs?symbol={sym}").json()["items"]
        assert items[0]["instance_name"] is None

    def test_my_trade_logs_instance_names_one_query_per_page(self):
        """★줄마다 묻지 않는다★ 100줄 페이지에서 N+1 이 되면 조회가 느려진다."""
        from app.api.routes import trade_logs as tl_mod
        insts = [_mk_instance(user_id=1, name=f"전략{i}") for i in range(3)]
        sym = _uniq("INSTQ")
        for inst in insts:
            record_trade(user_id=1, event="fill", source="scheduled", symbol=sym,
                         instance_id=inst.id, side="BUY", qty=1, price=1000)
        calls = []
        orig = tl_mod._instance_names

        def _spy(*a, **kw):
            calls.append(1)
            return orig(*a, **kw)

        with patch.object(tl_mod, "_instance_names", _spy):
            items = client.get(f"/api/trade-logs?symbol={sym}").json()["items"]
        assert len(calls) == 1
        assert {it["instance_name"] for it in items} == {"전략0", "전략1", "전략2"}

    def test_admin_trade_logs_filter_is_mock(self):
        sym = _uniq("ADM")
        record_trade(user_id=1, event="fill", source="manual", symbol=sym, is_mock=True)
        record_trade(user_id=1, event="fill", source="manual", symbol=sym, is_mock=False)
        r = client.get(f"/api/admin/trade-logs?symbol={sym}&is_mock=true")
        assert r.status_code == 200
        items = r.json()["items"]
        assert len(items) >= 1
        assert all(it["is_mock"] is True for it in items)

    def test_admin_trade_logs_forbidden_for_non_admin(self):
        """비관리자는 어드민 조회 403."""
        from app.api.deps import get_current_user
        from app.models.models import User
        non_admin = User()
        non_admin.id = 2
        non_admin.username = "member"
        non_admin.is_active = True
        non_admin.is_admin = False
        main.app.dependency_overrides[get_current_user] = lambda: non_admin
        try:
            r = client.get("/api/admin/trade-logs")
            assert r.status_code == 403
        finally:
            main.app.dependency_overrides.pop(get_current_user, None)

    def test_api_masks_account_no(self):
        """API 응답에 계좌 원문이 노출되지 않고 마스킹 값만 반환된다."""
        sym = _uniq("MASK")
        original = "50123456789012"
        record_trade(user_id=1, event="fill", source="manual", symbol=sym,
                     account_no=original)
        r = client.get(f"/api/trade-logs?symbol={sym}")
        assert r.status_code == 200
        it = r.json()["items"][0]
        assert it["account_no"] != original
        assert original not in (it["account_no"] or "")
        assert "*" in it["account_no"]


# ─────────────────────────────────────────────────────────────────────────────
# Q-204 — cursor 기반 "더 보기": 페이지 요청 사이에 새 행이 limit 개 이상 쌓여도
# offset 과 달리 유실·중복이 없다. `symbol` 을 유니크 태그로 써서 이 계정의
# 다른 테스트 행과 섞이지 않게 격리한다.
# ─────────────────────────────────────────────────────────────────────────────
class TestTradeLogCursorPagination:
    def _insert(self, symbol: str, n: int, ts: datetime) -> list[int]:
        """지정한 시각(`ts`)으로 `n`행을 직접 insert — 동시 발생(burst)을 흉내 낸다."""
        db = SessionLocal()
        ids: list[int] = []
        try:
            for _ in range(n):
                row = TradeLog(user_id=1, event="fill", source="manual", symbol=symbol, created_at=ts)
                db.add(row)
                db.commit()
                db.refresh(row)
                ids.append(row.id)
            return ids
        finally:
            db.close()

    def test_cursor_page_has_no_overlap_or_gap_despite_burst_between_requests(self):
        sym = _uniq("CUR")
        t0 = datetime(2026, 1, 1, tzinfo=timezone.utc)
        older5 = self._insert(sym, 5, t0)  # id 오름차순으로 생성됨

        page1 = client.get(f"/api/trade-logs?symbol={sym}&limit=2").json()
        assert page1["count"] == 2
        assert page1["next_cursor"] is not None
        page1_ids = [it["id"] for it in page1["items"]]
        assert page1_ids == older5[-1:-3:-1]  # 최신 2건: id desc

        # 더 보기 사이에 새 행이 limit(2) 이상 쌓인다(burst) — id 는 더 커서 맨 위로 온다.
        self._insert(sym, 2, t0)

        # 옛 방식(offset)은 밀린 창 때문에 1페이지와 똑같은 2건을 다시 돌려준다 — Q-204 증상 재현.
        offset_page2 = client.get(f"/api/trade-logs?symbol={sym}&limit=2&offset=2").json()
        assert [it["id"] for it in offset_page2["items"]] == page1_ids, \
            "offset 경로는 하위호환 유지 — 이 증상이 그대로 있어야 cursor 의 필요성이 증명된다"

        # cursor 방식은 "마지막으로 본 행 다음부터"를 그대로 추적해 burst 와 무관하게 겹침·유실이 없다.
        cursor_page2 = client.get(f"/api/trade-logs?symbol={sym}&limit=2&cursor={page1['next_cursor']}").json()
        cursor_page2_ids = [it["id"] for it in cursor_page2["items"]]
        assert cursor_page2_ids == older5[-3:-5:-1]
        assert cursor_page2["next_cursor"] is not None

        cursor_page3 = client.get(f"/api/trade-logs?symbol={sym}&limit=2&cursor={cursor_page2['next_cursor']}").json()
        cursor_page3_ids = [it["id"] for it in cursor_page3["items"]]
        assert cursor_page3_ids == [older5[0]]
        assert cursor_page3["next_cursor"] is None  # limit 미달 — 더 없음

        # 세 cursor 페이지를 합치면 burst 전 5건과 정확히 같다(중복 0·유실 0).
        assert sorted(page1_ids + cursor_page2_ids + cursor_page3_ids) == sorted(older5)

    def test_cursor_with_malformed_value_returns_400(self):
        r = client.get("/api/trade-logs?cursor=not-a-valid-cursor")
        assert r.status_code == 400
