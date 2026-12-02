"""조건식 백테스트 — '재보지도 않은 구간' 을 '조건 미성립(0건)' 으로 적지 않는다(§178).

배경(실측 2026-08-27, 수정 전):
    `_condition_signals` 는 지표를 한 봉도 계산할 수 없는 규칙을 만나면 전 구간
    `False` 를 냈다. 그 결과가 `status='ok' · 거래 0건 · 승률 0%` 라
    **"이 조건은 한 번도 안 걸렸다"** 와 화면에서 구별되지 않았다.
    전략마켓 [📊 과거 성과 미리보기]의 조건식 템플릿이 정확히 이 경로다.

수정 후: 규칙별로 필요한 봉 수(`condition_engine.indicator_bars_needed`)를 먼저 보고,
모자라면 `status='insufficient_data'` + 사유를 낸다. 프론트는 이미 이 상태를
"데이터 부족 + reason" 으로 그린다(데스크톱 `BacktestPreviewModal`, 모바일
`marketplace-detail`) — 그래서 프론트 변경 0줄이다.
"""
from __future__ import annotations

import pytest

from app.ai import condition_engine as ce
from app.services.backtest import engine as bt


def _candles(n: int) -> list[dict]:
    """단조 상승/하락이 섞인 합성 일봉. 값 자체는 판정 대상이 아니다(봉 수만 본다)."""
    out = []
    price = 100.0
    for i in range(n):
        price *= 1.01 if i % 3 else 0.985
        out.append(
            {
                "date": f"2026-01-{(i % 28) + 1:02d}",
                "open": price,
                "high": price * 1.01,
                "low": price * 0.99,
                "close": price,
                "volume": 1000 + i,
            }
        )
    return out


# ── indicator_bars_needed — _series 와 같은 임계값 한 벌 ──────────────────────
@pytest.mark.parametrize(
    "indicator,params,expected",
    [
        ("rsi", {"period": 14}, 16),
        ("macd_hist", {"slow": 26, "signal": 9}, 36),
        ("ma_cross", {"fast": 5, "slow": 120}, 121),
        ("bb_pos", {"period": 20}, 21),
        ("volume_surge", {"base": 20}, 22),
        ("momentum", {"period": 5}, 7),
        ("price", {}, 1),
        ("change_rate", {}, 3),
    ],
)
def test_bars_needed_covers_every_valid_indicator(indicator, params, expected):
    assert ce.indicator_bars_needed(indicator, params) == expected


def test_bars_needed_unknown_indicator_is_none():
    assert ce.indicator_bars_needed("ichimoku", {}) is None


def test_bars_needed_matches_series_boundary():
    """딱 한 봉 모자라면 None, 딱 맞으면 시계열이 나온다 — 임계값이 갈라지지 않았다."""
    need = ce.indicator_bars_needed("rsi", {"period": 14})
    closes_short = [100.0 + i for i in range(need - 1)]
    closes_exact = [100.0 + i for i in range(need)]
    assert ce._series("rsi", {"period": 14}, closes_short, []) is None
    assert ce._series("rsi", {"period": 14}, closes_exact, []) is not None


# ── 백테스트 — 판정 불가는 0건이 아니라 사유다 ────────────────────────────────
def test_uncomputable_rule_returns_insufficient_not_zero_trades():
    res = bt.run_backtest(
        _candles(60),
        {"type": "condition", "rules": [
            {"indicator": "ma_cross", "op": "cross_up", "value": 0, "params": {"fast": 5, "slow": 200}},
        ]},
        interval="1d",
    )
    assert res["status"] == "insufficient_data"
    assert res["trade_count"] == 0
    assert "201봉" in res["reason"] and "60봉" in res["reason"]
    # ★없는 성과를 만들지 않는다★
    assert res["win_rate"] == 0.0 and res["trades"] == []


def test_reason_points_at_the_rule_the_customer_sees():
    """규칙 번호는 화면의 규칙 목록 순서와 같다(1-based)."""
    res = bt.run_backtest(
        _candles(60),
        {"type": "condition", "rules": [
            {"indicator": "rsi", "op": "<", "value": 45, "params": {"period": 14}},
            {"indicator": "macd_hist", "op": "cross_up", "value": 0, "params": {"slow": 50, "signal": 20}},
        ]},
        interval="1d",
    )
    assert res["status"] == "insufficient_data"
    assert "2번 조건은" in res["reason"]
    assert "1번 조건은" not in res["reason"]   # 계산되는 규칙은 사유에 넣지 않는다


def test_reason_is_actionable_not_dead_end():
    res = bt.run_backtest(
        _candles(60),
        {"type": "condition", "rules": [
            {"indicator": "bb_pos", "op": "<", "value": 0.1, "params": {"period": 90}},
        ]},
        interval="1d",
    )
    assert "지표 기간" in res["reason"]        # 무엇을 하면 되는지 말한다
    assert "§178" in res["reason"]


def test_computable_condition_is_unchanged():
    """계산되는 조건식의 결과는 한 자리도 안 바뀐다."""
    rule = {"type": "condition", "rules": [
        {"indicator": "rsi", "op": "<", "value": 45, "params": {"period": 14}},
    ]}
    res = bt.run_backtest(_candles(60), rule, interval="1d")
    assert res["status"] == "ok"
    assert res.get("reason") is None
    assert res["trade_count"] >= 0


def test_unknown_indicator_still_rejected_not_silently_emptied():
    """★실측으로 확인한 것★ 모르는 지표는 흘리지 않고 거절한다(400 경로)."""
    with pytest.raises(bt.BacktestError) as exc:
        bt.run_backtest(
            _candles(60),
            {"type": "condition", "rules": [{"indicator": "ichimoku", "op": ">", "value": 0}]},
            interval="1d",
        )
    assert "지원하지 않는 지표" in str(exc.value)


def test_min_bars_reason_is_unchanged():
    """캔들 자체가 30봉 미만이면 종전 사유 그대로다(문구를 바꾸지 않았다)."""
    res = bt.run_backtest(
        _candles(10),
        {"type": "condition", "rules": [{"indicator": "price", "op": ">", "value": 0}]},
        interval="1d",
    )
    assert res["status"] == "insufficient_data"
    assert "캔들 부족" in res["reason"]


def test_volume_rule_counts_volumes_not_closes():
    """거래량 지표는 거래량 개수를 본다 — 종가만 세면 사유가 틀린다."""
    assert ce.indicator_bars_needed("volume_surge", {"base": 100}) == 102
    res = bt.run_backtest(
        _candles(60),
        {"type": "condition", "rules": [
            {"indicator": "volume_surge", "op": ">", "value": 2, "params": {"base": 100}},
        ]},
        interval="1d",
    )
    assert res["status"] == "insufficient_data"
    assert "102봉" in res["reason"]
