"""장기 MA 골든크로스 예약매매가 영원히 발동하지 않던 문제 — 회귀 고정.

`_recent_closes` 는 진입 조건이 무엇이든 **41봉**만 받아 왔다. 그런데 화면은
장기 MA 를 **5~120** 으로 받는다. 41봉으로 `sma(closes, 60)`·`sma(closes, 120)`
을 만들면 전부 ``None`` 이라 `_last2` 가 (None, None) 을 돌려주고, `ma_cross_up`
은 오류도 로그도 없이 **영원히 False** 가 된다.
미리보기는 앞쪽 140봉을 함께 받아(`scheduled_strategy._preview_real_candles` 의
warmup) 제대로 판정하므로, 고객은 "미리보기에선 걸렸는데 등록하니 안 걸린다" 를 겪는다.

★값이 아니라 '신호가 나오느냐' 를 고정한다★ 요청 봉 수를 숫자로 박으면 다음에
누가 봉 수를 줄여도 테스트만 고치고 넘어가게 된다. 여기서는 **장기 MA 기간별로
골든크로스 봉에서 실제로 True 가 나오는가**를 본다.
"""
import asyncio
from types import SimpleNamespace

import pytest

import app.engine.scheduled_strategy_engine as eng


def _series_with_golden_cross(long_p: int) -> list:
    """마지막 봉에서 5일선이 long_p 일선을 상향 돌파하는 종가 시계열.

    앞쪽은 완만한 하락(장기선을 위에 두고), 뒤쪽 며칠만 급반등시켜 단기선이
    장기선을 넘게 만든다.
    """
    n = long_p * 3
    closes = [200.0 * (0.998 ** i) for i in range(n - 1)]
    closes.append(closes[-1] * 3.0)      # 마지막 봉에서만 단기선이 장기선을 넘는다
    return closes


class _Feed:
    """`_recent_closes` 대역 — **요청한 봉 수만큼만** 준다(실제 조달과 같은 제약)."""

    def __init__(self, full: list):
        self.full = full
        self.asked: list = []

    async def __call__(self, broker, asset_class, symbol, n: int = 40):
        self.asked.append(n)
        return self.full[-(n + 1):]


def _strategy(long_p: float):
    return SimpleNamespace(
        entry_condition_type="ma_cross_up",
        entry_value=long_p,
        asset_class="stock",
        symbol="005930",
    )


@pytest.mark.parametrize("long_p", [20, 40, 60, 120])
def test_golden_cross_fires_at_every_long_period(long_p, monkeypatch):
    """★수정 전에는 60·120 이 실패한다★ 41봉으로는 장기선이 통째로 None 이었다."""
    full = _series_with_golden_cross(long_p)
    feed = _Feed(full)
    monkeypatch.setattr(eng, "_recent_closes", feed)

    ok = asyncio.run(eng._entry_met(_strategy(float(long_p)), None, full[-1]))

    assert ok is True, f"장기 MA {long_p}일 골든크로스가 판정되지 않았다"
    # 그 기간의 SMA 가 직전·현재 두 봉 모두 나올 만큼은 요청했어야 한다.
    assert feed.asked and feed.asked[0] + 1 >= long_p + 2


def test_short_data_is_declined_not_faked(monkeypatch, caplog):
    """봉이 모자라면 **False + 사유 로그** — 조용히 삼키지 않는다(§178)."""
    feed = _Feed([100.0 + i for i in range(50)])   # 120일선에는 턱없이 모자람
    monkeypatch.setattr(eng, "_recent_closes", feed)

    with caplog.at_level("INFO"):
        ok = asyncio.run(eng._entry_met(_strategy(120.0), None, 150.0))

    assert ok is False
    assert any("지표 판정 보류" in r.getMessage() for r in caplog.records)


def test_existing_conditions_keep_asking_for_40_bars(monkeypatch):
    """RSI·MACD·볼린저는 요청 봉 수가 바뀌지 않는다.

    Wilder 평활(RSI)·EMA(MACD) 는 시드가 요청 봉 수에 따라 달라진다 — 기존 고객의
    판정값을 바꾸지 않기 위해 40봉 요청을 유지한다.
    """
    for entry_type, ev in (("rsi_below", 30.0), ("macd_cross_up", 0.0), ("bb_lower", 0.0)):
        feed = _Feed([100.0 + (i % 7) for i in range(400)])
        monkeypatch.setattr(eng, "_recent_closes", feed)
        s = SimpleNamespace(entry_condition_type=entry_type, entry_value=ev,
                            asset_class="stock", symbol="005930")
        asyncio.run(eng._entry_met(s, None, 100.0))
        assert feed.asked == [40], f"{entry_type} 요청 봉 수가 바뀌었다: {feed.asked}"


def test_default_long_period_when_value_out_of_range(monkeypatch):
    """장기 MA 값이 5~120 밖이면 20 으로 떨어진다 — 그때도 신호가 나야 한다."""
    full = _series_with_golden_cross(20)
    feed = _Feed(full)
    monkeypatch.setattr(eng, "_recent_closes", feed)
    ok = asyncio.run(eng._entry_met(_strategy(999.0), None, full[-1]))
    assert ok is True
