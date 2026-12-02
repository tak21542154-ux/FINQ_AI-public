"""예약주문 유효기간 — 어제 걸어둔 주문이 오늘 체결되면 안 된다.

★실제로 있던 구멍★ 거래시간 게이트를 넣으면서 장외 지정가를 예약주문으로 받게
했는데 **유효기간이 없었다.** 걸어둔 주문이 영원히 살아 있고 잡아둔 예수금도
영원히 묶인다. 실전 국내주식 지정가는 당일 유효라 15:30 마감과 동시에 미체결분이
자동 취소되고 증거금이 풀린다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.engine.paper_fill import MarketSnapshot
from app.services import market_hours as mh
from app.services import paper_trading_service as pts

pytestmark = pytest.mark.real_market_hours

KST = timezone(timedelta(hours=9))
MON_CLOSED = datetime(2026, 8, 24, 6, 54, tzinfo=KST)     # 월 장전
MON_OPEN = datetime(2026, 8, 24, 10, 0, tzinfo=KST)       # 월 장중
MON_AFTER = datetime(2026, 8, 24, 15, 31, tzinfo=KST)     # 월 마감 직후
TUE_OPEN = datetime(2026, 8, 25, 10, 0, tzinfo=KST)       # 화 장중
CODE = "005930"
PRICE = 281_500.0
USER = 990_501


@pytest.fixture
def db():
    from app.db.database import Base, SessionLocal, engine
    Base.metadata.create_all(bind=engine)
    s = SessionLocal()
    try:
        yield s
    finally:
        s.rollback()
        s.close()


@pytest.fixture
def quote(monkeypatch):
    async def _snap(code, orderbook=None, market=pts.DEFAULT_MARKET):
        return MarketSnapshot(code=code, last_price=PRICE, source="test")
    monkeypatch.setattr(pts, "snapshot", _snap)


def freeze(monkeypatch, when: datetime):
    real_kr, real_us = mh._kr_session, mh._us_session

    def _session(market, now=None):
        t = now or when
        if market in mh.ALWAYS_OPEN:
            return mh.MarketSession(market, True, "24시간 거래", None, "연중무휴", "")
        if market == "us_stock":
            return real_us(t.astimezone(timezone.utc))
        return real_kr(t.astimezone(KST))

    monkeypatch.setattr(mh, "session", _session)
    monkeypatch.setattr(mh, "is_open", lambda m, now=None: _session(m, now).is_open)
    monkeypatch.setattr(mh, "trading_date",
                        lambda m, now=None: _trading_date(m, now or when, _session))


def _trading_date(market, t, session_fn):
    """freeze 아래에서도 실제 규칙을 그대로 쓰는 거래일 계산."""
    if market in mh.ALWAYS_OPEN:
        return None
    sess = session_fn(market, t)
    if sess.is_open:
        return t.astimezone(KST).strftime("%Y-%m-%d")
    return sess.next_open.strftime("%Y-%m-%d") if sess.next_open else None


def place_reservation(db, when, monkeypatch):
    freeze(monkeypatch, when)
    pts.reset_account(db, USER, seed_cash=10_000_000.0, market="kr_stock")
    db.commit()
    return pts.place_order(db, USER, CODE, "buy", 1, order_type="지정가",
                           limit_price=PRICE + 5_000, market="kr_stock")


@pytest.mark.asyncio
class TestExpiry:
    async def test_reservation_carries_valid_date(self, db, quote, monkeypatch):
        """장전에 넣은 예약은 **그날 장** 것이다."""
        r = await place_reservation(db, MON_CLOSED, monkeypatch)
        assert r["ok"] is True
        assert r["valid_date"] == "2026-08-24"
        assert db and pts.load_account(db, USER, "kr_stock").pending_orders[0]["valid_date"] == "2026-08-24"

    async def test_survives_its_own_session(self, db, quote, monkeypatch):
        """같은 거래일 안에서는 만료되지 않는다 — 걸자마자 사라지면 안 된다."""
        await place_reservation(db, MON_CLOSED, monkeypatch)
        db.commit()
        freeze(monkeypatch, MON_OPEN)
        assert pts.expire_pending(db, USER, "kr_stock") == []
        assert len(pts.load_account(db, USER, "kr_stock").pending_orders) == 1

    async def test_expires_after_close(self, db, quote, monkeypatch):
        """★핵심★ 15:30 마감 뒤에는 취소되고 예수금이 풀린다."""
        await place_reservation(db, MON_CLOSED, monkeypatch)
        db.commit()
        before = pts.load_account(db, USER, "kr_stock")
        assert before.reserved_cash > 0

        freeze(monkeypatch, MON_AFTER)
        gone = pts.expire_pending(db, USER, "kr_stock")
        assert len(gone) == 1
        assert "유효기간" in gone[0]["reason"]

        acc = pts.load_account(db, USER, "kr_stock")
        assert acc.pending_orders == []
        assert acc.reserved_cash == pytest.approx(0.0), "묶인 예수금이 풀려야 한다"
        assert acc.available_cash == pytest.approx(acc.cash)

    async def test_not_filled_next_day(self, db, quote, monkeypatch):
        """어제 주문이 오늘 시세에 체결되면 안 된다."""
        await place_reservation(db, MON_CLOSED, monkeypatch)
        db.commit()

        freeze(monkeypatch, TUE_OPEN)
        v = await pts.get_portfolio(db, USER, "kr_stock")
        assert v.get("newly_filled") == []
        assert len(v.get("expired_orders") or []) == 1, "만료를 알려야 한다"
        acc = pts.load_account(db, USER, "kr_stock")
        assert acc.holdings == {}
        assert acc.pending_orders == []

    async def test_crypto_never_expires(self, db, monkeypatch):
        """24시간 자산군은 거래일 경계가 없다 — GTC 가 실거래소 기본이다."""
        freeze(monkeypatch, MON_CLOSED)
        async def _snap(code, orderbook=None, market=pts.DEFAULT_MARKET):
            return MarketSnapshot(code=code, last_price=100_000_000.0, source="test")
        monkeypatch.setattr(pts, "snapshot", _snap)
        pts.reset_account(db, USER, seed_cash=10_000_000.0, market="crypto")
        db.commit()
        r = await pts.place_order(db, USER, "KRW-BTC", "buy", 0.01,
                                  order_type="지정가", limit_price=50_000_000.0,
                                  market="crypto")
        assert r.get("resting") is True, r.get("reason")
        assert r["valid_date"] is None

        freeze(monkeypatch, TUE_OPEN)
        assert pts.expire_pending(db, USER, "crypto") == []
        assert len(pts.load_account(db, USER, "crypto").pending_orders) == 1


class TestLegacyOrders:
    def test_orders_without_valid_date_are_left_alone(self):
        """유효기간 도입 전에 걸린 주문은 건드리지 않는다.

        어느 거래일 것인지 알 수 없다 — 모르는 것을 근거로 고객 주문을 취소하지
        않는다(§178). 화면에서 직접 취소할 수 있다.
        """
        from app.engine.paper_account import PaperAccount

        a = PaperAccount(cash=1_000_000.0, seed_cash=1_000_000.0)
        a.pending_orders = [{"order_no": "OLD", "code": CODE, "side": "buy",
                             "qty": 1, "limit_price": PRICE, "reserved": 1000.0}]
        a.reserved_cash = 1000.0
        assert a.expire_orders("2030-01-01") == []
        assert len(a.pending_orders) == 1
        assert a.reserved_cash == 1000.0

    def test_none_date_expires_nothing(self):
        from app.engine.paper_account import PaperAccount

        a = PaperAccount(cash=1_000_000.0, seed_cash=1_000_000.0)
        a.pending_orders = [{"order_no": "X", "valid_date": "2020-01-01",
                             "reserved": 0.0}]
        assert a.expire_orders(None) == []
        assert len(a.pending_orders) == 1
