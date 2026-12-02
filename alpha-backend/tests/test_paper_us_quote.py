"""해외주식 시세 — Yahoo 가 주던 값이 전일 종가였던 문제.

★실측(2026-08-24 18:38)★ Yahoo AAPL 309.35 = KIS 가 주는 base(전일종가) 309.35 와
정확히 일치했고, KIS 의 last 는 310.73 이었다(2분 뒤 310.78 로 움직였고 거래량도
30,327 → 30,597 로 늘었다). 국내에서 FDR 일봉을 쓰던 것과 같은 구조다.

★네트워크를 타지 않는다★ KIS 응답을 monkeypatch 로 대신한다.
"""
from __future__ import annotations

import pytest

from app.services import paper_market_global as pmg

pytestmark = pytest.mark.real_market_hours

KIS_OK = {
    "price": 310.78, "prev_close": 309.35, "change_pct": 0.46, "volume": 30597.0,
    "open": 309.9, "high": 311.2, "low": 309.1, "exchange": "NAS",
    "available": True, "notice": "KIS 해외 시세(NAS)",
}


def fake_kis(monkeypatch, result, calls: list):
    """★가짜도 실제 시그니처를 따라야 한다★ 인자가 늘었는데 가짜가 안 받으면
    TypeError 가 나고, 그게 '기능이 깨졌다' 처럼 보인다."""
    import app.adapters.hantu_broker as hb

    def _f(symbol, exchange=None):
        calls.append((symbol, exchange))
        return result
    monkeypatch.setattr(hb, "fetch_overseas_quote", _f)


def fake_yahoo(monkeypatch, price, calls: list):
    import app.services.yahoo_quote as yq

    def _f(code):
        calls.append(code)
        return {"price": price, "ts": 0} if price else None
    monkeypatch.setattr(yq, "fetch_us_quote", _f)


@pytest.mark.asyncio
class TestSourcePreference:
    async def test_kis_wins_over_yahoo(self, monkeypatch):
        """★전일 종가보다 가까운 값을 쓴다★"""
        kis_calls, y_calls = [], []
        fake_kis(monkeypatch, KIS_OK, kis_calls)
        fake_yahoo(monkeypatch, 309.35, y_calls)
        snap = await pmg._us_stock_snapshot("AAPL")
        assert snap.last_price == 310.78
        assert snap.source.startswith("kis_overseas")
        assert y_calls == [], "KIS 로 됐는데 Yahoo 를 불렀다"
        assert kis_calls and kis_calls[0][0] == "AAPL"

    async def test_falls_back_to_yahoo(self, monkeypatch):
        """KIS 가 안 되면 Yahoo 로 내려간다 — 시세가 통째로 없어지면 안 된다."""
        fake_kis(monkeypatch, {"available": False, "price": 0.0}, [])
        fake_yahoo(monkeypatch, 309.35, [])
        snap = await pmg._us_stock_snapshot("AAPL")
        assert snap is not None
        assert snap.last_price == 309.35
        assert snap.source == "yahoo"

    async def test_both_fail_returns_none(self, monkeypatch):
        """둘 다 없으면 None — 값을 지어내지 않는다(§178)."""
        fake_kis(monkeypatch, {"available": False, "price": 0.0}, [])
        fake_yahoo(monkeypatch, None, [])
        assert await pmg._us_stock_snapshot("AAPL") is None


@pytest.mark.asyncio
class TestHonesty:
    async def test_kis_is_marked_live(self, monkeypatch):
        """★2026-10-29 장중 실측★ KIS 해외 시세가 Yahoo 실시간 체결가(2~12초 전)와 같이
        움직였다 — 15분 지연이 아니다. 실시간을 «지연» 이라 적으면 고객이 서비스를 못 믿는다."""
        fake_kis(monkeypatch, KIS_OK, [])
        snap = await pmg._us_stock_snapshot("AAPL")
        assert snap.delayed is False

    async def test_yahoo_fresh_trade_time_is_live(self, monkeypatch):
        import time as _t
        import app.services.yahoo_quote as yq
        fake_kis(monkeypatch, {"available": False, "price": 0.0}, [])
        monkeypatch.setattr(yq, "fetch_us_quote", lambda code: {"price": 309.35, "ts": _t.time() - 5})
        snap = await pmg._us_stock_snapshot("AAPL")
        assert snap.source == "yahoo" and snap.delayed is False

    async def test_yahoo_stale_or_missing_trade_time_is_delayed(self, monkeypatch):
        """체결시각이 없거나 오래되면(장 마감·지연 피드) 지연이라고 정직하게 말한다(§178)."""
        import time as _t
        import app.services.yahoo_quote as yq
        fake_kis(monkeypatch, {"available": False, "price": 0.0}, [])
        for ts in (0, _t.time() - 3600):
            monkeypatch.setattr(yq, "fetch_us_quote", lambda code, ts=ts: {"price": 309.35, "ts": ts})
            snap = await pmg._us_stock_snapshot("AAPL")
            assert snap.delayed is True

    async def test_no_orderbook_is_invented(self, monkeypatch):
        """이 TR 은 호가를 주지 않는다 — price ± 스프레드로 지어내지 않는다."""
        fake_kis(monkeypatch, KIS_OK, [])
        snap = await pmg._us_stock_snapshot("AAPL")
        assert snap.asks == () and snap.bids == ()
        assert snap.has_depth is False

    async def test_missing_fields_stay_none(self, monkeypatch):
        """조회 안 된 값을 0 으로 메우면 '보합·거래량 0' 이라는 거짓이 된다."""
        fake_kis(monkeypatch, {**KIS_OK, "change_pct": None, "volume": None,
                               "open": None}, [])
        snap = await pmg._us_stock_snapshot("AAPL")
        assert snap.change_pct is None
        assert snap.volume is None
        assert snap.open_price is None

    async def test_exchange_is_in_source(self, monkeypatch):
        """어느 거래소에서 받았는지 화면이 알 수 있어야 한다."""
        fake_kis(monkeypatch, {**KIS_OK, "exchange": "NYS"}, [])
        snap = await pmg._us_stock_snapshot("AAPL")
        assert snap.source == "kis_overseas_nys"


class TestKisParsing:
    def _run(self, monkeypatch, payloads):
        """payloads: 거래소 순서대로 돌려줄 응답 목록."""
        import app.adapters.hantu_broker as hb

        monkeypatch.setattr(hb, "_quote_keys", lambda: ("k", "s"))
        monkeypatch.setattr(hb, "_ensure_quote_token", lambda c: "tok")
        hb._overseas_excd.clear()
        seq = list(payloads)

        class _Res:
            def json(self):
                return seq.pop(0) if seq else {"rt_cd": "1", "msg1": "끝"}

        class _Client:
            def __init__(self, *a, **kw): pass
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def get(self, *a, **kw): return _Res()

        monkeypatch.setattr(hb.httpx, "Client", _Client)
        return hb.fetch_overseas_quote("AAPL")

    def test_parses_first_exchange(self, monkeypatch):
        out = self._run(monkeypatch, [{"rt_cd": "0", "output": {
            "last": "310.7300", "base": "309.3500", "rate": "+0.45", "tvol": "30327"}}])
        assert out["available"] is True
        assert out["price"] == 310.73
        assert out["prev_close"] == 309.35
        assert out["change_pct"] == 0.45
        assert out["exchange"] == "NAS"

    def test_tries_next_exchange(self, monkeypatch):
        """나스닥에 없으면 뉴욕을 본다 — 종목이 어디 상장인지 모른다."""
        out = self._run(monkeypatch, [
            {"rt_cd": "0", "output": {"last": "0"}},
            {"rt_cd": "0", "output": {"last": "55.5"}},
        ])
        assert out["available"] is True
        assert out["exchange"] == "NYS"

    def test_unknown_symbol_reports_reason(self, monkeypatch):
        out = self._run(monkeypatch, [
            {"rt_cd": "0", "output": {"last": "0"}},
            {"rt_cd": "0", "output": {"last": "0"}},
            {"rt_cd": "0", "output": {"last": "0"}},
        ])
        assert out["available"] is False
        assert "거래소" in out["notice"]

    def test_dash_fields_become_none(self, monkeypatch):
        out = self._run(monkeypatch, [{"rt_cd": "0", "output": {
            "last": "310.73", "rate": "-", "tvol": ""}}])
        assert out["available"] is True
        assert out["change_pct"] is None
        assert out["volume"] is None

    def test_missing_keys_reported(self, monkeypatch):
        import app.adapters.hantu_broker as hb
        for k, v, _m, _l in hb._QUOTE_KEY_CHAIN:
            monkeypatch.delenv(k, raising=False)
            monkeypatch.delenv(v, raising=False)
        out = hb.fetch_overseas_quote("AAPL")
        assert out["available"] is False
        assert "키 미설정" in out["notice"]


@pytest.mark.asyncio
class TestExchangeHint:
    """★종목 확장이 조회 비용을 3배로 늘리지 않게★ KIS 해외 시세는 거래소를
    모르면 NAS→NYS→AMS 를 순차로 두드린다. 상장목록이 알려주면 한 번에 맞는다.
    """

    async def test_exchange_from_listing_is_passed(self, monkeypatch):
        import app.services.us_stock_search as us

        calls: list = []
        fake_kis(monkeypatch, KIS_OK, calls)
        monkeypatch.setattr(us, "exchange_of", lambda code: "NYS")
        await pmg._us_stock_snapshot("BAC")
        assert calls and calls[0][1] == "NYS", "거래소 힌트를 넘기지 않았다"

    async def test_unknown_exchange_passes_none(self, monkeypatch):
        """모르면 None 을 넘긴다 — 틀린 거래소를 추측해 넣지 않는다."""
        import app.services.us_stock_search as us

        calls: list = []
        fake_kis(monkeypatch, KIS_OK, calls)
        monkeypatch.setattr(us, "exchange_of", lambda code: None)
        await pmg._us_stock_snapshot("AAPL")
        assert calls and calls[0][1] is None
