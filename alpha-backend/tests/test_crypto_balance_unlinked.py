"""코인 잔고 — 거래소 API 키가 없을 때 '0원' 이 아니라 사유를 낸다 (§178).

배경(실측 2026-08-27):
  거래소 API 키를 등록하지 않은 고객이 모바일 '코인 홈' 을 열면
  `GET /api/crypto/balance` 가 200 + `{total_krw: 0, available_krw: 0, coins: []}`
  를 돌려주고, 화면은 그것을 **정상 조회된 빈 계좌**로 그린다 —
  "총 평가자산 0원 · 가용 0원 · 보유코인 0". 조회 실패가 아니므로 경고도 없다.
  같은 상황에서 `POST /api/crypto/order` 는 이미 "API KEY 미등록" 을 말한다.
  즉 **주문은 사유를 말하는데 잔고는 0원이라고 말했다.**

여기서 고정하는 계약:
  · 키가 없으면 `linked=False` + 비어 있지 않은 `reason`
  · 숫자는 여전히 0/빈 배열 (없는 잔고를 지어내지 않는다)
  · 키가 있으면 `linked=True` + `reason` 은 None (없는 사유를 붙이지 않는다)
"""

import pytest
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient


@pytest.fixture
def client():
    from main import app
    return TestClient(app)


@pytest.fixture
def auth_headers(client):
    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin1234"})
    if resp.status_code == 200:
        return {"Authorization": f"Bearer {resp.json().get('access_token', '')}"}
    return {"Authorization": "Bearer test_token"}


def _balance(client, headers, exchange=None):
    url = "/api/crypto/balance" + (f"?exchange={exchange}" if exchange else "")
    resp = client.get(url, headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


class TestUnlinkedBalanceHasReason:

    def test_미등록이면_linked_가_False다(self, client, auth_headers):
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _balance(client, auth_headers)
        assert data["linked"] is False

    def test_미등록이면_사유가_비어있지_않다(self, client, auth_headers):
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _balance(client, auth_headers)
        assert (data.get("reason") or "").strip(), "빈 상태에 사유가 없다(§178)"

    def test_사유가_거래소_이름을_말한다(self, client, auth_headers):
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _balance(client, auth_headers, exchange="bithumb")
        assert "빗썸" in data["reason"], data["reason"]

    def test_사유가_어디서_연결하는지_말한다(self, client, auth_headers):
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _balance(client, auth_headers)
        assert "연결" in data["reason"] and "등록" in data["reason"], data["reason"]

    def test_미등록이어도_숫자는_지어내지_않는다(self, client, auth_headers):
        """사유를 붙였다고 잔고를 만들어내면 안 된다 — 0/빈 배열 그대로."""
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _balance(client, auth_headers)
        assert data["total_krw"] == 0
        assert data["available_krw"] == 0
        assert data["coins"] == []

    def test_모르는_거래소코드는_코드_그대로_나온다(self, client, auth_headers):
        """★지어내지 않는다★ 레지스트리에 없는 코드에 한글 이름을 붙이지 않는다."""
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None):
            data = _balance(client, auth_headers, exchange="zzz_unknown")
        assert "zzz_unknown" in data["reason"], data["reason"]


class TestLinkedBalanceHasNoReason:

    def test_연결돼_있으면_linked_True_이고_사유가_없다(self, client, auth_headers):
        from app.api.routes.crypto import Balance  # noqa: F401

        class _Cred:
            access_key_enc = "x"
            secret_key_enc = "y"

        class _Bal:
            def __init__(self, currency, balance, locked=0.0, avg=0.0):
                self.currency = currency
                self.balance = balance
                self.locked = locked
                self.avg_buy_price = avg

        adapter = AsyncMock()
        adapter.get_balance = AsyncMock(return_value=[
            _Bal("KRW", 1_000_000.0, 0.0),
            _Bal("BTC", 0.5, 0.0, 90_000_000.0),
        ])
        # 잔고는 이제 **현재가**로 평가된다(조각 ㋔¹² — 매수원가가 아니다).
        # 이 테스트가 보는 것은 `linked`·`reason` 계약이므로, 합계가 그대로이도록
        # 현재가를 매수가와 같게 준다. 평가 기준 자체는
        # `test_crypto_balance_eval_price.py` 가 따로 고정한다.
        class _Tk:
            trade_price = 90_000_000.0
        adapter.get_ticker = AsyncMock(return_value=_Tk())

        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=_Cred()), \
             patch("app.models.exchange_credential.ExchangeCredential.decrypt", return_value="k"), \
             patch("app.adapters.crypto_factory.get_crypto_exchange", return_value=adapter):
            data = _balance(client, auth_headers)

        assert data["linked"] is True
        assert data.get("reason") is None
        assert data["total_krw"] == pytest.approx(1_000_000.0 + 45_000_000.0)
        assert [c["symbol"] for c in data["coins"]] == ["BTC"]
