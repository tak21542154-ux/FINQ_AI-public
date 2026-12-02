"""모의투자 주문 경로가 거래시간을 지키는가 — 서비스 계층 회귀.

★실제로 터졌던 것★ 거래시간 개념이 아예 없어서, 새벽 06:54 에 넣은 국내주식
시장가 매수가 **전일 종가로 체결되고 ok=True** 로 보고됐다. 실전 증권사는
"장 시간이 아닙니다"로 거부한다. 모의가 실전보다 관대하면 체험에서 배운 것이
실전에서 통하지 않는다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.engine.paper_fill import MarketSnapshot
from app.services import market_hours as mh
from app.services import paper_trading_service as pts

# ★이 파일은 거래시간 판정 자체를 검증한다★ conftest 의 '장중 가정' 픽스처가
#   적용되면 검증 대상이 덮어써져 **무엇을 넣어도 통과**한다. 빠져나간다.
pytestmark = pytest.mark.real_market_hours

KST = timezone(timedelta(hours=9))
USER = 990_311
CODE = "005930"
CLOSE_PRICE = 281_500.0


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
def account(db):
    """★공유 DB 라 매번 초기화한다★ 앞 테스트가 남긴 잔고가 흘러들면
    거부/체결 판정이 아니라 예수금 때문에 결과가 달라진다."""
    pts.reset_account(db, USER, seed_cash=10_000_000.0, market="kr_stock")
    db.commit()
    return db


@pytest.fixture
def fixed_quote(monkeypatch):
    """전일 종가만 오는 상태 — 장외의 실제 모습."""
    async def _snap(code, orderbook=None, market=pts.DEFAULT_MARKET):
        return MarketSnapshot(code=code, last_price=CLOSE_PRICE,
                              source="fdr_daily", delayed=True)
    monkeypatch.setattr(pts, "snapshot", _snap)


def freeze(monkeypatch, when: datetime):
    """장 시각을 고정한다. ``session`` 이 인자 없이 호출되므로 함수를 갈아끼운다."""
    real = mh.session
    monkeypatch.setattr(mh, "session", lambda market, now=None: real(market, now or when))
    monkeypatch.setattr(mh, "is_open", lambda market, now=None: real(market, now or when).is_open)

    # 거래일도 고정한다 — 세션만 고정하면 예약주문의 유효일이 실제 날짜로 잡혀
    # 시각을 옮겨 놓은 의미가 없어진다(자정을 넘기면 어긋난다).
    def _td(market, now=None):
        if market in mh.ALWAYS_OPEN:
            return None
        sess = real(market, now or when)
        if sess.is_open:
            return (now or when).astimezone(KST).strftime("%Y-%m-%d")
        return sess.next_open.strftime("%Y-%m-%d") if sess.next_open else None

    monkeypatch.setattr(mh, "trading_date", _td)


CLOSED = datetime(2026, 8, 24, 6, 54, tzinfo=KST)     # 버그가 터졌던 시각
OPEN = datetime(2026, 8, 24, 10, 0, tzinfo=KST)


@pytest.mark.asyncio
class TestMarketOrderGate:
    async def test_market_order_rejected_when_closed(self, account, fixed_quote, monkeypatch):
        freeze(monkeypatch, CLOSED)
        r = await pts.place_order(account, USER, CODE, "buy", 1,
                                  order_type="시장가", market="kr_stock")
        assert r["ok"] is False
        assert r["filled_qty"] == 0
        assert "장중에만" in r["reason"]
        assert r["market_session"]["is_open"] is False
        # ★거부인데 계좌가 바뀌면 안 된다★
        acc = pts.load_account(account, USER, "kr_stock")
        assert acc.cash == pytest.approx(10_000_000.0)
        assert acc.holdings == {}

    async def test_market_order_fills_when_open(self, account, fixed_quote, monkeypatch):
        freeze(monkeypatch, OPEN)
        r = await pts.place_order(account, USER, CODE, "buy", 1,
                                  order_type="시장가", market="kr_stock")
        assert r["ok"] is True
        assert r["filled_qty"] == 1
        assert r["market_session"]["is_open"] is True

    async def test_crypto_never_gated(self, db, monkeypatch, fixed_quote):
        """암호화폐는 새벽에도 열려 있다 — 국내장 게이트에 휩쓸리면 안 된다."""
        freeze(monkeypatch, CLOSED)
        pts.reset_account(db, USER, seed_cash=10_000_000.0, market="crypto")
        db.commit()
        # 수량 1.0 — 0.01 이면 2,815원이라 업비트 최소주문금액(5,000원)에 걸린다.
        # 거래시간 게이트를 보려는 테스트가 최소금액에서 넘어지면 안 된다.
        r = await pts.place_order(db, USER, "KRW-BTC", "buy", 1.0,
                                  order_type="시장가", market="crypto")
        assert r["market_session"]["is_open"] is True
        assert r["ok"] is True, r.get("reason")


@pytest.mark.asyncio
class TestLimitOrderBecomesReservation:
    async def test_limit_rests_instead_of_filling(self, account, fixed_quote, monkeypatch):
        """★핵심★ 지정가가 이미 닿아 있어도 장외에는 체결시키지 않는다.

        전일 종가로 체결하면 '어제 가격으로 오늘 샀다' 가 된다.
        """
        freeze(monkeypatch, CLOSED)
        r = await pts.place_order(account, USER, CODE, "buy", 1, order_type="지정가",
                                  limit_price=CLOSE_PRICE + 5_000, market="kr_stock")
        assert r["ok"] is True
        assert r["resting"] is True
        assert r["filled_qty"] == 0
        assert "예약주문" in r["reason"]

        acc = pts.load_account(account, USER, "kr_stock")
        assert len(acc.pending_orders) == 1
        assert acc.holdings == {}
        # 예약 매수는 예수금을 잡아둔다 — 같은 돈으로 여러 건 걸지 못하게.
        assert acc.reserved_cash > 0
        assert acc.available_cash < acc.cash

    async def test_pending_not_matched_while_closed(self, account, fixed_quote, monkeypatch):
        freeze(monkeypatch, CLOSED)
        await pts.place_order(account, USER, CODE, "buy", 1, order_type="지정가",
                              limit_price=CLOSE_PRICE + 5_000, market="kr_stock")
        account.commit()
        filled = await pts.match_pending(account, USER, "kr_stock")
        assert filled == []
        assert len(pts.load_account(account, USER, "kr_stock").pending_orders) == 1

    async def test_pending_matched_after_open(self, account, fixed_quote, monkeypatch):
        """개장하면 예약주문이 체결된다 — 걸어두기만 하고 안 되면 소용없다."""
        freeze(monkeypatch, CLOSED)
        await pts.place_order(account, USER, CODE, "buy", 1, order_type="지정가",
                              limit_price=CLOSE_PRICE + 5_000, market="kr_stock")
        account.commit()

        freeze(monkeypatch, OPEN)
        filled = await pts.match_pending(account, USER, "kr_stock")
        assert len(filled) == 1
        acc = pts.load_account(account, USER, "kr_stock")
        assert acc.pending_orders == []
        assert CODE in acc.holdings
        assert acc.reserved_cash == pytest.approx(0.0), "체결됐으면 예약금이 풀려야 한다"


@pytest.mark.asyncio
class TestPortfolioExposesSession:
    async def test_portfolio_carries_session(self, account, fixed_quote, monkeypatch):
        freeze(monkeypatch, CLOSED)
        v = await pts.get_portfolio(account, USER, "kr_stock")
        s = v["market_session"]
        assert s["is_open"] is False
        assert s["next_open"].startswith("2026-08-24T09:00")
        assert s["schedule"] == "평일 09:00~15:30 (KST)"
