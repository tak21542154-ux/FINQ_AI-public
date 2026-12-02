"""S9 — 조건검색을 기존 사전동의 흐름의 '진입 신호원'으로 추가 테스트.

검증 항목(지시서 S9):
  1. finq_condition 충족: mock UserCondition + 가짜 캔들 → 진입 실행(모의 브로커 buy 1회,
     기존 pending_entry→entered 흐름 그대로 — 멱등 예약(S2) 계층 자동 통과)
  2. finq_condition 미충족: 규칙 불충족 → 진입 안 함(성공 기본값 False, §178)
  3. 조건삭제됨/소유권 불일치/캔들 불가: 정직 보류(False + 경고 로그) — 가짜 충족 금지
  4. 키움 condition_search: WS 미연결(앱키 없음, 블로커 B-A) = '감시 불가' 정직 보류.
     연결 mock 에서는 편입 이벤트(I)만 충족, 이탈(D)/미확정(None)은 미충족.
  5. 기존 지표 진입(rsi_below 등) 회귀 — S9 분기 추가로 기존 경로가 깨지지 않음.

★새 매매 경로 없음★ — 전부 _entry_met(진입조건 판정)의 신호원 분기만 검증한다.
"""
import asyncio
import logging
from datetime import datetime, timezone, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.models.condition_models as cm  # UserCondition — Base.metadata 등록
import app.engine.scheduled_strategy_engine as eng
from app.adapters.broker_base import OrderResult


class CountingBroker:
    """buy 호출 횟수를 세는 mock 브로커 (§178: 실호출 실측)."""
    is_mock = True

    def __init__(self):
        self.buy_calls: list = []

    async def buy(self, code, qty, price, order_type="지정가"):
        self.buy_calls.append((code, qty, price))
        return OrderResult(success=True, order_no=f"B{len(self.buy_calls)}",
                           filled_qty=int(qty), filled_price=price)


@pytest.fixture
def db_env(monkeypatch):
    """인메모리 SQLite + 엔진 SessionLocal 치환 + S9 모듈 상태 초기화."""
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(eng, "SessionLocal", Session)
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())

    # ★주말이면 진입이 통째로 막힌다★ 엔진은 `_kr_closed_reason` 으로 주말·휴장일을
    #   막는다(2026-08-27 휴장일 작업). 그래서 이 파일은 **토요일마다** 깨졌다 —
    #   "휴장(주말) — 다음 개장일 09:00 부터 진입 조건을 평가합니다" 로 매수가 0건이 된다.
    #   평일에는 통과하니 원인이 오래 안 보였다(2026-09-05 토요일 전수에서 3회 연속 실패).
    #
    #   ★conftest 에 넣으면 안 된다★ 실제로 넣어 봤더니 휴장 게이트 **자체를 검증하는**
    #   테스트 28건이 깨졌다(test_scheduled_holiday_order_guard 등). 그 픽스처의
    #   주석이 경고하던 대로다 — 검증 대상을 덮으면 항상 통과가 된다.
    #   여기서 이 파일에만 건다. 이 파일이 보는 것은 '조건 충족 → 진입' 이지
    #   '휴장일에 막히는가' 가 아니다.
    monkeypatch.setattr(eng, "_kr_closed_reason", lambda now_kst=None: None)
    # ★게이트가 하나가 아니다★ 위(주말·휴장일)를 막고도 **23시에 또 깨졌다** —
    #   이번엔 venue 시간표다("장 시간 아님 — 자동 라우팅(SOR) 접수는 평일 08:00~20:00").
    #   즉 이 파일은 평일 08:00~20:00 에만 통과했다. 전수는 2시간마다 도니 하루 절반이
    #   빨간불이었다(2026-09-05 20:00·22:00 연속 실패).
    #   시각·요일에 좌우되는 게이트는 **전부** 여기서 끈다 — 이 파일이 보는 것은
    #   '조건 충족 → 진입' 이지 '언제 주문을 받아 주는가' 가 아니다.
    #   (그 게이트들 자체는 test_scheduled_offhours_order_guard 등이 따로 검증한다.)
    monkeypatch.setattr(eng, "_kr_stock_closed", lambda strategy, now_kst=None: None)
    monkeypatch.setattr(eng, "_us_stock_closed", lambda strategy, now_utc=None: None)
    monkeypatch.setattr(eng, "_kr_offhours_note", lambda strategy, now_kst=None: None)
    monkeypatch.setattr(eng, "_notify", AsyncMock())
    # S9 모듈 상태 격리 — 캔들 캐시 / 키움 클라이언트·편입 상태
    eng._s9_candle_cache.clear()
    eng._kiwoom_condition_hits.clear()
    eng.set_kiwoom_condition_client(None)
    yield Session
    eng._s9_candle_cache.clear()
    eng._kiwoom_condition_hits.clear()
    eng.set_kiwoom_condition_client(None)
    engine.dispose()


def _seed_user(Session, username="s9_user"):
    db = Session()
    try:
        u = m.User(username=username, email=f"{username}@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        return u.id
    finally:
        db.close()


def _seed_condition(Session, user_id, rules, name="테스트조건", universe="stock"):
    db = Session()
    try:
        c = cm.UserCondition(user_id=user_id, name=name, rules=rules, universe=universe)
        db.add(c)
        db.commit()
        db.refresh(c)
        return c.id
    finally:
        db.close()


def _seed_strategy(Session, user_id, **over):
    db = Session()
    try:
        now = datetime.now(timezone.utc)
        base = dict(
            user_id=user_id, instance_id=1, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="finq_condition", entry_value=0,
            entry_size_type="shares", entry_size_value=10,
            take_profit_pct=2.0, stop_loss_pct=99.0, use_market_exit=True,
            status="pending_entry", expires_at=now + timedelta(days=3),
            user_consent_at=now,
        )
        base.update(over)
        s = m.ScheduledStrategy(**base)
        db.add(s)
        db.commit()
        db.refresh(s)
        return s.id
    finally:
        db.close()


def _seed_instance(Session, user_id):
    db = Session()
    try:
        inst = m.TradingInstance(
            user_id=user_id, name="모의KIS", broker_type="kis",
            asset_class="stock", account_no="00000000-01", is_mock=True,
        )
        db.add(inst)
        db.commit()
        db.refresh(inst)
        return inst.id
    finally:
        db.close()


def _load(Session, sid):
    db = Session()
    try:
        s = db.get(m.ScheduledStrategy, sid)
        _ = (s.status, s.entry_fill_price, s.entry_fill_qty)
        db.expunge(s)
        return s
    finally:
        db.close()


def _fake_candles(n=30, rising=True):
    """가짜 캔들(30봉 ≥ MIN_BARS 21) — 실네트워크 호출 없이 결정론 평가."""
    closes = [1000.0 + (i if rising else -i) for i in range(n)]
    volumes = [10000.0] * n
    return {"code": "005930", "name": "삼성전자", "asset": "stock",
            "closes": closes, "volumes": volumes}


def _patch_candles(monkeypatch, candles):
    async def _fake(asset_class, symbol, name):
        return candles
    monkeypatch.setattr(eng, "_s9_symbol_candles", _fake)


# 항상 참인 규칙(현재가>0) / 항상 거짓(현재가<0) — condition_engine 실평가를 그대로 태운다
RULE_TRUE = [{"indicator": "price", "op": ">", "value": 0, "params": {}}]
RULE_FALSE = [{"indicator": "price", "op": "<", "value": 0, "params": {}}]


# ── 1. finq_condition 충족 → 기존 진입 흐름 E2E(모의) ───────────────────────────

class TestFinqConditionEntry:
    def test_condition_met_enters_via_existing_flow(self, db_env, monkeypatch):
        Session = db_env
        uid = _seed_user(Session)
        _seed_instance(Session, uid)
        cid = _seed_condition(Session, uid, RULE_TRUE)
        sid = _seed_strategy(Session, uid, entry_value=float(cid))
        _patch_candles(monkeypatch, _fake_candles())

        broker = CountingBroker()
        monkeypatch.setattr(
            "app.adapters.unified_registry.UnifiedRegistry.get_adapter_async",
            AsyncMock(return_value=broker))
        monkeypatch.setattr(eng, "_get_current_price", AsyncMock(return_value=70000.0))

        asyncio.run(eng._evaluate_one(_load(Session, sid)))

        # 진입 성립 → 기존 pending_entry→entered 흐름 그대로 (모의 브로커 buy 1회)
        assert len(broker.buy_calls) == 1
        s = _load(Session, sid)
        assert s.status == "entered"
        assert s.entry_fill_qty == 10
        # S2 멱등 예약 계층도 그대로 통과(재구현 아님 — OrderExecution 행 생성 확인)
        db = Session()
        try:
            rows = db.query(m.OrderExecution).all()
            assert len(rows) == 1
            assert rows[0].boundary == "entry"
            assert rows[0].status == "acked"
        finally:
            db.close()

    def test_condition_met_entry_met_true(self, db_env, monkeypatch):
        Session = db_env
        uid = _seed_user(Session)
        cid = _seed_condition(Session, uid, RULE_TRUE)
        sid = _seed_strategy(Session, uid, entry_value=float(cid))
        _patch_candles(monkeypatch, _fake_candles())
        ok = asyncio.run(eng._entry_met(_load(Session, sid), broker=None, current_price=70000.0))
        assert ok is True


# ── 2. finq_condition 미충족 → 진입 안 함 ──────────────────────────────────────

class TestFinqConditionNotMet:
    def test_condition_not_met_no_entry(self, db_env, monkeypatch):
        Session = db_env
        uid = _seed_user(Session)
        _seed_instance(Session, uid)
        cid = _seed_condition(Session, uid, RULE_FALSE)
        sid = _seed_strategy(Session, uid, entry_value=float(cid))
        _patch_candles(monkeypatch, _fake_candles())

        broker = CountingBroker()
        monkeypatch.setattr(
            "app.adapters.unified_registry.UnifiedRegistry.get_adapter_async",
            AsyncMock(return_value=broker))
        monkeypatch.setattr(eng, "_get_current_price", AsyncMock(return_value=70000.0))

        asyncio.run(eng._evaluate_one(_load(Session, sid)))
        assert broker.buy_calls == []
        assert _load(Session, sid).status == "pending_entry"


# ── 3. 조건삭제됨/소유권/캔들 불가 — 정직 보류 (§178) ───────────────────────────

class TestFinqConditionHonestHold:
    def test_deleted_condition_holds(self, db_env, monkeypatch, caplog):
        Session = db_env
        uid = _seed_user(Session)
        sid = _seed_strategy(Session, uid, entry_value=99999.0)  # 존재하지 않는 조건식
        _patch_candles(monkeypatch, _fake_candles())
        with caplog.at_level(logging.WARNING, logger=eng.logger.name):
            ok = asyncio.run(eng._entry_met(_load(Session, sid), None, 70000.0))
        assert ok is False
        assert any("진입 보류" in r.message for r in caplog.records)

    def test_other_users_condition_holds(self, db_env, monkeypatch):
        Session = db_env
        uid = _seed_user(Session)
        other = _seed_user(Session, "s9_other")
        cid = _seed_condition(Session, other, RULE_TRUE)  # 남의 조건식
        sid = _seed_strategy(Session, uid, entry_value=float(cid))
        _patch_candles(monkeypatch, _fake_candles())
        ok = asyncio.run(eng._entry_met(_load(Session, sid), None, 70000.0))
        assert ok is False

    def test_candles_unavailable_holds(self, db_env, monkeypatch, caplog):
        Session = db_env
        uid = _seed_user(Session)
        cid = _seed_condition(Session, uid, RULE_TRUE)
        sid = _seed_strategy(Session, uid, entry_value=float(cid))
        _patch_candles(monkeypatch, None)  # 캔들 조회 실패(실데이터 없음 → 가짜값 금지)
        with caplog.at_level(logging.WARNING, logger=eng.logger.name):
            ok = asyncio.run(eng._entry_met(_load(Session, sid), None, 70000.0))
        assert ok is False
        assert any("캔들 조회 불가" in r.message for r in caplog.records)

    def test_insufficient_bars_holds(self, db_env, monkeypatch):
        Session = db_env
        uid = _seed_user(Session)
        cid = _seed_condition(Session, uid, RULE_TRUE)
        sid = _seed_strategy(Session, uid, entry_value=float(cid))
        _patch_candles(monkeypatch, _fake_candles(n=5))  # <21봉 — 정직 제외
        ok = asyncio.run(eng._entry_met(_load(Session, sid), None, 70000.0))
        assert ok is False


# ── 4. 키움 condition_search — 미연결 '감시 불가' 보류 / 연결 mock 편입 판정 ────

class TestKiwoomConditionSearch:
    def test_ws_not_connected_honest_hold(self, db_env, caplog):
        Session = db_env
        uid = _seed_user(Session)
        sid = _seed_strategy(Session, uid,
                             entry_condition_type="condition_search", entry_value=4.0)
        with caplog.at_level(logging.WARNING, logger=eng.logger.name):
            ok = asyncio.run(eng._entry_met(_load(Session, sid), None, 70000.0))
        assert ok is False  # 가짜 충족 금지
        assert any("감시 불가" in r.message for r in caplog.records)

    def test_connected_but_seq_unregistered_holds(self, db_env, caplog):
        Session = db_env
        uid = _seed_user(Session)
        sid = _seed_strategy(Session, uid,
                             entry_condition_type="condition_search", entry_value=4.0)
        eng.set_kiwoom_condition_client(SimpleNamespace(connected=True))
        with caplog.at_level(logging.WARNING, logger=eng.logger.name):
            ok = asyncio.run(eng._entry_met(_load(Session, sid), None, 70000.0))
        assert ok is False
        assert any("판정 불가" in r.message for r in caplog.records)

    def test_realtime_insert_delete_events(self, db_env):
        Session = db_env
        uid = _seed_user(Session)
        sid = _seed_strategy(Session, uid,
                             entry_condition_type="condition_search", entry_value=4.0)
        eng.set_kiwoom_condition_client(SimpleNamespace(connected=True))
        eng.seed_kiwoom_condition_snapshot("4", [])  # ka10173 등록(빈 스냅샷)

        s = _load(Session, sid)
        # 편입 전 — 미충족
        assert asyncio.run(eng._entry_met(s, None, 70000.0)) is False
        # 편입(I) 이벤트 → 충족
        eng.on_kiwoom_condition_event(
            SimpleNamespace(seq="4", code="005930", inserted=True))
        assert asyncio.run(eng._entry_met(s, None, 70000.0)) is True
        # 이탈(D) 이벤트 → 다시 미충족
        eng.on_kiwoom_condition_event(
            SimpleNamespace(seq="4", code="005930", inserted=False))
        assert asyncio.run(eng._entry_met(s, None, 70000.0)) is False
        # 미확정(None — 공식 열거 없음) 이벤트는 상태 불변(§178: 추측 단정 금지)
        eng.on_kiwoom_condition_event(
            SimpleNamespace(seq="4", code="005930", inserted=None))
        assert asyncio.run(eng._entry_met(s, None, 70000.0)) is False


# ── 5. 기존 지표 진입 회귀 — S9 분기가 기존 경로를 깨지 않음 ─────────────────────

class TestIndicatorEntryRegression:
    def test_market_entry_still_works(self, db_env):
        Session = db_env
        uid = _seed_user(Session)
        sid = _seed_strategy(Session, uid, entry_condition_type="market", entry_value=0)
        ok = asyncio.run(eng._entry_met(_load(Session, sid), None, 70000.0))
        assert ok is True

    def test_price_below_still_works(self, db_env):
        Session = db_env
        uid = _seed_user(Session)
        sid = _seed_strategy(Session, uid,
                             entry_condition_type="price_below", entry_value=70000.0)
        s = _load(Session, sid)
        assert asyncio.run(eng._entry_met(s, None, 69000.0)) is True
        assert asyncio.run(eng._entry_met(s, None, 71000.0)) is False

    def test_rsi_below_still_works(self, db_env, monkeypatch):
        Session = db_env
        uid = _seed_user(Session)
        sid = _seed_strategy(Session, uid,
                             entry_condition_type="rsi_below", entry_value=30.0)
        # 단조 하락 종가 → RSI ≈ 0 (지표 경로는 _recent_closes 사용 — S9 와 무관해야 함)
        falling = [float(2000 - i * 10) for i in range(40)]
        monkeypatch.setattr(eng, "_recent_closes", AsyncMock(return_value=falling))
        ok = asyncio.run(eng._entry_met(_load(Session, sid), None, 1000.0))
        assert ok is True
