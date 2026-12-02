"""보유 코인 — 키가 없을 때 코드에 박힌 가짜 보유를 내지 않는다 (§178).

배경(2026-08-27):
  `GET /api/crypto/portfolio/holdings` 는 거래소 API 키가 없으면
  `# API KEY 미등록 → mock 데이터` 라는 주석과 함께
  BTC 0.031개(평단 91,000,000 · 현재가 93,500,000 · +77,500원) ·
  ETH 0.4개(+40,000원) 를 돌려줬다. **조회된 적 없는 코드 상수**다.
  이 응답은 어드민 코인 화면(`useCoinPortfolio`)의 '보유 코인' 카드로 그대로
  그려져서, 상담원이 보유가 없는 고객에게 있지도 않은 보유를 안내하게 된다.

  같은 상황에서 코인 잔고(`/api/crypto/balance`)는 이미 `linked=False` + 사유를
  말하고, 주문(`POST /api/crypto/order`)은 "API KEY 미등록" 으로 거절한다.

여기서 고정하는 계약(잔고와 같은 모양):
  · 키가 없으면 `linked=False` + 비어 있지 않은 `reason` + **빈 목록**
  · 조회 실패는 빈 목록으로 삼키지 않고 사유를 남긴다
  · 키가 있고 정상 조회면 `linked=True` + `reason` 은 None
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


def _holdings(client, headers, exchange=None):
    url = "/api/crypto/portfolio/holdings" + (f"?exchange={exchange}" if exchange else "")
    resp = client.get(url, headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


class TestUnlinkedHoldingsHaveNoFakeCoins:

    def test_미등록이면_보유목록이_비어있다(self, client, auth_headers):
        """★없는 보유를 만들어내지 않는다★"""
        with patch("app.api.routes.coin_portfolio._get_cred", return_value=None):
            data = _holdings(client, auth_headers)
        assert data["holdings"] == [], "키가 없는데 보유가 나왔다"

    def test_예전_mock_숫자가_응답_어디에도_없다(self, client, auth_headers):
        with patch("app.api.routes.coin_portfolio._get_cred", return_value=None):
            raw = str(_holdings(client, auth_headers))
        for ghost in ("0.031", "91000000", "2898500", "77500", "4100000"):
            assert ghost not in raw, f"제거된 mock 상수가 아직 나온다: {ghost}"

    def test_미등록이면_linked_가_False다(self, client, auth_headers):
        with patch("app.api.routes.coin_portfolio._get_cred", return_value=None):
            data = _holdings(client, auth_headers)
        assert data["linked"] is False

    def test_미등록이면_사유가_비어있지_않다(self, client, auth_headers):
        with patch("app.api.routes.coin_portfolio._get_cred", return_value=None):
            data = _holdings(client, auth_headers)
        assert (data.get("reason") or "").strip(), "빈 상태에 사유가 없다(§178)"

    def test_사유가_거래소_이름과_할_일을_말한다(self, client, auth_headers):
        with patch("app.api.routes.coin_portfolio._get_cred", return_value=None):
            data = _holdings(client, auth_headers, exchange="bithumb")
        assert "빗썸" in data["reason"], data["reason"]
        assert "연결" in data["reason"] and "등록" in data["reason"], data["reason"]

    def test_모르는_거래소코드는_코드_그대로_나온다(self, client, auth_headers):
        """★지어내지 않는다★ 레지스트리에 없는 코드에 한글 이름을 붙이지 않는다."""
        with patch("app.api.routes.coin_portfolio._get_cred", return_value=None):
            data = _holdings(client, auth_headers, exchange="zzz_unknown")
        assert "zzz_unknown" in data["reason"], data["reason"]


class _Cred:
    access_key_enc = "x"
    secret_key_enc = "y"


class _Bal:
    def __init__(self, currency, balance, avg=0.0):
        self.currency = currency
        self.balance = balance
        self.avg_buy_price = avg


class TestLinkedHoldings:

    def test_연결돼_있으면_linked_True_이고_사유가_없다(self, client, auth_headers):
        adapter = AsyncMock()
        adapter.get_balance = AsyncMock(return_value=[
            _Bal("KRW", 1_000_000.0),
            _Bal("BTC", 0.5, 90_000_000.0),
        ])

        with patch("app.api.routes.coin_portfolio._get_cred", return_value=_Cred()), \
             patch("app.models.exchange_credential.ExchangeCredential.decrypt", return_value="k"), \
             patch("app.adapters.crypto_factory.get_crypto_exchange", return_value=adapter), \
             patch("app.api.routes.coin_portfolio._fetch_prices",
                   AsyncMock(return_value={"BTC": 100_000_000.0})):
            data = _holdings(client, auth_headers)

        assert data["linked"] is True
        assert data.get("reason") is None
        assert [h["symbol"] for h in data["holdings"]] == ["BTC"]
        assert data["holdings"][0]["eval_krw"] == pytest.approx(50_000_000.0)

    def test_조회_실패는_빈_목록으로_삼키지_않는다(self, client, auth_headers):
        adapter = AsyncMock()
        adapter.get_balance = AsyncMock(side_effect=RuntimeError("거래소 응답 없음"))

        with patch("app.api.routes.coin_portfolio._get_cred", return_value=_Cred()), \
             patch("app.models.exchange_credential.ExchangeCredential.decrypt", return_value="k"), \
             patch("app.adapters.crypto_factory.get_crypto_exchange", return_value=adapter):
            data = _holdings(client, auth_headers)

        assert data["holdings"] == []
        assert (data.get("reason") or "").strip(), "실패를 '보유 없음' 으로 삼켰다"
