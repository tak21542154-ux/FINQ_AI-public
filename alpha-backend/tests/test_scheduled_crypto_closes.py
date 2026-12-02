"""코인·글로벌 현물/선물에서 지표 예약매매가 영원히 발동하지 않던 문제 — 회귀 고정.

`_recent_closes` 는 stock·us_stock 만 FinanceDataReader 로 종가를 받고, 나머지
자산군은 `broker.get_candles`/`get_ohlcv`/`fetch_ohlcv` 를 찾았다. 그런데
**어떤 어댑터도 그 세 메서드를 구현하지 않는다**(실측 2026-08-27, `app/adapters/`
전 모듈 전 클래스 조회 0건). 그래서 crypto·spot·futures 는 항상 None 이 돌아갔고,
`_entry_met` 은 '지표 판정 보류' 로그만 남기고 **영원히 False** 였다 —
RSI·MACD·이동평균·볼린저를 진입 조건으로 건 예약매매가 한 번도 발동하지 못했다.

★어댑터 유무가 아니라 '종가가 조달되느냐' 를 고정한다★ 어댑터에 캔들 메서드가
생기든 안 생기든, 미리보기가 쓰는 일봉 경로(`_chart_impl`)로 종가가 와야 한다.
"""
from types import SimpleNamespace

import pytest

import app.engine.scheduled_strategy_engine as eng


class _NoCandleBroker:
    """실제 어댑터와 같다 — 캔들 메서드가 없다."""


def _chart_stub(closes):
    async def _impl(code, days, market):
        return {"code": code, "market": market, "available": True,
                "closes": closes[-days:], "dates": [], "source": "stub"}
    return _impl


def _patch_chart(monkeypatch, impl):
    import app.api.routes.paper_trading as pt
    monkeypatch.setattr(pt, "_chart_impl", impl)


@pytest.mark.parametrize("asset_class,symbol", [
    ("crypto", "KRW-BTC"),
    ("spot", "BTC/USDT"),
    ("futures", "BTC/USDT"),
])
@pytest.mark.asyncio
async def test_closes_arrive_for_crypto_and_global(asset_class, symbol, monkeypatch):
    """★수정 전에는 세 자산군 모두 None 이었다★"""
    full = [100.0 + i for i in range(200)]
    _patch_chart(monkeypatch, _chart_stub(full))

    got = await eng._recent_closes(_NoCandleBroker(), asset_class, symbol, n=140)

    assert got, f"{asset_class} 종가가 조달되지 않았다"
    assert len(got) == 141           # n+1 봉
    assert got[-1] == full[-1]       # 최신 봉이 마지막 — 순서가 뒤집히면 지표가 통째로 틀린다


@pytest.mark.parametrize("entry_type,entry_value", [
    ("rsi_below", 100),        # 100 이하 = 언제나 참 → 판정이 되기만 하면 True
    ("ma_cross_up", 120),      # 장기 MA — 종가가 부족하면 조용히 False 였다
])
@pytest.mark.asyncio
async def test_indicator_entry_is_judged_not_silently_skipped(
    entry_type, entry_value, monkeypatch
):
    """코인 전략도 지표 판정 자체가 이루어진다(보류로 삼키지 않는다)."""
    long_p = 120
    closes = [200.0 * (0.998 ** i) for i in range(long_p * 3 - 1)]
    closes.append(closes[-1] * 3.0)   # 마지막 봉에서 5일선이 120일선을 상향 돌파
    _patch_chart(monkeypatch, _chart_stub(closes))

    strategy = SimpleNamespace(
        entry_condition_type=entry_type, entry_value=entry_value,
        asset_class="crypto", symbol="KRW-BTC",
    )
    assert await eng._entry_met(strategy, _NoCandleBroker(), closes[-1]) is True


@pytest.mark.asyncio
async def test_adapter_candles_still_win_when_present(monkeypatch):
    """어댑터가 캔들을 주면 그것을 쓴다 — 기존 동작을 바꾸지 않는다."""
    called = {"chart": False}

    async def _boom(code, days, market):
        called["chart"] = True
        return {"available": False, "reason": "쓰이면 안 된다"}

    _patch_chart(monkeypatch, _boom)

    class _WithCandles:
        async def get_candles(self, symbol):
            return [{"close": 10.0 + i} for i in range(50)]

    got = await eng._recent_closes(_WithCandles(), "crypto", "KRW-BTC", n=40)
    assert got and got[-1] == 59.0
    assert called["chart"] is False


@pytest.mark.asyncio
async def test_no_daily_source_stays_honest(monkeypatch):
    """국내 선물·옵션은 일봉 소스가 없다 — 지어내지 않고 None(진입 보류)."""
    _patch_chart(monkeypatch, _chart_stub([1.0] * 200))
    assert await eng._recent_closes(_NoCandleBroker(), "kr_futures", "101W9000", n=40) is None


@pytest.mark.asyncio
async def test_unavailable_chart_returns_none(monkeypatch):
    """일봉이 안 오면 빈 값이 아니라 None — 절반짜리 시계열로 판정하지 않는다."""
    async def _unavailable(code, days, market):
        return {"available": False, "reason": "거래소 공개 일봉에 모두 실패"}

    _patch_chart(monkeypatch, _unavailable)
    assert await eng._recent_closes(_NoCandleBroker(), "spot", "BTC/USDT", n=40) is None
