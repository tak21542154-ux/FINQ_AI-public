"""선물 ⟪쓰기⟫ 네 라우트가 «흉내 성공» 을 내지 않는다 는 계약 (2026-10-15)

★왜 이 파일이 있는가 — 2026-10-15 에 소스로 셌다(추측 0건)★
`app/api/routes/futures.py` 의 `_get_adapter` 는 `CCXTAdapter(exchange_id=exchange)` 를
**키 없이** 만든다 ⇒ `_mock` 이 **언제나 True** 라 어댑터의 ⟪쓰기⟫ 넷이
**아무것도 하지 않고 성공 모양**을 돌려준다 ::
  · `create_order()`   → `{"id":"mock-order-001","status":"open","mock":True}`
  · `set_leverage()`   → `{"symbol":…,"leverage":…,"mock":True}`
  · `close_position()` → `{"symbol":…,"status":"closed","mock":True}`
  · `cancel_order()`   → `{"id":…,"status":"canceled","mock":True}`
종전 네 라우트는 그것을 **그대로 200** 으로 실었고, 웹 선물 화면은 `res.ok` 와
`data.order?.id` 만 읽어 ★「✅ 롱 주문 완료 (mock-order-001)」★ 이라고 적었다
(`mock: True` 는 ★0글자★ 읽는다). 거래소에 걸리지도 않은 주문을 ⟪걸렸다⟫ 고
읽으면 그 자리에서 한 번 더 내거나, 없는 포지션을 믿고 다음 결정을 한다(§178).

★이 시험은 ⟪진짜 어댑터⟫ 를 지난다★ `_get_adapter` 를 가로채지 않는다 —
그래서 어댑터가 `mock` 칸을 떼기 시작하는 날(라우트의 잣대가 조용히 무력해지는 날)
이 시험이 빨강이 된다.

★선물 주문을 ⟪여는⟫ 회차가 아니다 — ⟪닫는⟫ 회차다★ 실자금을 내보낼 것인가는
⟪소유자 판단⟫ 이다. 이 파일은 그 판단과 무관하게 ★가짜 성공만★ 잠근다.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.api.deps import get_current_user
from app.api.routes.futures import (
    CANCEL_UNAVAILABLE_REASON,
    CLOSE_UNAVAILABLE_REASON,
    LEVERAGE_UNAVAILABLE_REASON,
    ORDER_UNAVAILABLE_REASON,
    reject_mock_write,
)
from fastapi import HTTPException


@pytest.fixture
def client():
    """futures 라우터 포함 앱 — 인증은 통과시키고 ⟪어댑터⟫ 는 진짜를 쓴다."""
    from main import app

    app.dependency_overrides[get_current_user] = lambda: object()
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_current_user, None)


ORDER_BODY = {
    "exchange": "bybit",
    "symbol": "BTC/USDT:USDT",
    "side": "buy",
    "amount": 0.01,
    "price": 81000.0,
    "order_type": "limit",
    "leverage": 10,
}


# ── 잣대 한 벌 ────────────────────────────────────────────────────────────────

class TestRejectMockWrite:

    def test_흉내_성공이면_503_과_사유를_낸다(self):
        with pytest.raises(HTTPException) as got:
            reject_mock_write({"id": "mock-order-001", "status": "open", "mock": True})
        assert got.value.status_code == 503
        assert got.value.detail == ORDER_UNAVAILABLE_REASON

    def test_진짜_거래소_응답은_통과한다(self):
        """★실주문 경로를 한 줄도 막지 않는다★ ccxt 통일 주문 dict 에 `mock` 칸은
        ⟪없다⟫ — 우리가 흉내 갈래에만 붙인 칸이다."""
        assert reject_mock_write({"id": "77231", "status": "open", "filled": 0.0}) is None
        assert reject_mock_write({"id": "77231", "info": {"mock": True}}) is None

    def test_mock_이_참이_아니면_통과한다(self):
        """`mock: False`·`mock: "no"` 를 ⟪흉내⟫ 로 읽지 않는다(`is True` 로 본다)."""
        assert reject_mock_write({"id": "1", "mock": False}) is None
        assert reject_mock_write({"id": "1", "mock": "no"}) is None

    def test_dict_이_아닌_응답은_통과한다(self):
        assert reject_mock_write(None) is None
        assert reject_mock_write([{"mock": True}]) is None

    def test_사유는_넷이_서로_다르다(self):
        """★누른 버튼의 말로 답한다★ 데스크톱은 ⟪레버리지⟫ 버튼에서 이 라우트를
        부른다(`coinmarket.ts setFuturesLeverage` → `CoinOrderPanel` 토스트) —
        거기에 「선물 주문을 낼 수 없습니다」 가 뜨면 ⟪누른 것과 다른 말⟫ 이 된다."""
        four = [ORDER_UNAVAILABLE_REASON, LEVERAGE_UNAVAILABLE_REASON,
                CLOSE_UNAVAILABLE_REASON, CANCEL_UNAVAILABLE_REASON]
        assert len(set(four)) == 4
        for reason in four:
            assert "API 키가 없어" in reason
            assert "mock" not in reason.lower()
        assert "레버리지" in LEVERAGE_UNAVAILABLE_REASON
        assert "청산" in CLOSE_UNAVAILABLE_REASON
        assert "취소" in CANCEL_UNAVAILABLE_REASON

    def test_사유를_주면_그_사유로_낸다(self):
        with pytest.raises(HTTPException) as got:
            reject_mock_write({"mock": True}, LEVERAGE_UNAVAILABLE_REASON)
        assert got.value.detail == LEVERAGE_UNAVAILABLE_REASON


# ── 주문: 「✅ 롱 주문 완료 (mock-order-001)」 가 고객 쪽으로 가지 않는다 ──────

class TestOrderHonesty:

    def test_키가_없으면_주문이_성공하지_않는다(self, client):
        resp = client.post("/api/futures/order", json=ORDER_BODY)
        assert resp.status_code == 503
        assert resp.json()["detail"] == ORDER_UNAVAILABLE_REASON

    def test_흉내_주문번호가_응답_어디에도_없다(self, client):
        """★이것이 이 파일의 핵심이다★ 화면은 `data.order?.id` 를 그대로 적는다 —
        그 글자가 응답 본문에 ★0건★ 이어야 한다."""
        body = client.post("/api/futures/order", json=ORDER_BODY).text
        assert "mock-order-001" not in body
        assert "mock" not in body.lower()

    def test_사유에_영문_문장이_없다(self, client):
        """고객이 읽는 글자다 — 운영에서 그대로 가던 영문
        「Not authenticated」 같은 말을 새로 만들지 않는다."""
        detail = client.post("/api/futures/order", json=ORDER_BODY).json()["detail"]
        assert "mock" not in detail.lower()
        assert "authenticated" not in detail.lower()
        assert detail == ORDER_UNAVAILABLE_REASON

    @pytest.mark.parametrize("exchange", ["tapbit", "bybit", "binance", "okx"])
    def test_네_거래소_전부_같다(self, client, exchange):
        """키는 ⟪어느 거래소에도⟫ 없다 — 한 탭만 정직하면 안 된다."""
        resp = client.post("/api/futures/order", json={**ORDER_BODY, "exchange": exchange})
        assert resp.status_code == 503

    @pytest.mark.parametrize("side", ["buy", "sell"])
    def test_롱_숏_둘_다_같다(self, client, side):
        resp = client.post("/api/futures/order", json={**ORDER_BODY, "side": side})
        assert resp.status_code == 503


# ── 나머지 세 ⟪쓰기⟫ 도 같은 문으로 닫힌다 ──────────────────────────────────

class TestOtherWritesHonesty:

    def test_레버리지_변경이_성공하지_않는다(self, client):
        """★청산가를 바꾸는 수다★ 바뀐 줄 알고 들어가면 그 거리가 틀린다."""
        resp = client.post("/api/futures/leverage",
                           json={"exchange": "bybit", "symbol": "BTC/USDT:USDT", "leverage": 20})
        assert resp.status_code == 503
        assert resp.json()["detail"] == LEVERAGE_UNAVAILABLE_REASON

    def test_레버리지_범위_검사는_그대로다(self, client):
        """종전 400(범위)을 503 이 삼키지 않는다 — 잣대는 어댑터 뒤에 있다."""
        resp = client.post("/api/futures/leverage",
                           json={"exchange": "bybit", "symbol": "BTC/USDT:USDT", "leverage": 999})
        assert resp.status_code == 400

    def test_포지션_청산이_성공하지_않는다(self, client):
        """★가장 비싼 거짓말이다★ 청산됐다고 적으면 고객은 그 포지션을 ⟪없는 것⟫
        으로 두고 다음 결정을 한다."""
        resp = client.delete(
            "/api/futures/position/BTC%2FUSDT%3AUSDT?exchange=bybit&side=long")
        assert resp.status_code == 503
        assert resp.json()["detail"] == CLOSE_UNAVAILABLE_REASON
        assert "closed" not in resp.text

    def test_주문_취소가_성공하지_않는다(self, client):
        """취소됐다고 적으면 거래소에 걸린 주문이 ⟪없는 것⟫ 으로 읽힌다."""
        resp = client.request("DELETE", "/api/futures/order",
                              json={"exchange": "bybit", "order_id": "77231",
                                    "symbol": "BTC/USDT:USDT"})
        assert resp.status_code == 503
        assert resp.json()["detail"] == CANCEL_UNAVAILABLE_REASON
        assert "canceled" not in resp.text

    def test_취소의_필수값_검사는_그대로다(self, client):
        resp = client.request("DELETE", "/api/futures/order",
                              json={"exchange": "bybit", "order_id": "", "symbol": ""})
        assert resp.status_code == 400


# ── 읽기 둘은 한 글자도 안 바뀌었다 ─────────────────────────────────────────

class TestReadsUnchanged:

    def test_잔고_포지션은_종전처럼_200_과_사유다(self, client):
        """`9768c48a8` 이 세운 규약(`source:"none"`·`available:False`)을 이 회차가
        깨지 않았다 — ⟪읽기⟫ 는 200 으로 사유를 내고, ⟪쓰기⟫ 만 503 이다."""
        bal = client.get("/api/futures/balance?exchange=bybit")
        pos = client.get("/api/futures/positions?exchange=bybit")
        assert bal.status_code == 200 and bal.json()["available"] is False
        assert pos.status_code == 200 and pos.json()["available"] is False
