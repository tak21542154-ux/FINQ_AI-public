"""보유선(hold_line_pct)이 백테스트 미리보기에서 실제로 계산되는지 검증.

★왜 이 테스트가 있는가★ 전략 등록 폼의 [📊 과거 성과 미리보기]는 보유선을
**엔진에 보내지도 못했다.** 그래서 '목표가보유선 12%' 를 켜 둔 고객이 본 승률은
손절선 -1.5% 로 잘린 결과였고, 화면은 그 사실을 경고 한 줄로만 밝히고 있었다.
이제 엔진이 보유선을 직접 계산한다 — 실엔진
`scheduled_strategy_engine._check_exit_condition` 과 **같은 배타 규칙**이다
(보유선이 있으면 stop_loss 는 보지 않는다).
"""
import pytest

from app.services.backtest import engine as bt


def _candles(closes):
    """종가만 주면 고저를 종가로 붙인 일봉을 만든다(체결 판정이 종가로만 나게)."""
    return [
        {"date": f"2026-01-{i + 1:02d}", "open": c, "high": c, "low": c,
         "close": c, "volume": 1000}
        for i, c in enumerate(closes)
    ]


def _flat_then(drop_to, bars=40):
    """1봉째 진입(시장가) 후 계속 100 이다가 마지막 봉만 drop_to 로 떨어지는 캔들."""
    closes = [100.0] * (bars - 1) + [drop_to]
    return _candles(closes)


def _run(candles, **rule_extra):
    rule = {"type": "strategy", "entry": {"type": "market"},
            "target_profit_pct": 50.0, "stop_loss_pct": 3.0}
    rule.update(rule_extra)
    return bt.run_backtest(candles, rule)


# ── 보유선이 손절선을 대체한다 ────────────────────────────────────────────────
def test_보유선이_있으면_손절선보다_먼저_버틴다():
    """-5% 하락: 손절선(-3%)이면 잘리지만 보유선(-10%)이면 버텨야 한다."""
    candles = _flat_then(95.0)

    without = _run(candles)
    assert without["trades"][0]["exit_reason"] == "stop_loss"

    with_hold = _run(candles, hold_line_pct=10.0)
    # 보유선 -10% 에 안 닿았으므로 잘리지 않고 기간 말까지 간다.
    assert with_hold["trades"][0]["exit_reason"] == "period_end"
    assert with_hold["trades"][0]["pnl_pct"] == pytest.approx(-5.0, abs=1e-6)


def test_보유선에_닿으면_보유선_사유로_청산된다():
    candles = _flat_then(85.0)
    res = _run(candles, hold_line_pct=10.0)
    t = res["trades"][0]
    assert t["exit_reason"] == "hold_line_stop"
    # 청산가는 평단 × (1 - 보유선%) 이다 — 실엔진의 change_pct <= -보유선 과 같은 선.
    assert t["exit_price"] == pytest.approx(90.0, abs=1e-6)
    assert t["pnl_pct"] == pytest.approx(-10.0, abs=1e-6)


def test_보유선은_손절선이_더_넓어도_손절선을_보지_않는다():
    """보유선이 있으면 stop_loss 는 배타적으로 무시된다(실엔진과 같은 규칙)."""
    candles = _flat_then(85.0)
    res = _run(candles, hold_line_pct=10.0, stop_loss_pct=20.0)
    assert res["trades"][0]["exit_reason"] == "hold_line_stop"
    assert res["trades"][0]["exit_price"] == pytest.approx(90.0, abs=1e-6)


def test_보유선이_있어도_목표선은_그대로_작동한다():
    closes = [100.0] * 39 + [130.0]
    res = bt.run_backtest(_candles(closes), {
        "type": "strategy", "entry": {"type": "market"},
        "target_profit_pct": 20.0, "hold_line_pct": 10.0,
    })
    assert res["trades"][0]["exit_reason"] == "take_profit"


# ── 미지정이면 예전과 한 글자도 다르지 않다 ───────────────────────────────────
@pytest.mark.parametrize("raw", [None, 0, 0.0, ""])
def test_보유선_미지정이면_손절선_동작이_그대로다(raw):
    candles = _flat_then(95.0)
    base = _run(candles)
    same = _run(candles, hold_line_pct=raw)
    assert same["trades"] == base["trades"]
    assert same["win_rate"] == base["win_rate"]
    assert same["mdd_pct"] == base["mdd_pct"]


# ── 등록할 수 없는 보유선으로 성과를 만들지 않는다 ────────────────────────────
@pytest.mark.parametrize("bad", [0.05, 90.1, 200])
def test_등록범위_밖_보유선은_거절한다(bad):
    with pytest.raises(bt.BacktestError):
        _run(_flat_then(95.0), hold_line_pct=bad)


def test_숫자가_아닌_보유선은_거절한다():
    with pytest.raises(bt.BacktestError):
        _run(_flat_then(95.0), hold_line_pct="열")


def test_등록스키마와_같은_범위를_쓴다():
    """범위가 갈라지면 미리보기가 등록 못 하는 전략의 성과를 보여준다."""
    from app.api.routes.scheduled_strategy import ScheduledStrategyCreate

    field = ScheduledStrategyCreate.model_fields["hold_line_pct"]
    lo = next(m.ge for m in field.metadata if hasattr(m, "ge"))
    hi = next(m.le for m in field.metadata if hasattr(m, "le"))
    assert (lo, hi) == (bt.HOLD_LINE_MIN_PCT, bt.HOLD_LINE_MAX_PCT)


def test_음수로_보내도_같은_보유선으로_읽는다():
    """폼은 abs() 로 보내지만 -10 이 와도 아래로 10% 라는 뜻이다."""
    candles = _flat_then(85.0)
    assert (_run(candles, hold_line_pct=-10.0)["trades"]
            == _run(candles, hold_line_pct=10.0)["trades"])
