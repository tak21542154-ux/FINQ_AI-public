"""회원 내장 모의투자 API — /api/paper-trading/*

증권사 계정·API 키·모의투자 신청 없이 프로그램 안에서 매매하는 경로.

★기존 경로를 대체하지 않는다★
    /api/account/*        실계좌(증권사 연동) — 그대로
    /api/ai/paper/*       AI 자동 모의투자(시스템 루프) — 그대로
    /api/paper/*          기존 전역 페이퍼 트레이더(backtest.py) — 그대로
    /api/paper-trading/*  ← 회원이 직접 넣는 **회원별** 모의 주문 (신규)

★§178★ 실시세가 없으면 체결하지 않고 사유를 돌려준다.
"""

from urllib.parse import quote
import random
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

import main
from app.db.database import Base, SessionLocal, engine
from app.engine.paper_fill import BookLevel, MarketSnapshot
from app.models.paper_account import PaperAccountState  # noqa: F401 (테이블 등록)

# 신규 테이블 보장 (TestClient lifespan 미실행 케이스 대비 — test_access_log.py 선례).
Base.metadata.create_all(bind=engine)


def _snap(price=70_000.0, asks=(), bids=(), delayed=False, **kw):
    return MarketSnapshot(
        code="005930", last_price=price,
        asks=tuple(BookLevel(price=p, qty=q) for p, q in asks),
        bids=tuple(BookLevel(price=p, qty=q) for p, q in bids),
        source="test_stub", delayed=delayed, **kw,
    )


@pytest.fixture
def market():
    """/api/paper-trading/* 가 쓰는 시세 조달을 스텁으로 고정 — 네트워크 차단."""
    state = {"snap": _snap()}
    with patch("app.services.paper_market.get_snapshot",
               lambda code, orderbook=None: state["snap"]):
        yield state


@pytest.fixture
def any_market_snapshot():
    """모든 자산군의 시세 조달을 한 곳에서 막는다 — 네트워크 차단.

    ★왜 `market` 픽스처로는 부족한가★ 그것은 `paper_market.get_snapshot`(국내)만
    막는다. 글로벌 현물·선물은 `paper_market_global` 로 가므로 스텁을 빠져나가
    **실제 거래소 API 를 때린다**. 전수 스위트에서 그 호출이 걸려 timeout 이 났다.
    라우팅 도달성만 보는 테스트가 거래소 사정에 좌우되면 그건 검증이 아니다.
    """
    async def _snapshot(code, orderbook=None, market=None):
        import dataclasses
        return dataclasses.replace(_snap(), code=code)

    with patch("app.api.routes.paper_trading.svc.snapshot", _snapshot):
        yield

@pytest.fixture
def stub_ohlcv():
    """일봉 조달을 스텁 — 차트 테스트는 **자산군 판정**을 보는 것이지 소스 가동을 보는 게 아니다.

    주식은 FDR, 현물·선물은 거래소 공개 일봉(ccxt)으로 조달처가 갈린다.
    ★둘 다 막아야 한다★ 하나만 막으면 현물·선물 케이스가 조용히 실네트워크를 탄다.
    """
    def _ohlcv(code, days, ma=20):
        return {"dates": ["2026-08-24"], "closes": [70_000.0]}

    async def _ccxt_ohlcv(exchange_id, symbol, timeframe="1d", limit=200, default_type="spot"):
        return [
            [1787616000000, 78_000.0, 79_000.0, 77_500.0, 78_500.0, 5_000.0],
            [1787702400000, 78_500.0, 79_251.6, 78_312.0, 78_838.31, 5_269.54],
        ]

    with patch("app.services.price_history.real_ohlcv_sync", _ohlcv), patch(
            "app.adapters.public_market.public_ohlcv", _ccxt_ohlcv):
        yield


@pytest.fixture
def client():
    """비로그인 클라이언트 — 인증 요구를 확인하는 용도."""
    with TestClient(main.app) as c:
        yield c


@pytest.fixture
def auth_client():
    """로그인 상태 + **실제 DB 세션** (계좌 영속을 확인해야 하므로 Mock 불가).

    user_id 는 테스트마다 유일해야 한다 — `alpha.db` 가 실행 간에 남아 있어
    고정 id 를 쓰면 이전 실행의 계좌가 섞인다(전례: scheduled_strategies UNIQUE 충돌).
    전역 RNG 는 다른 테스트가 `random.seed()` 로 오염시키므로 SystemRandom 을 쓴다.
    """
    from app.api.deps import get_current_user
    from app.db.database import get_db

    user = MagicMock()
    user.id = random.SystemRandom().randint(10**8, 2 * 10**9)
    user.email = "paper@test.local"
    user.is_active = True

    def _db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    main.app.dependency_overrides[get_current_user] = lambda: user
    main.app.dependency_overrides[get_db] = _db
    with TestClient(main.app) as c:
        yield c
    main.app.dependency_overrides.clear()


@pytest.mark.real_auth  # conftest 의 autouse 자동로그인(override_auth) 해제
class TestAuthRequired:
    @pytest.mark.parametrize(
        "method,path",
        [("get", "/api/paper-trading/portfolio"), ("get", "/api/paper-trading/trades"),
         ("get", "/api/paper-trading/quote/005930"), ("get", "/api/paper-trading/orderbook/005930"),
         ("post", "/api/paper-trading/order"), ("post", "/api/paper-trading/reset")],
    )
    def test_anonymous_is_rejected(self, client, method, path):
        kwargs = {"json": {}} if method == "post" else {}
        r = getattr(client, method)(path, **kwargs)
        assert r.status_code in (401, 403), "모의투자도 회원 전용이다"

    def test_existing_global_paper_routes_still_exist(self, client):
        """★기능 유지★ 기존 /api/paper/* 를 가리거나 없애지 않았다."""
        paths = {getattr(r, "path", "") for r in main.app.routes}
        for p in ("/api/paper/start", "/api/paper/buy", "/api/paper/portfolio"):
            assert p in paths, f"기존 경로 {p} 가 사라졌다"


class TestPortfolio:
    def test_new_account_starts_with_seed_cash(self, auth_client, market):
        r = auth_client.get("/api/paper-trading/portfolio")
        assert r.status_code == 200
        body = r.json()
        assert body["cash"] == 10_000_000
        assert body["holdings"] == []
        assert body["partial"] is False

    def test_buy_then_portfolio_reflects_holding(self, auth_client, market):
        auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "buy", "qty": 10, "order_type": "시장가",
        })
        body = auth_client.get("/api/paper-trading/portfolio").json()
        assert body["cash"] < 10_000_000
        assert body["holdings"][0]["code"] == "005930"
        assert body["holdings"][0]["qty"] == 10

    def test_unpriced_holding_marks_partial(self, auth_client, market):
        auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "buy", "qty": 10, "order_type": "시장가",
        })
        market["snap"] = None
        body = auth_client.get("/api/paper-trading/portfolio").json()
        assert body["partial"] is True
        assert body["notice"]
        assert body["holdings"][0]["pnl"] is None


class TestOrder:
    def test_market_buy_fills(self, auth_client, market):
        r = auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "buy", "qty": 10, "order_type": "시장가",
        })
        assert r.status_code == 200
        body = r.json()
        assert body["ok"] is True
        assert body["status"] == "filled"
        assert body["avg_price"] == 70_000

    def test_no_market_data_is_refused_with_reason(self, auth_client, market):
        """★핵심★ 체결을 지어내지 않는다."""
        market["snap"] = None
        body = auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "buy", "qty": 10, "order_type": "시장가",
        }).json()
        assert body["ok"] is False
        assert body["status"] == "no_market_data"
        assert "시세" in body["reason"]

    def test_limit_order_pending_is_reported(self, auth_client, market):
        body = auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "buy", "qty": 10,
            "order_type": "지정가", "price": 60_000,
        }).json()
        assert body["status"] == "pending"
        assert body["filled_qty"] == 0

    def test_fill_model_is_disclosed(self, auth_client, market):
        body = auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "buy", "qty": 1, "order_type": "시장가",
        }).json()
        assert body["fill_model"] == "last_price"

    def test_orderbook_fill_is_labelled(self, auth_client, market):
        market["snap"] = _snap(asks=((70_000, 5), (70_100, 10)))
        body = auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "buy", "qty": 12, "order_type": "시장가",
        }).json()
        assert body["fill_model"] == "order_book"
        assert body["avg_price"] > 70_000

    @pytest.mark.parametrize("payload", [
        {"code": "005930", "side": "hold", "qty": 1, "order_type": "시장가"},
        {"code": "005930", "side": "buy", "qty": 0, "order_type": "시장가"},
        {"code": "005930", "side": "buy", "qty": 1, "order_type": "이상한가"},
        {"code": "005930", "side": "buy", "qty": 1, "order_type": "지정가"},
    ])
    def test_bad_request_is_rejected(self, auth_client, market, payload):
        assert auth_client.post("/api/paper-trading/order", json=payload).status_code in (400, 422)

    def test_sell_without_holding_is_refused(self, auth_client, market):
        body = auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "sell", "qty": 1, "order_type": "시장가",
        }).json()
        assert body["ok"] is False
        assert "보유" in body["reason"]

    def test_state_persists_across_requests(self, auth_client, market):
        """계좌가 DB 에 저장돼 다음 요청에서도 살아 있어야 한다."""
        auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "buy", "qty": 5, "order_type": "시장가",
        })
        market["snap"] = _snap(price=75_000)
        body = auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "sell", "qty": 5, "order_type": "시장가",
        }).json()
        assert body["ok"] is True, "직전 매수분이 남아 있어야 매도가 된다"

    def test_pending_order_does_not_persist_state(self, auth_client, market):
        before = auth_client.get("/api/paper-trading/portfolio").json()["cash"]
        auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "buy", "qty": 1,
            "order_type": "지정가", "price": 60_000,
        })
        assert auth_client.get("/api/paper-trading/portfolio").json()["cash"] == before


class TestQuoteAndOrderbook:
    def test_quote_returns_real_fields(self, auth_client, market):
        market["snap"] = _snap(change_pct=1.5, volume=1234.0, open_price=69_000,
                               high=71_000, low=68_500, prev_close=69_000)
        body = auth_client.get("/api/paper-trading/quote/005930").json()
        assert body["available"] is True
        assert body["price"] == 70_000
        assert body["change_rate"] == 1.5
        assert body["high"] == 71_000

    def test_quote_unknown_fields_stay_null(self, auth_client, market):
        """'모름' 과 '0' 을 구분한다."""
        body = auth_client.get("/api/paper-trading/quote/005930").json()
        assert body["volume"] is None
        assert body["change_rate"] is None

    def test_quote_carries_readable_source(self, auth_client, market):
        """★내부 이름을 고객에게 보여줄 수는 없다★ 'fdr_daily' 말고 사람이 읽는 문구.

        호가창 응답에는 있었는데 시세에만 없었다. 그래서 모바일은 지연 여부를
        표시할 방법이 없어 시세 응답을 통째로 버리고 가격만 썼다 — 주문을 넣기
        전에는 지연 시세인지 알 수 없었다.
        """
        market["snap"] = _snap(delayed=True)
        body = auth_client.get("/api/paper-trading/quote/005930").json()
        assert body["delayed"] is True
        assert body["source_label"], "화면에 띄울 문구가 비어 있다"
        assert "지연" in body["source_label"]

    def test_quote_realtime_source_is_labelled(self, auth_client, market):
        market["snap"] = _snap(delayed=False)
        body = auth_client.get("/api/paper-trading/quote/005930").json()
        assert body["delayed"] is False
        assert "지연" not in body["source_label"]

    def test_quote_unavailable(self, auth_client, market):
        market["snap"] = None
        body = auth_client.get("/api/paper-trading/quote/005930").json()
        assert body["available"] is False
        assert body["reason"]

    def test_orderbook_without_depth_is_honest(self, auth_client, market):
        body = auth_client.get("/api/paper-trading/orderbook/005930").json()
        assert body["available"] is False
        assert body["asks"] == [] and body["bids"] == []
        assert "호가" in body["reason"]
        assert body["source_label"]

    def test_orderbook_with_real_depth(self, auth_client, market):
        market["snap"] = _snap(asks=((70_100, 10),), bids=((69_900, 20),))
        body = auth_client.get("/api/paper-trading/orderbook/005930").json()
        assert body["available"] is True
        assert body["asks"][0]["price"] > body["bids"][0]["price"]

    def test_delayed_source_is_disclosed(self, auth_client, market):
        market["snap"] = _snap(delayed=True)
        assert auth_client.get("/api/paper-trading/orderbook/005930").json()["delayed"] is True


class TestChart:
    def test_returns_real_ohlcv(self, auth_client):
        data = {"opens": [1.0] * 30, "highs": [1.0] * 30, "lows": [1.0] * 30,
                "closes": [1.0] * 30, "volumes": [1.0] * 30}
        with patch("app.services.price_history.real_ohlcv_sync", return_value=data):
            body = auth_client.get("/api/paper-trading/chart/005930").json()
        assert body["available"] is True
        assert len(body["closes"]) == 30

    def test_missing_chart_is_reported_not_synthesised(self, auth_client):
        """★§178★ 합성 시계열을 만들어 주지 않는다."""
        with patch("app.services.price_history.real_ohlcv_sync", return_value=None):
            body = auth_client.get("/api/paper-trading/chart/005930").json()
        assert body["available"] is False
        assert body["reason"]


class TestTradesAndReset:
    def test_trades_are_listed_newest_first(self, auth_client, market):
        for _ in range(3):
            auth_client.post("/api/paper-trading/order", json={
                "code": "005930", "side": "buy", "qty": 1, "order_type": "시장가",
            })
        trades = auth_client.get("/api/paper-trading/trades").json()["trades"]
        assert len(trades) == 3
        assert trades[0]["ts"] >= trades[-1]["ts"]

    def test_reset_clears_holdings(self, auth_client, market):
        auth_client.post("/api/paper-trading/order", json={
            "code": "005930", "side": "buy", "qty": 5, "order_type": "시장가",
        })
        assert auth_client.post("/api/paper-trading/reset", json={"seed_cash": 5_000_000}).json()["ok"] is True
        body = auth_client.get("/api/paper-trading/portfolio").json()
        assert body["cash"] == 5_000_000
        assert body["holdings"] == []

    def test_reset_rejects_absurd_seed(self, auth_client):
        assert auth_client.post("/api/paper-trading/reset", json={"seed_cash": 1}).status_code == 422


class TestPendingOrderApi:
    """미체결 주문 — 걸어두고, 조회하고, 취소하고, 가격이 닿으면 체결된다."""

    def _rest(self, auth_client):
        """시장가 70,000 인 상태에서 60,000 지정가 매수를 걸어둔다."""
        return auth_client.post('/api/paper-trading/order', json={
            "code": "005930", "side": "buy", "qty": 10,
            "order_type": "지정가", "price": 60_000,
        }).json()

    def test_unreached_limit_is_kept_not_dropped(self, auth_client, market):
        """★핵심★ 주문이 소리 없이 사라지지 않는다."""
        r = self._rest(auth_client)
        assert r["status"] == "pending"
        assert r["resting"] is True
        assert r["order_no"]

        body = auth_client.get('/api/paper-trading/pending').json()
        assert len(body["pending_orders"]) == 1
        assert body["pending_orders"][0]["limit_price"] == 60_000

    def test_pending_buy_reserves_cash(self, auth_client, market):
        self._rest(auth_client)
        body = auth_client.get('/api/paper-trading/pending').json()
        assert body["reserved_cash"] > 0
        assert body["available_cash"] < 10_000_000

    def test_cancel_releases_cash(self, auth_client, market):
        order_no = self._rest(auth_client)["order_no"]
        assert auth_client.delete(f'/api/paper-trading/order/{order_no}').json()["ok"] is True

        body = auth_client.get('/api/paper-trading/pending').json()
        assert body["pending_orders"] == []
        assert body["reserved_cash"] == 0
        assert body["available_cash"] == 10_000_000

    def test_cancel_unknown_order_is_refused(self, auth_client, market):
        out = auth_client.delete('/api/paper-trading/order/P00000000').json()
        assert out["ok"] is False

    def test_fills_when_price_reaches(self, auth_client, market):
        """★핵심★ 가격이 닿으면 조회 시점에 체결된다."""
        self._rest(auth_client)
        market["snap"] = _snap(price=59_000)

        body = auth_client.get('/api/paper-trading/portfolio').json()
        assert len(body["newly_filled"]) == 1
        assert body["holdings"][0]["qty"] == 10
        assert auth_client.get('/api/paper-trading/pending').json()["pending_orders"] == []

    def test_stays_pending_when_price_not_reached(self, auth_client, market):
        self._rest(auth_client)
        body = auth_client.get('/api/paper-trading/portfolio').json()
        assert body["newly_filled"] == []
        assert len(auth_client.get('/api/paper-trading/pending').json()["pending_orders"]) == 1

    def test_missing_quote_leaves_order_alone(self, auth_client, market):
        """★§178★ 시세가 없으면 체결도 취소도 하지 않는다."""
        self._rest(auth_client)
        market["snap"] = None
        auth_client.get('/api/paper-trading/portfolio')
        assert len(auth_client.get('/api/paper-trading/pending').json()["pending_orders"]) == 1

    def test_pending_survives_across_requests(self, auth_client, market):
        """DB 에 저장돼 다음 요청에서도 살아 있어야 한다."""
        self._rest(auth_client)
        auth_client.get('/api/paper-trading/portfolio')
        assert len(auth_client.get('/api/paper-trading/pending').json()["pending_orders"]) == 1

    def test_reset_clears_pending(self, auth_client, market):
        self._rest(auth_client)
        auth_client.post('/api/paper-trading/reset', json={"seed_cash": 10_000_000})
        body = auth_client.get('/api/paper-trading/pending').json()
        assert body["pending_orders"] == []
        assert body["reserved_cash"] == 0


class TestPerformanceApi:
    """성과 통계 — 표본이 적을 때 단정하지 않는지가 핵심."""

    def _round_trip(self, auth_client, market, buy=70_000, sell=77_000, qty=10):
        market["snap"] = _snap(price=buy)
        auth_client.post('/api/paper-trading/order', json={
            "code": "005930", "side": "buy", "qty": qty, "order_type": "시장가"})
        market["snap"] = _snap(price=sell)
        auth_client.post('/api/paper-trading/order', json={
            "code": "005930", "side": "sell", "qty": qty, "order_type": "시장가"})

    def test_empty_account_does_not_claim_zero_win_rate(self, auth_client, market):
        """거래가 없는데 '승률 0%' 라고 하면 '다 졌다' 로 읽힌다."""
        body = auth_client.get('/api/paper-trading/performance').json()
        assert body["closed_trades"] == 0
        assert body["win_rate"] is None

    def test_single_win_is_flagged_unreliable(self, auth_client, market):
        """★핵심★ 1건 이기고 '승률 100%' 라고 단정하지 않는다."""
        self._round_trip(auth_client, market)
        body = auth_client.get('/api/paper-trading/performance').json()
        assert body["win_rate"] == 100.0
        assert body["reliable"] is False
        assert body["notice"]

    def test_open_positions_excluded(self, auth_client, market):
        auth_client.post('/api/paper-trading/order', json={
            "code": "005930", "side": "buy", "qty": 10, "order_type": "시장가"})
        body = auth_client.get('/api/paper-trading/performance').json()
        assert body["closed_trades"] == 0
        assert body["excludes_open_positions"] is True

    def test_equity_curve_accumulates_on_portfolio_view(self, auth_client, market):
        auth_client.get('/api/paper-trading/portfolio')
        body = auth_client.get('/api/paper-trading/performance').json()
        assert body["equity_points"] >= 1
        assert len(body["equity_curve"]) >= 1
        assert "ts" in body["equity_curve"][0]

    def test_partial_valuation_is_marked_in_curve(self, auth_client, market):
        """시세를 못 가져온 시점은 그렇다고 남긴다 — 없는 낙폭을 만들지 않으려고."""
        auth_client.post('/api/paper-trading/order', json={
            "code": "005930", "side": "buy", "qty": 10, "order_type": "시장가"})
        market["snap"] = None
        auth_client.get('/api/paper-trading/portfolio')
        body = auth_client.get('/api/paper-trading/performance').json()
        assert any(p["partial"] for p in body["equity_curve"])

    def test_realized_loss_is_reported_as_loss(self, auth_client, market):
        """§178: 손실을 감추지 않는다."""
        self._round_trip(auth_client, market, buy=70_000, sell=60_000)
        body = auth_client.get('/api/paper-trading/performance').json()
        assert body["losses"] == 1
        assert body["realized_pnl"] < 0


class TestChartMarketAwareness:
    """일봉 차트가 자산군과 심볼 모양을 견디는가.

    ★무엇이 문제였나★ (1) `market` 파라미터가 아예 없어 무엇을 물어도 FDR(국내·미국
    주식)로 갔다. 코인 심볼을 넣으면 사유 없이 빈 결과가 나와, 화면이 '데이터를 못
    받았다' 와 '이 자산군은 지원 안 한다' 를 구분할 수 없었다.
    (2) 심볼이 **경로**에 있어 슬래시가 든 심볼(BTC/USDT)은 %2F 로 인코딩해도
    라우팅 전에 풀려 404 — 엔드포인트에 도달조차 못 했다.
    """

    def test_kr_stock_is_supported(self, auth_client, stub_ohlcv):
        body = auth_client.get(
            "/api/paper-trading/chart?code=005930&days=30&market=kr_stock").json()
        assert "제공하지 않습니다" not in body.get("reason", "")

    @pytest.mark.parametrize("mk,code", [("bogus_market", "AAA")])
    def test_unsupported_market_says_why(self, auth_client, stub_ohlcv, mk, code):
        """모르는 자산군은 **사유**를 낸다 — 빈 화면으로 뭉개지 않는다.

        ★전에는 현물·선물·코인이 여기 있었다★ 셋 다 전제가 틀렸다. 현재가·호가를
        받는 그 공개 엔드포인트가 일봉도 준다(실측 2026-08-26). 이제 실거래
        5자산군은 전부 차트가 있고, 이 테스트는 **오타·미지의 값**을 지킨다.
        """
        r = auth_client.get(
            f"/api/paper-trading/chart?code={quote(code, safe='')}&days=30&market={mk}")
        assert r.status_code == 200, r.status_code
        body = r.json()
        assert body["available"] is False
        assert "제공하지 않습니다" in body["reason"], body["reason"]
        assert mk in body["reason"]

    def test_crypto_gets_candles_from_upbit(self, auth_client, monkeypatch):
        """코인 원화마켓이 마지막까지 차트가 없던 자산군이었다.

        고객은 원화마켓 종목을 고른 뒤 현재가·호가만 보고 **흐름을 못 봤다.**
        """
        from app.services import paper_market_crypto as pmc

        monkeypatch.setattr(pmc, "daily_candles_sync", lambda code, days: {
            "opens": [1.0, 2.0], "highs": [3.0, 4.0], "lows": [0.5, 1.5],
            "closes": [2.5, 3.5], "volumes": [10.0, 20.0], "source": "upbit_public",
        })

        body = auth_client.get(
            "/api/paper-trading/chart?code=KRW-BTC&days=30&market=crypto").json()

        assert body["available"] is True, body.get("reason")
        assert body["closes"] == [2.5, 3.5]
        assert body["source"] == "upbit_public"

    def test_모든_실거래_자산군에_차트_경로가_있다(self):
        """5자산군 중 하나라도 빠지면 그 고객만 '준비 중'을 본다."""
        from app.api.routes import paper_trading as route

        for mk in ("kr_stock", "us_stock", "spot", "futures", "crypto"):
            assert mk in route.CHART_SUPPORTED_MARKETS, mk

    @pytest.mark.parametrize("mk,code", [
        ("spot", "BTC/USDT"), ("futures", "BTC/USDT:USDT"),
    ])
    def test_spot_and_futures_get_candles_from_exchanges(
            self, auth_client, stub_ohlcv, mk, code):
        """글로벌 현물·선물도 일봉이 와야 한다.

        고객은 글로벌 종목을 고른 뒤 현재가만 보고 **흐름을 못 봤다.**
        """
        r = auth_client.get(
            f"/api/paper-trading/chart?code={quote(code, safe='')}&days=30&market={mk}")
        assert r.status_code == 200, r.status_code
        body = r.json()
        assert body["available"] is True, body.get("reason")
        assert body["closes"] == [78_500.0, 78_838.31]
        # ★반올림하지 않는다★ 78838.31 이 78838 이 되면 하루 등락폭이 바뀐다.
        assert body["highs"][-1] == 79_251.6

    @pytest.mark.parametrize("code", ["BTC/USDT", "BTC/USDT:USDT"])
    def test_slash_symbol_reaches_the_endpoint(self, auth_client, stub_ohlcv, code):
        """★경로형이 못 하던 것★ 슬래시 심볼도 200 으로 도달해야 한다."""
        r = auth_client.get(
            f"/api/paper-trading/chart?code={quote(code, safe='')}&days=30&market=spot")
        assert r.status_code == 200, f"{code} -> {r.status_code}"
        assert r.json()["code"] == code

    def test_legacy_path_form_still_works(self, auth_client, stub_ohlcv):
        """구형 경로형도 하위호환으로 살아 있어야 한다(슬래시 없는 심볼)."""
        r = auth_client.get("/api/paper-trading/chart/005930?days=30")
        assert r.status_code == 200
        assert "제공하지 않습니다" not in r.json().get("reason", "")


class TestSlashSymbolsReachEndpoints:
    """슬래시가 든 심볼이 시세·호가에 도달하는가.

    ★무엇이 문제였나★ 글로벌 현물·선물 심볼에는 슬래시가 있다(BTC/USDT,
    BTC/USDT:USDT). 심볼을 **경로**에 넣으면 `%2F` 로 인코딩해도 라우팅 전에
    풀려 **404** — 엔드포인트에 도달조차 못 한다. 그래서 데스크톱 매매 패널에서
    현물·선물 종목을 고르면 시세·호가가 통째로 404 였고, 화면에는
    "시세를 불러오지 못했습니다" 만 떴다. 실데이터가 없어서가 아니라
    **요청이 서버에 닿지도 못해서** 생긴 빈 화면이었다.
    """

    SLASH_SYMBOLS = [("spot", "BTC/USDT"), ("futures", "BTC/USDT:USDT")]

    @pytest.mark.parametrize("ep", ["quote", "orderbook"])
    @pytest.mark.parametrize("mk,code", SLASH_SYMBOLS)
    def test_query_form_reaches(self, auth_client, any_market_snapshot, ep, mk, code):
        r = auth_client.get(
            f"/api/paper-trading/{ep}?code={quote(code, safe='')}&market={mk}")
        assert r.status_code == 200, f"{ep} {code} -> {r.status_code}"
        assert r.json()["code"] == code

    @pytest.mark.parametrize("ep", ["quote", "orderbook"])
    @pytest.mark.parametrize("mk,code", SLASH_SYMBOLS)
    def test_path_form_still_cannot(self, auth_client, any_market_snapshot, ep, mk, code):
        """★사실 고정★ 경로형은 구조적으로 못 담는다 — 되살아났다고 착각하지 말 것.

        이 테스트가 깨지면 라우팅 동작이 바뀐 것이니, 그때 경로형을 정본으로
        되돌릴지 다시 판단하면 된다. 지금은 쿼리형이 정본이다.
        """
        r = auth_client.get(
            f"/api/paper-trading/{ep}/{quote(code, safe='')}?market={mk}")
        assert r.status_code == 404, f"{ep} {code} -> {r.status_code}"

    @pytest.mark.parametrize("ep", ["quote", "orderbook"])
    @pytest.mark.parametrize("mk,code", [("kr_stock", "005930"), ("crypto", "KRW-BTC")])
    def test_path_form_kept_for_old_clients(self, auth_client, any_market_snapshot, ep, mk, code):
        """이미 배포된 구버전 클라이언트가 쓰는 경로형은 살아 있어야 한다."""
        r = auth_client.get(f"/api/paper-trading/{ep}/{code}?market={mk}")
        assert r.status_code == 200, f"{ep} {code} -> {r.status_code}"
