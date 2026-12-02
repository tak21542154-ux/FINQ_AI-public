"""
코인 자동매매 API 라우터 테스트 (test_crypto_api.py)

테스트 항목:
1. GET /api/crypto/markets — 지원 코인 목록
2. GET /api/crypto/ticker/{market} — 단일 코인 시세 (Mock 폴백)
3. GET /api/crypto/tickers — 주요 코인 시세 목록
4. GET /api/crypto/orderbook/{symbol} — 호가창 (Mock 폴백)
5. GET /api/crypto/balance — 잔고 조회 (API KEY 미등록 → Mock)
6. GET /api/crypto/strategies — 코인 전략 목록
7. POST /api/crypto/exchange-key — API KEY 저장
8. GET /api/crypto/exchange-key — API KEY 목록 조회
"""

import pytest
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi.testclient import TestClient


# ── 공통 픽스처 ────────────────────────────────────────────────────────────────

@pytest.fixture
def client():
    from main import app
    return TestClient(app)


@pytest.fixture
def auth_headers(client):
    """테스트용 JWT 토큰 획득"""
    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin1234"})
    if resp.status_code == 200:
        token = resp.json().get("access_token", "")
        return {"Authorization": f"Bearer {token}"}
    return {"Authorization": "Bearer test_token"}


# ══════════════════════════════════════════════════════════════════════════════
# 1. GET /api/crypto/markets — 지원 코인 목록 (인증 불필요)
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoMarkets:

    def test_markets_returns_200(self, client):
        """코인 목록 API 상태코드 200"""
        resp = client.get("/api/crypto/markets")
        assert resp.status_code == 200

    def test_markets_has_exchanges(self, client):
        """exchanges 키 포함"""
        resp = client.get("/api/crypto/markets")
        data = resp.json()
        assert "exchanges" in data

    def test_markets_exchanges_include_upbit(self, client):
        """upbit 거래소 포함"""
        resp = client.get("/api/crypto/markets")
        assert "upbit" in resp.json()["exchanges"]

    def test_markets_has_coins(self, client):
        """coins 목록 키 포함"""
        resp = client.get("/api/crypto/markets")
        assert "coins" in resp.json()

    def test_markets_coins_not_empty(self, client):
        """coins 목록 비어있지 않음"""
        resp = client.get("/api/crypto/markets")
        assert len(resp.json()["coins"]) > 0

    def test_markets_coin_has_symbol(self, client):
        """coin 항목에 symbol 필드 존재"""
        resp = client.get("/api/crypto/markets")
        first = resp.json()["coins"][0]
        assert "symbol" in first

    def test_markets_coin_has_market(self, client):
        """coin 항목에 market 필드 존재"""
        resp = client.get("/api/crypto/markets")
        first = resp.json()["coins"][0]
        assert "market" in first


# ══════════════════════════════════════════════════════════════════════════════
# 2. GET /api/crypto/ticker/{market} — 단일 코인 시세
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoTicker:
    # 2026-07 프로덕션 변경: 업비트 공개 API 실패 시 '가짜 가격 반환 금지 — 정직하게 503'
    # (crypto.py get_ticker). mock_fetch=[] 는 업비트 조회 실패를 의미하므로 이제
    # 200+mock 가격이 아니라 503 을 반환한다. 시세가 실제로 오는 경로는 실네트워크라
    # 여기선 정직한 실패(503) 계약만 검증한다.

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_ticker_btc_returns_503_when_upstream_empty(self, mock_fetch, client):
        """업비트 조회 실패 시 가짜값 없이 503 (정직한 실패)"""
        mock_fetch.return_value = []
        resp = client.get("/api/crypto/ticker/BTC")
        assert resp.status_code == 503

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_ticker_no_mock_fallback(self, mock_fetch, client):
        """외부 API 실패 시 Mock 가격을 만들지 않는다(가짜 데이터 금지)"""
        mock_fetch.return_value = []
        resp = client.get("/api/crypto/ticker/BTC")
        # 가짜 price 를 담은 200 이 아니라 503 error detail 이어야 한다
        assert resp.status_code == 503
        assert "price" not in resp.json()

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_ticker_symbol_field(self, mock_fetch, client):
        """업비트 데이터가 있으면 symbol 정규화 후 반환"""
        mock_fetch.return_value = [{
            "market": "KRW-ETH", "trade_price": 4000000,
            "signed_change_rate": 0.01, "acc_trade_price_24h": 1000,
        }]
        resp = client.get("/api/crypto/ticker/ETH")
        data = resp.json()
        assert "symbol" in data
        assert data["symbol"] == "ETH"

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_ticker_change24h_field(self, mock_fetch, client):
        """응답에 change24h 필드 포함"""
        mock_fetch.return_value = [{
            "market": "KRW-XRP", "trade_price": 800,
            "signed_change_rate": 0.02, "acc_trade_price_24h": 1000,
        }]
        resp = client.get("/api/crypto/ticker/XRP")
        assert "change24h" in resp.json()

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_ticker_krw_prefix_stripped(self, mock_fetch, client):
        """KRW- 접두사 제거 후 symbol 정규화"""
        mock_fetch.return_value = [{
            "market": "KRW-BTC", "trade_price": 85000000,
            "signed_change_rate": 0.0, "acc_trade_price_24h": 1000,
        }]
        resp = client.get("/api/crypto/ticker/KRW-BTC")
        data = resp.json()
        assert data["symbol"] == "BTC"


# ══════════════════════════════════════════════════════════════════════════════
# 3. GET /api/crypto/tickers — 주요 코인 시세 목록
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoTickers:

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_tickers_returns_200(self, mock_fetch, client):
        """시세 목록 200"""
        mock_fetch.return_value = []
        resp = client.get("/api/crypto/tickers")
        assert resp.status_code == 200

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_tickers_is_list(self, mock_fetch, client):
        """응답이 리스트"""
        mock_fetch.return_value = []
        resp = client.get("/api/crypto/tickers")
        assert isinstance(resp.json(), list)

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_tickers_maps_upstream_symbols(self, mock_fetch, client):
        """업비트 데이터를 그대로 매핑(가짜 폴백 없음) — BTC 반환.

        2026-07 변경: 업스트림 실패 시 '가짜 코인 시세 목록 반환 금지 — 빈 리스트'.
        따라서 데이터가 있을 때 정상 매핑되는지로 검증한다.
        """
        mock_fetch.return_value = [{
            "market": "KRW-BTC", "trade_price": 85000000,
            "signed_change_rate": 0.0, "acc_trade_price_24h": 1000,
        }]
        resp = client.get("/api/crypto/tickers")
        symbols = [item["symbol"] for item in resp.json()]
        assert "BTC" in symbols

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_tickers_asks_the_same_table_markets_advertises(self, mock_fetch, client):
        """★목록 시세와 코인 목록이 «같은 표»를 읽는가★

        예전에는 이 라우트가 8종(BTC·ETH·XRP·SOL·DOGE·ADA·AVAX·DOT)을 코드에
        박아 두고 있었는데 `/api/crypto/markets` 는 `COIN_META` 14종을 내보냈다.
        그래서 고객은 폴리곤·체인링크·트론·코스모스·비트코인캐시·이더리움클래식을
        **고를 수는 있으면서 시세는 한 번도 볼 수 없었다.** 표 하나를 두 곳이 다르게
        읽던 자리다 — 다시 갈리면 여기서 깨진다.
        """
        mock_fetch.return_value = []
        client.get("/api/crypto/tickers")
        asked = list(mock_fetch.call_args[0][0])
        advertised = [c["symbol"] for c in client.get("/api/crypto/markets").json()["coins"]]
        assert asked == advertised

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_tickers_keeps_the_old_eight_first(self, mock_fetch, client):
        """★앞 여덟은 예전 그 여덟이다★

        PC 주식 화면은 이 바를 AI 포착종목과 반씩 나눠 쓰므로 `limit={8}` 로
        종전 밀도를 지킨다(`TradingScreen.tsx`). 순서가 흔들리면 그 화면에서
        **다른 여덟이 보인다** — 고객이 보던 종목이 조용히 바뀌는 것이다.
        """
        mock_fetch.return_value = []
        client.get("/api/crypto/tickers")
        asked = list(mock_fetch.call_args[0][0])
        assert asked[:8] == ["BTC", "ETH", "XRP", "SOL", "DOGE", "ADA", "AVAX", "DOT"]

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_tickers_each_has_price(self, mock_fetch, client):
        """각 항목에 price 필드 존재"""
        mock_fetch.return_value = []
        items = client.get("/api/crypto/tickers").json()
        for item in items:
            assert "price" in item
            assert item["price"] >= 0


# ══════════════════════════════════════════════════════════════════════════════
# 3-b. GET /api/crypto/tickers?exchange= — 목록 시세가 «그 거래소» 것인가
#
# 예전에는 이 목록이 **업비트 직결 한 갈래**뿐이라, 빗썸·코인원 계좌로 접속한
# 고객도 업비트 가격을 자기 거래소 시세로 믿고 봤다. 같은 화면의 단일 시세
# (`/ticker/{market}`)·호가·차트는 이미 `exchange` 를 갈라 읽고 있었으므로,
# 한 화면 안에서 위쪽 바와 아래쪽 호가가 **서로 다른 거래소**를 말했다.
# ══════════════════════════════════════════════════════════════════════════════

class TestTickersFollowsExchange:

    @staticmethod
    def _patch_adapter(monkeypatch, by_symbol):
        """`get_crypto_exchange` 를 가짜로 바꾼다. 종목별로 다른 답을 준다."""
        import app.adapters.crypto_factory as factory
        from app.adapters.crypto_base import CryptoExchangeAdapter

        class _FakeAdapter:
            # ★기본 구현을 그대로 쓴다★ 라우트는 이제 `get_tickers` 한 번을 부른다.
            # 묶어 받는 공개 API 가 없는 거래소는 이 기본 구현이 종목별로 부르므로,
            # 아래 테스트들이 그 갈래(종목별 실패 허용)를 그대로 지킨다.
            get_tickers = CryptoExchangeAdapter.get_tickers

            async def get_ticker(self, market):
                v = by_symbol.get(market.replace("KRW-", ""))
                if isinstance(v, BaseException):
                    raise v
                return v

            async def disconnect(self):
                return None

        monkeypatch.setattr(factory, "get_crypto_exchange", lambda *a, **kw: _FakeAdapter())

    @staticmethod
    def _ticker(price):
        return MagicMock(trade_price=price, change_rate=0.01, acc_trade_price_24h=1234.0)

    @pytest.mark.parametrize("exchange", ["bithumb", "coinone"])
    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_uses_that_exchange_not_upbit(self, mock_upbit, client, monkeypatch, exchange):
        """★핵심★ 빗썸·코인원을 말하면 업비트 갈래를 아예 타지 않는다."""
        mock_upbit.return_value = [{
            "market": "KRW-BTC", "trade_price": 999_999_999,
            "signed_change_rate": 0.0, "acc_trade_price_24h": 1,
        }]
        self._patch_adapter(monkeypatch, {"BTC": self._ticker(105_000_000.0)})
        items = client.get(f"/api/crypto/tickers?exchange={exchange}").json()
        assert mock_upbit.await_count == 0          # 업비트에 묻지 않았다
        prices = {i["symbol"]: i["price"] for i in items}
        assert prices["BTC"] == 105_000_000.0       # 그 거래소 값이다

    @pytest.mark.parametrize("exchange", ["bithumb", "coinone"])
    def test_zero_price_row_is_dropped_not_sold_as_zero(self, client, monkeypatch, exchange):
        """★₩0 은 시세가 아니다★ 그 거래소에 없는 종목은 목록에서 빠진다."""
        self._patch_adapter(monkeypatch, {
            "BTC": self._ticker(105_000_000.0),
            "ETH": self._ticker(0),
            "XRP": self._ticker(None),
            "SOL": self._ticker(-1.0),
        })
        items = client.get(f"/api/crypto/tickers?exchange={exchange}").json()
        symbols = [i["symbol"] for i in items]
        assert symbols == ["BTC"]
        assert all(i["price"] > 0 for i in items)

    def test_one_failed_symbol_does_not_kill_the_list(self, client, monkeypatch):
        """한 종목이 터져도 나머지는 그대로 나간다 — 바가 통째로 비지 않는다."""
        self._patch_adapter(monkeypatch, {
            "BTC": self._ticker(105_000_000.0),
            "ETH": RuntimeError("boom"),
            "XRP": self._ticker(3_000.0),
        })
        symbols = [i["symbol"] for i in client.get("/api/crypto/tickers?exchange=bithumb").json()]
        assert symbols == ["BTC", "XRP"]

    def test_거래소를_한_번만_두드린다(self, client, monkeypatch):
        """★8요청 → 1요청★ 이 바는 5초마다 돈다.

        2026-09-11 실측(빗썸 공개 API) — 8종을 종목별로 부르면 8요청·1.25초,
        전체 조회 한 번이면 1요청·0.21초. 고객 한 명이 1분에 96번 두드리던
        것을 12번으로 줄인다. 종목이 늘어도 요청 수는 그대로다.
        """
        import app.adapters.crypto_factory as factory
        calls = []

        class _BulkAdapter:
            async def get_tickers(self, markets):
                calls.append(list(markets))
                return {m: self._t() for m in markets}

            @staticmethod
            def _t():
                return MagicMock(trade_price=100.0, change_rate=0.0,
                                 acc_trade_price_24h=1.0)

            async def disconnect(self):
                return None

        monkeypatch.setattr(factory, "get_crypto_exchange", lambda *a, **kw: _BulkAdapter())
        items = client.get("/api/crypto/tickers?exchange=bithumb").json()
        assert len(calls) == 1                       # 한 번만 물었다
        assert len(calls[0]) == len(items)           # 물은 종목 수 = 받은 줄 수

    def test_목록_조회가_통째로_터져도_500_이_아니다(self, client, monkeypatch):
        """빈 목록을 200 으로 준다 — 화면이 «못 받았다»고 말할 수 있게(§178)."""
        import app.adapters.crypto_factory as factory

        class _BoomAdapter:
            async def get_tickers(self, markets):
                raise RuntimeError("boom")

            async def disconnect(self):
                return None

        monkeypatch.setattr(factory, "get_crypto_exchange", lambda *a, **kw: _BoomAdapter())
        resp = client.get("/api/crypto/tickers?exchange=coinone")
        assert resp.status_code == 200
        assert resp.json() == []

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_default_is_still_upbit(self, mock_upbit, client):
        """★종전 호출부는 안 바뀐다★ 거래소를 안 말하면 예전 그대로 업비트다."""
        mock_upbit.return_value = [{
            "market": "KRW-BTC", "trade_price": 85_000_000,
            "signed_change_rate": 0.0, "acc_trade_price_24h": 1000,
        }]
        resp = client.get("/api/crypto/tickers")
        assert resp.status_code == 200
        assert mock_upbit.await_count == 1
        assert [i["symbol"] for i in resp.json()] == ["BTC"]

    @patch("app.api.routes.crypto._fetch_upbit_tickers", new_callable=AsyncMock)
    def test_unknown_exchange_falls_back_to_upbit(self, mock_upbit, client):
        """모르는 거래소 이름은 지어내지 않고 종전 갈래(업비트)로 둔다."""
        mock_upbit.return_value = []
        assert client.get("/api/crypto/tickers?exchange=nosuch").status_code == 200
        assert mock_upbit.await_count == 1


# ══════════════════════════════════════════════════════════════════════════════
# 4. GET /api/crypto/balance — 잔고 (API KEY 미등록 → Mock)
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoBalance:

    def test_balance_requires_auth(self, client):
        """인증 없으면 401 또는 403"""
        resp = client.get("/api/crypto/balance")
        assert resp.status_code in (401, 403)

    def test_balance_returns_total_krw_field(self, client, auth_headers):
        """API KEY 미등록 시 total_krw 필드 존재 + 빈 상태(0) 허용.

        §178: 실데이터가 없으면 가짜 잔고를 만들지 않고 0/빈 상태로 응답한다.
        (과거엔 Mock 양수 잔고를 기대했으나 이는 §178 위반 — 빈 상태가 정상.)
        """
        resp = client.get("/api/crypto/balance", headers=auth_headers)
        if resp.status_code == 200:
            data = resp.json()
            assert "total_krw" in data
            assert data["total_krw"] >= 0

    def test_balance_mock_has_coins(self, client, auth_headers):
        """API KEY 미등록 시 coins Mock 반환"""
        resp = client.get("/api/crypto/balance", headers=auth_headers)
        if resp.status_code == 200:
            data = resp.json()
            assert "coins" in data
            assert isinstance(data["coins"], list)


# ══════════════════════════════════════════════════════════════════════════════
# 5. GET /api/crypto/strategies — 코인 전략 목록
# ══════════════════════════════════════════════════════════════════════════════

class TestCryptoStrategies:

    def test_strategies_requires_auth(self, client):
        """인증 없으면 401/403"""
        resp = client.get("/api/crypto/strategies")
        assert resp.status_code in (401, 403)

    def test_strategies_returns_list(self, client, auth_headers):
        """인증 시 전략 목록 반환 — {ok, strategies, total} 구조"""
        resp = client.get("/api/crypto/strategies", headers=auth_headers)
        if resp.status_code == 200:
            data = resp.json()
            # API 응답: {"ok": true, "strategies": [...], "total": N}
            assert "strategies" in data
            assert isinstance(data["strategies"], list)

    def test_strategies_has_total(self, client, auth_headers):
        """strategies 응답에 total 필드 포함"""
        resp = client.get("/api/crypto/strategies", headers=auth_headers)
        if resp.status_code == 200:
            assert "total" in resp.json()


# ══════════════════════════════════════════════════════════════════════════════
# 6. GET /api/crypto/orderbook/{symbol} — 503 의 detail 이 진짜 사유인가
#
# 이 detail 은 **고객 화면의 둘째 줄**이다(데스크톱 `orderbookFailText.ts` `no_source`).
# 예전에는 "코인 호가 연결 안 됨 (업비트)" 한 마디라 바로 위 제목과 같은 말이었다.
# 여기서 못 박는 것: ① 사유가 붙는다 ② 지어내지 않는다 ③ 예외 메시지 본문(URL 등)을
# 고객에게 흘리지 않는다 ④ 빈 호가를 200 으로 돌려주지 않는다.
# ══════════════════════════════════════════════════════════════════════════════

class TestOrderbookFailureReason:

    @staticmethod
    def _patch_upbit(monkeypatch, *, response=None, exc=None):
        """crypto 라우트가 쓰는 httpx.AsyncClient 를 통째로 가짜로 바꾼다."""
        import app.api.routes.crypto as crypto_mod

        class _FakeClient:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *a):
                return False

            async def get(self, url, *a, **kw):
                if exc is not None:
                    raise exc
                return response

        monkeypatch.setattr(crypto_mod.httpx, "AsyncClient", lambda *a, **kw: _FakeClient())

    def test_rate_limited_says_so(self, client, monkeypatch):
        """업비트가 429 면 '요청 수를 제한' 이라고 말한다 — 재시도로 풀린다는 뜻이다."""
        self._patch_upbit(monkeypatch, response=MagicMock(status_code=429))
        resp = client.get("/api/crypto/orderbook/BTC")
        assert resp.status_code == 503
        detail = resp.json()["detail"]
        assert "HTTP 429" in detail
        assert "제한" in detail

    def test_unlisted_symbol_says_so(self, client, monkeypatch):
        """404 는 '이 종목의 호가가 없다' — 기다려도 안 풀리는 갈래다."""
        self._patch_upbit(monkeypatch, response=MagicMock(status_code=404))
        resp = client.get("/api/crypto/orderbook/NOSUCHCOIN")
        assert resp.status_code == 503
        assert "HTTP 404" in resp.json()["detail"]

    def test_timeout_says_so(self, client, monkeypatch):
        """타임아웃은 '제한 시간 안에 응답하지 않았다' — 서버 오류와 구분된다."""
        import httpx as _httpx
        self._patch_upbit(monkeypatch, exc=_httpx.ReadTimeout("timed out"))
        resp = client.get("/api/crypto/orderbook/BTC")
        assert resp.status_code == 503
        assert "제한 시간" in resp.json()["detail"]

    def test_exception_body_is_not_leaked(self, client, monkeypatch):
        """★예외 메시지 본문은 고객 화면에 나가지 않는다★ URL·헤더가 섞여 나갈 수 있다."""
        self._patch_upbit(monkeypatch, exc=RuntimeError("https://api.upbit.com/secret?token=abc"))
        resp = client.get("/api/crypto/orderbook/BTC")
        assert resp.status_code == 503
        detail = resp.json()["detail"]
        assert "token=abc" not in detail
        assert "RuntimeError" in detail

    def test_empty_units_is_503_not_empty_200(self, client, monkeypatch):
        """★예전에는 여기서 빈 호가창을 200 으로 줬다★ 화면이 사유 없이 텅 비었다."""
        res = MagicMock(status_code=200)
        res.json = MagicMock(return_value=[{"orderbook_units": [], "timestamp": 0}])
        self._patch_upbit(monkeypatch, response=res)
        resp = client.get("/api/crypto/orderbook/BTC")
        assert resp.status_code == 503
        assert "빈 채로" in resp.json()["detail"]

    def test_empty_market_list_says_delisted(self, client, monkeypatch):
        """200 + 빈 배열은 '그 종목이 없다' 다 — 빈 호가와 다른 사유다."""
        res = MagicMock(status_code=200)
        res.json = MagicMock(return_value=[])
        self._patch_upbit(monkeypatch, response=res)
        resp = client.get("/api/crypto/orderbook/GONE")
        assert resp.status_code == 503
        assert "KRW-GONE" in resp.json()["detail"]

    def test_success_path_unchanged(self, client, monkeypatch):
        """★정상 호가는 예전과 똑같이 200★ 사유 배선이 성공 경로를 바꾸지 않았다."""
        res = MagicMock(status_code=200)
        res.json = MagicMock(return_value=[{
            "orderbook_units": [{"bid_price": 110_000_000, "bid_size": 0.1,
                                 "ask_price": 110_100_000, "ask_size": 0.2}],
            "timestamp": 1234,
        }])
        self._patch_upbit(monkeypatch, response=res)
        resp = client.get("/api/crypto/orderbook/BTC")
        assert resp.status_code == 200
        data = resp.json()
        assert data["bids"][0]["price"] == 110_000_000
        assert data["asks"][0]["price"] == 110_100_000

    def test_adapter_exchange_label_is_korean(self, client, monkeypatch):
        """빗썸/코인원 갈래도 같은 한 벌을 쓴다 — 라벨은 화면과 같은 한국어."""
        import app.api.routes.crypto as crypto_mod
        resp = client.get("/api/crypto/orderbook/BTC?exchange=bithumb")
        assert resp.status_code in (200, 503)
        if resp.status_code == 503:
            assert "빗썸" in resp.json()["detail"]


# ══════════════════════════════════════════════════════════════════════════════
# 9. GET /api/crypto/ticker/{market}?exchange=bithumb|coinone — ₩0 을 팔지 않는다
#
# 빗썸·코인원 갈래는 어댑터 공개 API 를 쓴다. 어댑터는 **그 거래소에 없는 종목**
# 에도 예외 대신 빈 티커를 준다 — `trade_price` 가 None/0 이다. 그래서 예전에는
# 상장 폐지된 종목이 200 + `price: 0.0` 으로 나갔고, 화면은 그것을 **'0원'이라는
# 시세**로 그렸다(§178 가짜 데이터). 같은 종목의 호가창은 이미 사유와 함께 503
# 이었으므로, 한 화면 안에서 두 갈래가 서로 다른 말을 하고 있었다.
#
# ★2026-09-11 운영 실측(`api.krai.co.kr`)이 근거다★
#   ticker KRW-LTC ?exchange=bithumb  → **200 · price 0.0**   ← 이 자리
#   ticker KRW-LTC ?exchange=coinone  → **200 · price 0.0**
#   ticker KRW-LTC ?exchange=upbit    → 503 (업비트 갈래는 이미 정직했다)
#   orderbook LTC  ?exchange=bithumb  → 503 "…호가를 빈 채로 보냈습니다."
#   (KRW-LTC·KRW-FLOW·KRW-MATIC 는 업비트·빗썸·코인원 **세 곳 모두** 원화 마켓에
#    없다 — 각 거래소 공개 상장 목록으로 확인. MATIC 은 POL 로 바뀌었다.)
# ══════════════════════════════════════════════════════════════════════════════

class TestTickerNeverSellsZero:

    @staticmethod
    def _patch_adapter(monkeypatch, *, ticker=None, exc=None):
        """`get_crypto_exchange` 가 돌려주는 어댑터를 통째로 가짜로 바꾼다."""
        import app.adapters.crypto_factory as factory

        class _FakeAdapter:
            async def get_ticker(self, market):
                if exc is not None:
                    raise exc
                return ticker

            async def disconnect(self):
                return None

        monkeypatch.setattr(factory, "get_crypto_exchange", lambda *a, **kw: _FakeAdapter())

    @staticmethod
    def _ticker(price):
        return MagicMock(trade_price=price, change_rate=0.01, acc_trade_price_24h=1234.0)

    @pytest.mark.parametrize("exchange,label", [("bithumb", "빗썸"), ("coinone", "코인원")])
    @pytest.mark.parametrize("empty_price", [0, 0.0, None])
    def test_empty_price_is_503_not_zero_200(self, client, monkeypatch, exchange, label, empty_price):
        """★예전에는 여기서 ₩0 을 200 으로 줬다★ 없는 가격을 시세라고 하지 않는다."""
        self._patch_adapter(monkeypatch, ticker=self._ticker(empty_price))
        resp = client.get(f"/api/crypto/ticker/KRW-LTC?exchange={exchange}")
        assert resp.status_code == 503
        detail = resp.json()["detail"]
        assert label in detail            # 어느 거래소가 못 준 것인지 말한다
        assert "KRW-LTC" in detail        # 어느 종목인지 말한다
        assert "0원" in detail            # 왜 못 주는지 말한다

    @pytest.mark.parametrize("exchange", ["bithumb", "coinone"])
    def test_real_price_still_200(self, client, monkeypatch, exchange):
        """★정상 시세는 예전과 똑같이 200★ 사유 배선이 성공 경로를 바꾸지 않았다."""
        self._patch_adapter(monkeypatch, ticker=self._ticker(105_000_000.0))
        resp = client.get(f"/api/crypto/ticker/KRW-BTC?exchange={exchange}")
        assert resp.status_code == 200
        data = resp.json()
        assert data["price"] == 105_000_000.0
        assert data["symbol"] == "BTC"

    @pytest.mark.parametrize("exchange", ["bithumb", "coinone"])
    def test_negative_price_is_also_503(self, client, monkeypatch, exchange):
        """음수 가격도 시세가 아니다 — `> 0` 만 통과시킨다."""
        self._patch_adapter(monkeypatch, ticker=self._ticker(-1.0))
        resp = client.get(f"/api/crypto/ticker/KRW-LTC?exchange={exchange}")
        assert resp.status_code == 503

    def test_timeout_says_so(self, client, monkeypatch):
        """타임아웃은 '제한 시간 안에 응답하지 않았다' — 상장 폐지와 구분된다."""
        import httpx as _httpx
        self._patch_adapter(monkeypatch, exc=_httpx.ReadTimeout("timed out"))
        resp = client.get("/api/crypto/ticker/KRW-BTC?exchange=bithumb")
        assert resp.status_code == 503
        assert "제한 시간" in resp.json()["detail"]

    def test_exception_body_is_not_leaked(self, client, monkeypatch):
        """★예외 메시지 본문은 고객 화면에 나가지 않는다★ 호가 갈래와 같은 규칙이다."""
        self._patch_adapter(monkeypatch, exc=RuntimeError("https://api.bithumb.com/x?token=abc"))
        resp = client.get("/api/crypto/ticker/KRW-BTC?exchange=bithumb")
        assert resp.status_code == 503
        detail = resp.json()["detail"]
        assert "token=abc" not in detail
        assert "RuntimeError" in detail

    def test_exception_says_ticker_not_orderbook(self, client, monkeypatch):
        """시세 실패에 '호가' 라고 적지 않는다 — 고객이 보던 화면의 이름이어야 한다."""
        self._patch_adapter(monkeypatch, exc=RuntimeError("boom"))
        resp = client.get("/api/crypto/ticker/KRW-BTC?exchange=coinone")
        detail = resp.json()["detail"]
        assert "시세를 읽는 중" in detail
        assert "호가를 읽는 중" not in detail

    def test_orderbook_reason_wording_unchanged(self, client, monkeypatch):
        """호가 갈래의 사유 문장은 그대로다 — 공유 헬퍼로 바꾸면서 남의 말을 안 바꿨다."""
        import app.api.routes.crypto as crypto_mod
        exc = crypto_mod._orderbook_unavailable("bithumb", "빗썸가 KRW-LTC 호가를 빈 채로 보냈습니다.")
        assert exc.status_code == 503
        assert exc.detail == "코인 호가 연결 안 됨 (빗썸) — 빗썸가 KRW-LTC 호가를 빈 채로 보냈습니다."


# ──────────────────────────────────────────────────────────────────────────────
# 8. COIN_META — «고를 수 있는 줄»은 실제로 상장돼 있어야 한다
#
# `/api/crypto/markets` 가 이 표를 그대로 내보내고 데스크톱 코인 목록이 그것을
# 그린다. 2026-09-11 세 거래소(업비트·빗썸·코인원) 공개 상장 목록 전수 대조에서
# MATIC 은 POL 로 개명, LTC 는 세 곳 모두 원화 마켓 상장폐지로 확인됐다.
# 여기 다시 들어오면 고객은 눌러도 아무것도 안 나오는 줄을 보게 된다.
# ──────────────────────────────────────────────────────────────────────────────

# 세 거래소 원화 마켓 어디에도 없는 심볼(2026-09-11 실측).
DELISTED_KRW_SYMBOLS = ["MATIC", "LTC", "FLOW"]


class TestCoinMetaListed:
    def test_상장폐지_심볼이_없다(self):
        from app.api.routes.crypto import COIN_META
        for sym in DELISTED_KRW_SYMBOLS:
            assert sym not in COIN_META, f"{sym} 은 세 거래소 원화 마켓에 없다"

    def test_폴리곤은_POL_로_들어있다(self):
        from app.api.routes.crypto import COIN_META
        assert COIN_META.get("POL") == "폴리곤"

    def test_markets_응답에도_그대로_반영된다(self, client):
        resp = client.get("/api/crypto/markets")
        assert resp.status_code == 200
        syms = {c["symbol"] for c in resp.json()["coins"]}
        assert "POL" in syms
        assert syms.isdisjoint(DELISTED_KRW_SYMBOLS)
