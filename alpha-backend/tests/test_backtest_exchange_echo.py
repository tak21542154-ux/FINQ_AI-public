"""test_backtest_exchange_echo.py — 결과가 «어느 거래소 캔들로 돌았는지» 를 말하는가

배경(조각 ᶜ·ᶜ¹·ᶜ² 가 만든 사실): 화면이 계좌의 거래소를 싣기 시작하면서, 같은 종목·
같은 전략인데 **계좌에 따라 다른 숫자**가 나오게 됐다(실측: 빗썸 BTC 200봉 95거래 vs
업비트 BTC 180봉 47거래). 그런데 응답에는 거래소가 없어서 화면이 그 사실을 적을 수
없었다 — 화면이 «제가 보낸 값» 을 적으면 두 자리에서 거짓이 된다(§178):
  ① 요청의 `exchange` 를 비운 회차 → 백엔드가 기본값(코인=업비트·선물=바이낸스)으로 돈다.
  ② `GET /strategy/{id}` 갈래 → 백엔드가 스스로 `exchange=None` 을 박는다(언제나 업비트).

이 파일이 못 박는 계약:
  ① 요청한 거래소를 그대로 에코한다.
  ② 비워 보낸 회차는 **실제로 돈** 기본값을 에코한다(요청을 되풀이하지 않는다).
  ③ 주식 갈래에는 칸이 아예 없다(거래소 개념이 이 경로에 없다 — 빈 문자열로 속이지 않는다).
  ④ 조회부의 폴백과 에코가 **같은 한 벌**에서 나온다(두 벌이면 화면이 거짓을 적는다).
  ⑤ 숫자는 한 값도 안 바뀐다.
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.test_backtest import candles_from_closes, uptrend


@pytest.fixture
def sim_client():
    from app.api.routes.backtest_engine import router
    app = FastAPI()
    app.include_router(router)
    return TestClient(app)


def _serve(monkeypatch, candles):
    import app.api.routes.backtest_engine as route_mod

    async def fake_fetch(req, days):
        return candles

    monkeypatch.setattr(route_mod, "_fetch_candles", fake_fetch)


def _post(client, **over):
    body = {
        "symbol": "BTC",
        "asset_class": "crypto",
        "rule": {"type": "strategy", "entry": {"type": "market"},
                 "target_profit_pct": 1.0, "stop_loss_pct": 50.0},
    }
    body.update(over)
    r = client.post("/api/backtest/simulate", json=body)
    assert r.status_code == 200, r.text
    return r.json()


# ── ①② 에코 ────────────────────────────────────────────────────────────────
class TestEcho:
    def test_echoes_requested_exchange(self, sim_client, monkeypatch):
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        assert _post(sim_client, exchange="bithumb")["exchange"] == "bithumb"

    def test_blank_request_echoes_the_default_that_actually_ran(self, sim_client, monkeypatch):
        """★여기가 핵심★ 화면은 아무것도 안 보냈다. 그래도 캔들은 업비트로 돌았다."""
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        assert _post(sim_client)["exchange"] == "upbit"

    def test_futures_default_is_binance_not_upbit(self, sim_client, monkeypatch):
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        assert _post(sim_client, asset_class="futures", symbol="BTCUSDT")["exchange"] == "binance"

    def test_case_and_space_are_normalized(self, sim_client, monkeypatch):
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        assert _post(sim_client, exchange=" Coinone ")["exchange"] == "coinone"


# ── ③ 주식 갈래는 칸이 없다 ─────────────────────────────────────────────────
class TestStockHasNoExchange:
    @pytest.mark.parametrize("ac", ["stock", "us_stock"])
    def test_no_exchange_key(self, sim_client, monkeypatch, ac):
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        body = _post(sim_client, asset_class=ac, symbol="005930")
        assert "exchange" not in body, "주식에 거래소를 적으면 화면이 없는 사실을 적는다"


# ── ④ 조회부와 같은 한 벌 ───────────────────────────────────────────────────
class TestSingleSourceOfTruth:
    def test_fetchers_use_the_same_resolver(self):
        """폴백이 두 벌이면 «업비트라고 적고 빗썸으로 도는» 회가 생긴다."""
        import inspect
        import app.api.routes.backtest_engine as route_mod

        for fn in (route_mod._fetch_crypto, route_mod._fetch_futures):
            assert "_resolved_exchange" in inspect.getsource(fn), fn.__name__

    def test_resolver_matches_documented_defaults(self):
        from app.api.routes.backtest_engine import _resolved_exchange
        assert _resolved_exchange("crypto", None) == "upbit"
        assert _resolved_exchange("futures", None) == "binance"
        assert _resolved_exchange("stock", None) is None
        assert _resolved_exchange("us_stock", "upbit") is None


# ── ⑤ 숫자는 안 바뀐다 ──────────────────────────────────────────────────────
class TestNumbersUnchanged:
    def test_same_numbers_with_and_without_exchange(self, sim_client, monkeypatch):
        _serve(monkeypatch, candles_from_closes(uptrend(120)))
        a = _post(sim_client)
        b = _post(sim_client, exchange="upbit")
        for k in ("trade_count", "win_rate", "total_return_pct", "mdd_pct"):
            assert a[k] == b[k]
