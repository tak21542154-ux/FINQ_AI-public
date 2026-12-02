"""예약주문 체결 루프 — 화면을 열지 않아도 개장 중에 체결되는가.

★왜 이 루프가 생겼나★ 거래시간 게이트를 넣으면서 장외 지정가를 '예약주문' 으로
받게 했는데, 대기 주문 체결은 `get_portfolio` 안에서만 돌았다. 즉 **사용자가
앱을 열어야** 체결된다. 저녁에 걸어두고 자면 다음날 앱을 여는 순간에야 판정되고,
그 사이 가격이 지정가를 스쳤다가 되돌아갔으면 체결이 영영 일어나지 않는다.
예약주문을 만들면서 그 예약이 처리되지 않는 구멍을 같이 만든 셈이었다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.engine.paper_fill import MarketSnapshot
from app.services import market_hours as mh
from app.services import paper_pending_scheduler as sched
from app.services import paper_trading_service as pts

pytestmark = pytest.mark.real_market_hours

KST = timezone(timedelta(hours=9))
CLOSED = datetime(2026, 8, 24, 6, 54, tzinfo=KST)
OPEN = datetime(2026, 8, 24, 10, 0, tzinfo=KST)
CODE = "005930"
PRICE = 281_500.0
U_A, U_B = 990_401, 990_402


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
        return MarketSnapshot(code=code, last_price=PRICE,
                              source="fdr_daily", delayed=True)
    monkeypatch.setattr(pts, "snapshot", _snap)


def freeze(monkeypatch, when: datetime):
    real_session = mh._kr_session          # 픽스처가 덮어쓰기 전의 실제 판정
    def _session(market, now=None):
        if market in mh.ALWAYS_OPEN:
            return mh.MarketSession(market, True, "24시간 거래", None, "연중무휴 24시간", "")
        return real_session((now or when).astimezone(KST))
    monkeypatch.setattr(mh, "session", _session)
    monkeypatch.setattr(mh, "is_open", lambda m, now=None: _session(m, now).is_open)

    # ★거래일도 함께 고정한다★ 이걸 빠뜨리면 만료 판정만 **실제 시각**을 쓴다.
    #   sweep_once 는 체결 전에 유효기간 만료를 돌리므로, 고정 시각(08-24)에 건
    #   예약이 실제 날짜(08-25)에서는 만료돼 사라진다. 그래서 이 테스트가
    #   자정을 넘기면 깨졌다 — 아침에 고친 test_days_left_past 와 같은 종류다.
    def _trading_date(market, now=None):
        if market in mh.ALWAYS_OPEN:
            return None
        sess = _session(market, now or when)
        if sess.is_open:
            return (now or when).astimezone(KST).strftime("%Y-%m-%d")
        return sess.next_open.strftime("%Y-%m-%d") if sess.next_open else None

    monkeypatch.setattr(mh, "trading_date", _trading_date)


def rest_an_order(db, user_id, monkeypatch):
    """장외에 지정가를 걸어 예약주문 하나를 만든다."""
    pts.reset_account(db, user_id, seed_cash=10_000_000.0, market="kr_stock")
    db.commit()
    return pts.place_order(db, user_id, CODE, "buy", 1, order_type="지정가",
                           limit_price=PRICE + 5_000, market="kr_stock")


@pytest.mark.asyncio
class TestSweep:
    async def test_fills_pending_without_opening_screen(self, db, quote, monkeypatch):
        """★핵심★ get_portfolio 를 부르지 않아도 체결된다."""
        freeze(monkeypatch, CLOSED)
        await rest_an_order(db, U_A, monkeypatch)
        db.commit()
        assert len(pts.load_account(db, U_A, "kr_stock").pending_orders) == 1

        freeze(monkeypatch, OPEN)
        n = await sched.sweep_once()
        assert n >= 1

        acc = pts.load_account(db, U_A, "kr_stock")
        assert acc.pending_orders == []
        assert CODE in acc.holdings

    async def test_does_nothing_while_closed(self, db, quote, monkeypatch):
        freeze(monkeypatch, CLOSED)
        await rest_an_order(db, U_B, monkeypatch)
        db.commit()

        assert await sched.sweep_once() == 0
        acc = pts.load_account(db, U_B, "kr_stock")
        assert len(acc.pending_orders) == 1, "장외에 체결되면 안 된다"
        assert acc.holdings == {}

    async def test_no_pending_is_cheap(self, db, monkeypatch):
        """대기 주문이 없으면 시세 조회조차 하지 않는다 — 매 분 도는 루프다.

        ★공유 DB★ 이 저장소의 테스트는 DB 를 공유해서, 다른 테스트가 남긴
        예약주문이 268건이나 들어 있다. '아무 계좌도 없다' 를 전역으로 단언할 수
        없으므로 스캔 결과를 비워서 조기 반환 자체를 검증한다.
        """
        freeze(monkeypatch, OPEN)
        monkeypatch.setattr(sched, "_accounts_with_pending", lambda: [])

        calls = []
        async def _counting(code, orderbook=None, market=pts.DEFAULT_MARKET):
            calls.append(code)
            return MarketSnapshot(code=code, last_price=PRICE, source="x")
        monkeypatch.setattr(pts, "snapshot", _counting)

        assert await sched.sweep_once() == 0
        assert calls == []

    async def test_quote_fetched_once_per_code(self, db, quote, monkeypatch):
        """★같은 종목을 회원 수만큼 조회하지 않는다★

        100명이 삼성전자에 예약을 걸면 매 분 100번 시세를 받게 된다.
        루프가 자산군당 한 번씩만 받아 나눠 쓴다.
        """
        freeze(monkeypatch, CLOSED)
        await rest_an_order(db, U_A, monkeypatch)
        await rest_an_order(db, U_B, monkeypatch)
        db.commit()

        freeze(monkeypatch, OPEN)
        monkeypatch.setattr(sched, "_accounts_with_pending",
                            lambda: [(U_A, "kr_stock", {CODE}, set()),
                                     (U_B, "kr_stock", {CODE}, set())])
        calls = []
        async def _counting(code, orderbook=None, market=pts.DEFAULT_MARKET):
            calls.append(code)
            return MarketSnapshot(code=code, last_price=PRICE, source="x")
        monkeypatch.setattr(pts, "snapshot", _counting)

        assert await sched.sweep_once() == 2
        assert calls == [CODE], f"계좌 2개인데 시세를 {len(calls)}번 받았다"

    async def test_one_broken_account_does_not_stop_others(self, db, quote, monkeypatch):
        """한 계좌가 터져도 나머지는 처리된다 — 루프가 통째로 멈추면 안 된다."""
        freeze(monkeypatch, CLOSED)
        await rest_an_order(db, U_A, monkeypatch)
        await rest_an_order(db, U_B, monkeypatch)
        db.commit()

        freeze(monkeypatch, OPEN)
        real_match = pts.match_pending
        async def _flaky(db_, user_id, market=pts.DEFAULT_MARKET, snaps=None):
            if user_id == U_A:
                raise RuntimeError("일부러 터뜨림")
            return await real_match(db_, user_id, market, snaps=snaps)
        monkeypatch.setattr(pts, "match_pending", _flaky)

        n = await sched.sweep_once()
        assert n >= 1, "멀쩡한 계좌는 처리돼야 한다"
        assert CODE in pts.load_account(db, U_B, "kr_stock").holdings
        assert len(pts.load_account(db, U_A, "kr_stock").pending_orders) == 1


class TestAccountScan:
    def test_only_accounts_with_pending(self, db, monkeypatch):
        """대기 주문이 없는 계좌는 목록에 들어오지 않는다."""
        freeze(monkeypatch, CLOSED)
        pts.reset_account(db, U_A, seed_cash=10_000_000.0, market="kr_stock")
        db.commit()
        assert not any(u == U_A for u, _m, _p, _l in sched._accounts_with_pending())


# ── 강제청산도 화면 없이 판정한다 ─────────────────────────────────────────
U_L = 990_403
SYM = "BTC/USDT:USDT"


@pytest.mark.asyncio
class TestLiquidationSweep:
    """★청산도 get_portfolio 안에서만 돌았다★ 새벽에 코인 선물이 청산가를
    지나가도 앱을 열 때까지 청산되지 않고, 그 사이 가격이 돌아오면 청산을 면한다.
    실거래소에서는 이미 증거금이 날아갔다 — 모의가 실전보다 관대해지는 지점이다.
    """

    async def _enter_long(self, db, monkeypatch, entry: float):
        async def _snap(code, orderbook=None, market=pts.DEFAULT_MARKET):
            return MarketSnapshot(code=code, last_price=entry, source="test")
        monkeypatch.setattr(pts, "snapshot", _snap)
        pts.reset_account(db, U_L, seed_cash=7_000.0, market="futures")
        db.commit()
        r = await pts.place_order(db, U_L, SYM, "buy", 0.05,
                                  order_type="시장가", market="futures")
        db.commit()
        assert r["ok"] is True, r.get("reason")
        return pts.load_account(db, U_L, "futures").holdings[SYM]

    async def test_liquidates_without_opening_screen(self, db, monkeypatch):
        freeze(monkeypatch, CLOSED)          # 국내장은 닫혀 있어도 선물은 24시간
        h = await self._enter_long(db, monkeypatch, 77_000.0)
        liq = h.liquidation_price(0.004)
        assert liq is not None

        # 청산가 아래로 떨어진 시세만 준다
        crashed = liq * 0.99
        async def _snap(code, orderbook=None, market=pts.DEFAULT_MARKET):
            return MarketSnapshot(code=code, last_price=crashed, source="test")
        monkeypatch.setattr(pts, "snapshot", _snap)
        monkeypatch.setattr(sched, "_accounts_with_pending",
                            lambda: [(U_L, "futures", set(), {SYM})])

        assert await sched.sweep_once() >= 1
        acc = pts.load_account(db, U_L, "futures")
        assert SYM not in acc.holdings, "청산가를 지났는데 포지션이 남아 있다"

    async def test_no_liquidation_above_price(self, db, monkeypatch):
        """청산가에 안 닿았으면 건드리지 않는다 — 멀쩡한 포지션을 닫으면 안 된다."""
        freeze(monkeypatch, CLOSED)
        await self._enter_long(db, monkeypatch, 77_000.0)
        monkeypatch.setattr(sched, "_accounts_with_pending",
                            lambda: [(U_L, "futures", set(), {SYM})])

        assert await sched.sweep_once() == 0
        assert SYM in pts.load_account(db, U_L, "futures").holdings

    async def test_unpriced_is_not_liquidated(self, db, monkeypatch):
        """시세를 못 가져온 종목은 판정하지 않는다 — 값을 지어내 청산시키지 않는다."""
        freeze(monkeypatch, CLOSED)
        await self._enter_long(db, monkeypatch, 77_000.0)

        async def _fail(code, orderbook=None, market=pts.DEFAULT_MARKET):
            return None
        monkeypatch.setattr(pts, "snapshot", _fail)
        monkeypatch.setattr(sched, "_accounts_with_pending",
                            lambda: [(U_L, "futures", set(), {SYM})])

        assert await sched.sweep_once() == 0
        assert SYM in pts.load_account(db, U_L, "futures").holdings


@pytest.mark.asyncio
class TestScanIncludesLeverage:
    async def test_leveraged_holding_is_picked_up(self, db, monkeypatch):
        """예약주문이 없어도 레버리지 포지션이 있으면 스캔에 잡혀야 한다."""
        freeze(monkeypatch, CLOSED)

        async def _snap(code, orderbook=None, market=pts.DEFAULT_MARKET):
            return MarketSnapshot(code=code, last_price=77_000.0, source="test")
        monkeypatch.setattr(pts, "snapshot", _snap)
        pts.reset_account(db, U_L, seed_cash=7_000.0, market="futures")
        db.commit()
        await pts.place_order(db, U_L, SYM, "buy", 0.05,
                              order_type="시장가", market="futures")
        db.commit()

        hit = [t for t in sched._accounts_with_pending()
               if t[0] == U_L and t[1] == "futures"]
        assert hit, "레버리지 포지션이 있는데 스캔에서 빠졌다"
        assert SYM in hit[0][3]
