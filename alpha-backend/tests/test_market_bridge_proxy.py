"""market 라우터 — FDR(클라우드 안전) + OCX bridge 실호가 결합 + §178(무합성) 검증."""
import pytest
from fastapi import HTTPException

from app.api.routes import market


# ── 가짜 FinanceDataReader (네트워크 없이 결정적 테스트) ─────────────────────
class _ILoc:
    def __init__(self, rows):
        self._rows = rows

    def __getitem__(self, i):
        return self._rows[i]


class _DF:
    def __init__(self, rows):
        self._rows = rows
        self.columns = list(rows[0].keys()) if rows else []

    def __len__(self):
        return len(self._rows)

    def tail(self, n):
        return _DF(self._rows[-n:] if n else self._rows)

    @property
    def iloc(self):
        return _ILoc(self._rows)

    def iterrows(self):
        for i, row in enumerate(self._rows):
            yield (f"2026-06-{19 + i:02d}", row)


class _FDR:
    def __init__(self, rows):
        self._rows = rows

    def DataReader(self, *args, **kwargs):
        return _DF(list(self._rows))


ROWS = [
    {"Open": 70000, "High": 71000, "Low": 69500, "Close": 70500, "Volume": 1000},
    {"Open": 70500, "High": 72000, "Low": 70400, "Close": 71800, "Volume": 1200},
]


def _raise(*args, **kwargs):
    raise RuntimeError("no network")


@pytest.fixture(autouse=True)
def _no_cache(monkeypatch):
    # TTL 캐시 우회 — 매 호출 producer 실행
    monkeypatch.setattr(market, "_cached", lambda key, ttl, producer: producer())
    # 모듈 전역 상태 초기화 — 직전 테스트가 남긴 호가 스냅샷(_last_orderbook)·TTL 캐시(_cache)
    # 누수로 인한 테스트 순서 의존 제거. (get_orderbook 은 bridge 다운 시 _last_orderbook 스냅샷으로
    # 폴백하므로, 앞 테스트가 채운 스냅샷이 빈-호가 기대 테스트를 오염시킴)
    market._last_orderbook.clear()
    market._cache.clear()
    yield
    market._last_orderbook.clear()
    market._cache.clear()


def test_orderbook_uses_bridge_levels_no_synthesis(monkeypatch):
    monkeypatch.setattr(market, "_bridge_get", lambda path, params=None: {
        "ok": True,
        "asks": [{"price": 71000, "volume": 120}],
        "bids": [{"price": 70900, "volume": 210}],
        "currentPrice": 70950,
    })
    r = market.get_orderbook("005930", current_user=object())
    assert r.current_price == 70950
    assert r.asks[0].price == 71000 and r.asks[0].quantity == 120
    assert r.bids[0].quantity == 210


def test_orderbook_fdr_price_empty_book_when_no_source(monkeypatch):
    """§178: 줄 데가 **하나도 없으면** 호가는 빈 배열(합성 금지), 현재가만 FDR 폴백.

    ★2026-09-17 에 전제가 바뀌었다★ 종전 이 시험은 「bridge 가 없으면 호가는 빈 배열」
    이었다 — 그때는 호가를 브릿지에서만 가져왔기 때문이다. 이제는 브릿지가 없으면
    KIS 10호가를 쓴다(클라우드에는 브릿지가 영영 없다). 그래서 «비어야 한다» 를
    말하려면 KIS 까지 못 준다고 해 줘야 한다 — 그렇지 않으면 이 시험은 실제 KIS 망에
    나가 버린다(실제로 그렇게 깨졌다: 005930 의 진짜 10호가가 돌아왔다).

    지키는 것은 그대로다 — 줄 데가 없을 때 **지어내지 않는다.**
    """
    monkeypatch.setattr(market, "_bridge_get", lambda path, params=None: None)
    monkeypatch.setattr(market, "_fdr", lambda: _FDR(ROWS))
    monkeypatch.setattr("app.adapters.hantu_broker.fetch_orderbook",
                        lambda symbol: {"asks": [], "bids": [], "available": False,
                                        "notice": "KIS API 키 미설정"})
    r = market.get_orderbook("005930", current_user=object())
    assert r.current_price == 71800
    assert r.asks == [] and r.bids == []
    # 비었으면 «왜» 비었는지는 함께 간다 — 화면이 장 마감과 키 미설정을 가를 수 있어야 한다.
    assert r.orderbook_source == "none"
    assert "미설정" in (r.orderbook_notice or "")


def test_orderbook_503_when_bridge_and_fdr_both_down(monkeypatch):
    monkeypatch.setattr(market, "_bridge_get", lambda path, params=None: None)
    monkeypatch.setattr(market, "_fdr", _raise)
    # 이 시험이 보는 것은 «현재가가 없으면 503» 뿐이다 — KIS 실망에 나가지 않게 막는다.
    monkeypatch.setattr("app.adapters.hantu_broker.fetch_orderbook",
                        lambda symbol: {"asks": [], "bids": [], "available": False,
                                        "notice": "KIS API 키 미설정"})
    with pytest.raises(HTTPException) as exc:
        market.get_orderbook("005930", current_user=object())
    assert exc.value.status_code == 503


def test_chart_uses_fdr(monkeypatch):
    monkeypatch.setattr(market, "_fdr", lambda: _FDR(ROWS))
    r = market.get_chart("005930", period="1D", current_user=object())
    assert len(r) >= 1
    assert r[-1].close == 71800


def test_chart_falls_back_to_bridge_when_fdr_fails(monkeypatch):
    monkeypatch.setattr(market, "_fdr", _raise)
    monkeypatch.setattr(market, "_bridge_get", lambda path, params=None: {
        "ok": True,
        "candles": [{"date": "2026-06-22", "open": 1, "high": 2, "low": 1, "close": 2, "volume": 10}],
    })
    r = market.get_chart("005930", period="1D", current_user=object())
    assert len(r) == 1 and r[0].close == 2


def test_indices_uses_fdr(monkeypatch):
    monkeypatch.setattr(market, "_fdr", lambda: _FDR(ROWS))
    r = market.get_indices(current_user=object())
    assert r.kospi.value == 71800
    assert r.kosdaq.name == "KOSDAQ"
