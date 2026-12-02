"""레거시 백테스트(`/api/backtest/run`)가 **진입 시점**과 **전 구간**을 함께 싣는지.

왜 필요한가 — 화면은 전 구간을 뭉친 숫자 하나만 보여 줘서, 기준값을 만지다 과거에만
맞는 규칙이 나와도 의심할 근거가 없었다. 앞/뒤 구간을 가르려면 두 가지가 있어야 한다:
  · 거래마다의 **진입 시점**(청산일이 아니다 — 규칙이 판단을 내린 순간이 물음이다)
  · **자르기 전의** 전 구간(`daily_returns` 는 마지막 90 거래일만 내보낸다)
"""
from app.engine.backtester import StrategyParams, run_backtest, generate_mock_prices


def _params(**kw):
    base = dict(
        drop_rate=5.0, multiplier=1.0, max_rounds=4, target_rate=3.0,
        stop_loss=-10.0, hold_ratio=0.0, split_count=10, initial_amount=1_000_000,
    )
    base.update(kw)
    return StrategyParams(**base)


def _run():
    prices = generate_mock_prices(50_000, 400)
    return run_backtest(_params(), prices=prices)


def test_every_trade_carries_its_entry_date():
    result = _run()
    assert result.trades, "합성 일봉 400일에서 거래가 한 건도 안 났다 — 이 테스트가 무의미하다"
    for t in result.trades:
        assert "entry_date" in t, t
        assert t["entry_date"], t


def test_entry_date_is_not_the_exit_date_rule():
    """진입일은 청산일보다 앞서거나 같다. 청산일을 그대로 베껴 쓰면 이 잣대가 깨진다."""
    result = _run()
    assert any(t["entry_date"] < t["date"] for t in result.trades), (
        "모든 거래의 진입일이 청산일과 같다 — 청산일을 베껴 쓴 것과 구별되지 않는다"
    )
    for t in result.trades:
        assert t["entry_date"] <= t["date"], t


def test_entry_date_is_a_real_bar_date():
    """지어낸 날짜가 아니라 실제 일봉에 있는 날이어야 한다(§178)."""
    result = _run()
    bars = {d["date"] for d in result.daily_returns}
    for t in result.trades:
        assert t["entry_date"] in bars, t


def test_pnl_pct_still_present():
    """앞/뒤 구간의 승률은 이 값으로 센다 — 같이 있어야 한다."""
    result = _run()
    for t in result.trades:
        assert isinstance(t["pnl_pct"], (int, float)), t
