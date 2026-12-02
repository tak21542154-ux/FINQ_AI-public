"""코인 원화마켓 일봉 — 마지막까지 차트가 없던 자산군.

★근거(실측 2026-08-26)★ 5자산군 중 `crypto` 만 모의투자 차트에서 "이 자산군은
일봉 차트를 제공하지 않습니다" 로 떨어졌다. 그런데 업비트 `/v1/candles/days` 는
현재가·호가와 **같은 공개 API** 로 키 없이 준다(KRW-BTC/ETH/DOGE 180봉 확인).

★여기서 지키는 두 가지 함정★ 둘 다 실측으로 확인한 것이다.
  · 업비트는 **최신순**으로 준다 — 그대로 그리면 차트가 좌우로 뒤집힌다.
  · `count` 는 **200에서 조용히 잘린다** — 365를 물어도 200봉이 200 OK 로 온다.
    이어받지 않으면 '1년' 버튼이 6개월반짜리 차트를 1년이라고 보여준다.

★네트워크를 타지 않는다★ httpx.Client 를 monkeypatch 로 대신한다.
"""
from __future__ import annotations

from app.services import paper_market_crypto as pmc


def _candle(day: int, close: float) -> dict:
    """업비트 일봉 한 줄. 날짜가 클수록 최근이다.

    고가·저가는 **종가에 비례**로 만든다 — 원화마켓엔 0.1원짜리 코인이 있어
    상수로 빼면 저가가 음수가 되고, 그건 업비트가 주지 않는 값이다.
    """
    return {
        "candle_date_time_utc": f"2026-01-{day:02d}T00:00:00",
        "opening_price": close * 0.99, "high_price": close * 1.02,
        "low_price": close * 0.98, "trade_price": close,
        "candle_acc_trade_volume": 100.0 + day,
    }


class _FakeResp:
    def __init__(self, rows): self._rows = rows
    def raise_for_status(self): pass
    def json(self): return self._rows


def _stub(monkeypatch, pages, calls=None):
    """`pages` 를 순서대로 돌려주는 가짜 클라이언트."""
    seq = list(pages)

    class _Client:
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def get(self, url, params=None):
            if calls is not None:
                calls.append(dict(params or {}))
            return _FakeResp(seq.pop(0) if seq else [])

    monkeypatch.setattr(pmc.httpx, "Client", lambda **kw: _Client())


def test_최신순으로_온_봉을_과거순으로_뒤집는다(monkeypatch):
    """뒤집지 않으면 차트가 좌우 반전되어 상승장이 하락장으로 보인다."""
    _stub(monkeypatch, [[_candle(3, 300.0), _candle(2, 200.0), _candle(1, 100.0)]])

    got = pmc.daily_candles_sync("KRW-BTC", days=3)

    assert got is not None
    assert got["closes"] == [100.0, 200.0, 300.0], "최신순 그대로 나갔다"
    assert got["volumes"] == [101.0, 102.0, 103.0]
    assert got["source"] == "upbit_public"


def test_200을_넘으면_커서로_이어받는다(monkeypatch):
    """★조용히 잘린다★ 이어받지 않으면 '1년'이 200봉짜리 거짓말이 된다."""
    page1 = [_candle(31 - i, 1000.0 - i) for i in range(200)]
    page2 = [_candle(1, 500.0 + i) for i in range(60)]
    calls: list = []
    _stub(monkeypatch, [page1, page2], calls)

    got = pmc.daily_candles_sync("KRW-BTC", days=260)

    assert len(got["closes"]) == 260, "한 장만 받고 끝냈다"
    assert len(calls) == 2
    assert calls[0]["count"] == 200 and "to" not in calls[0]
    # 2장째는 1장의 가장 오래된 봉부터 이어받는다.
    assert calls[1]["to"] == page1[-1]["candle_date_time_utc"]
    assert calls[1]["count"] == 60


def test_커서가_안_움직이면_무한루프로_돌지_않는다(monkeypatch):
    """같은 장을 계속 주는 거래소를 만나도 요청이 폭주하면 안 된다."""
    same = [_candle(1, 100.0), _candle(1, 100.0)]
    calls: list = []
    _stub(monkeypatch, [same, same, same, same, same, same, same], calls)

    pmc.daily_candles_sync("KRW-BTC", days=900)

    assert len(calls) <= pmc._MAX_PAGES


def test_값이_빠진_봉은_0으로_메우지_않고_건너뛴다(monkeypatch):
    """0 으로 채우면 차트에 **없던 급락**이 생긴다(§178)."""
    bad = _candle(2, 200.0)
    bad["trade_price"] = 0
    _stub(monkeypatch, [[_candle(3, 300.0), bad, _candle(1, 100.0)]])

    got = pmc.daily_candles_sync("KRW-BTC", days=3)

    assert got["closes"] == [100.0, 300.0], "빈 봉이 0 으로 들어갔다"


def test_봉이_하나뿐이면_추세가_아니므로_None(monkeypatch):
    _stub(monkeypatch, [[_candle(1, 100.0)]])

    assert pmc.daily_candles_sync("KRW-BTC", days=180) is None


def test_업비트가_죽으면_지어내지_않고_None(monkeypatch):
    class _Boom:
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def get(self, *a, **kw): raise RuntimeError("HTTP 503")

    monkeypatch.setattr(pmc.httpx, "Client", lambda **kw: _Boom())

    assert pmc.daily_candles_sync("KRW-BTC", days=180) is None


def test_소수점을_반올림하지_않는다(monkeypatch):
    """원화마켓은 저가코인이 많다 — 0.1234 가 0 으로 뭉개지면 차트가 죽는다."""
    _stub(monkeypatch, [[_candle(2, 0.1234), _candle(1, 0.1111)]])

    got = pmc.daily_candles_sync("KRW-DOGE", days=2)

    assert got["closes"] == [0.1111, 0.1234]
