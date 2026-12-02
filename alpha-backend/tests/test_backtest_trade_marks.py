# -*- coding: utf-8 -*-
"""레거시 백테스트(`/api/backtest/run`)가 **자르지 않은 표식**을 함께 싣는지.

왜 필요한가 — `trades` 는 표를 위해 `[:50]` 로 잘려 나간다. 잘린 목록으로 앞/뒤
구간을 가르면 두 구간의 합이 화면의 '총 거래수' 와 어긋나므로 화면은 통째로
물러났고, 그래서 **거래가 50건을 넘은 고객은 앞/뒤 비교를 아예 못 봤다.**
가르는 데 필요한 것은 진입 시점과 손익률 둘뿐이라, 그 둘만 전부 실어 보낸다.
"""
from app.api.routes.backtest import _trade_marks, _trade_rows, _TRADE_ROWS_MAX


def test_marks_cover_every_trade_not_just_the_first_fifty():
    trades = [{"date": f"2026-01-{i:02d}", "entry_date": "2026-01-01",
               "pnl_pct": 1.5, "price": 100, "qty": 1} for i in range(1, 29)] * 3
    assert len(trades) > 50, "이 테스트가 자르기를 재지 못한다"
    marks = _trade_marks(trades)
    assert len(marks) == len(trades)


def test_marks_carry_only_the_two_values_the_split_needs():
    marks = _trade_marks([
        {"date": "2026-03-02", "entry_date": "2026-02-01", "type": "sell_target",
         "price": 71_000, "qty": 10, "profit": 30_000, "pnl_pct": 4.28},
    ])
    assert marks == [{"entry_date": "2026-02-01", "pnl_pct": 4.28}]


def test_missing_entry_date_stays_none_and_is_not_invented():
    """§178 — 없는 진입일을 청산일로 채우지 않는다. 화면이 그것을 보고 물러난다."""
    marks = _trade_marks([{"date": "2026-03-02", "pnl_pct": 1.0}])
    assert marks == [{"entry_date": None, "pnl_pct": 1.0}]


def test_non_numeric_pnl_stays_none_and_is_not_zero_filled():
    """0 으로 채우면 그 거래가 조용히 '패' 로 세어진다(§178)."""
    assert _trade_marks([{"entry_date": "2026-02-01", "pnl_pct": None}]) == [
        {"entry_date": "2026-02-01", "pnl_pct": None}
    ]
    assert _trade_marks([{"entry_date": "2026-02-01", "pnl_pct": "4.2"}]) == [
        {"entry_date": "2026-02-01", "pnl_pct": None}
    ]
    # bool 은 파이썬에서 int 지만 손익률이 아니다.
    assert _trade_marks([{"entry_date": "2026-02-01", "pnl_pct": True}]) == [
        {"entry_date": "2026-02-01", "pnl_pct": None}
    ]


def test_odd_shapes_do_not_raise():
    assert _trade_marks(None) == []
    assert _trade_marks("nope") == []
    assert _trade_marks([None, 3]) == [
        {"entry_date": None, "pnl_pct": None},
        {"entry_date": None, "pnl_pct": None},
    ]


def test_route_ships_marks_uncut_next_to_the_cut_list():
    """라우트가 실제로 두 벌을 함께 내보내는지 — 표는 요청한 만큼, 표식은 전부."""
    import inspect
    from app.api.routes import backtest as mod
    src = inspect.getsource(mod.api_run_backtest)
    assert '"trades": result.trades[:_trade_rows(req.trade_rows)]' in src
    assert '"trade_marks": _trade_marks(' in src


def test_default_keeps_the_old_fifty_so_other_screens_do_not_change():
    """이 값을 안 보내는 화면(트레이닝 시스템)의 응답은 한 줄도 안 바뀐다."""
    from app.api.routes.backtest import BacktestRequest
    assert BacktestRequest().trade_rows == 50
    assert _trade_rows(50) == 50


def test_more_rows_are_honored_up_to_the_measured_ceiling():
    """730일 회차가 만들 수 있는 최대 거래수(약 494건)를 담을 수 있어야 한다."""
    assert _TRADE_ROWS_MAX >= 494
    assert _trade_rows(500) == 500
    assert _trade_rows(200) == 200


def test_absurd_requests_are_capped_not_obeyed():
    assert _trade_rows(10_000) == _TRADE_ROWS_MAX


def test_zero_or_negative_falls_back_instead_of_emptying_the_table():
    """0 을 그대로 쓰면 표가 비는데 총 거래수는 남아 화면이 틀린 말을 한다(§178)."""
    assert _trade_rows(0) == 50
    assert _trade_rows(-5) == 50


def test_odd_row_counts_do_not_raise():
    assert _trade_rows(None) == 50
    assert _trade_rows("500") == 50
    # bool 은 파이썬에서 int 지만 줄 수가 아니다.
    assert _trade_rows(True) == 50
