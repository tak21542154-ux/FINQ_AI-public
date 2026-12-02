# -*- coding: utf-8 -*-
"""레거시 백테스트(`/api/backtest/run`)가 **앞/뒤 구간의 낙폭·샤프**를 싣는지.

왜 필요한가 — 승률·평균·누적은 프론트가 `trade_marks` 로 가른다. 그런데 최대낙폭·
샤프는 **봉 단위 자산곡선**에서만 나오는데(peak 대비 낙폭 · 봉간 수익률의 분산)
이 응답의 `daily_returns` 는 화면 곡선을 위해 **마지막 90 거래일만** 잘려 나간다 —
그 잘린 값으로 앞 구간을 재면 앞 구간이 통째로 사라진다. 그래서 자르기 전 곡선을
라우트에서 재서 숫자 넷만 싣는다(`_holdout_curve`).

이 결함이 고객에게 무엇이었나 — 매매화면 백테스트 모달과 트레이닝 시스템의
「앞 구간 / 뒤 구간」 상자에서 ⟪최대낙폭·샤프 두 칸이 언제나 비어 있었다⟫.
승률·누적이 멀쩡한데 뒤 구간에서만 낙폭이 깊어지는 규칙을 그 화면에서는 볼 수 없었다.
"""
from app.api.routes.backtest import _holdout_curve
from app.services.backtest.engine import HOLDOUT_FRONT_RATIO, holdout_curve_stats


def _bars(values, start_day=1):
    """`{"date","value"}` 꼴 — 엔진이 봉마다 적는 그 모양이다."""
    return [
        {"date": f"2026-01-{start_day + i:02d}", "value": v}
        for i, v in enumerate(values)
    ]


def test_curve_is_measured_over_the_untruncated_bars():
    """자르기 전 전 구간이 들어가야 앞 구간이 살아 있다."""
    bars = _bars([100, 120, 90, 130, 110, 140, 100, 150, 120, 160])
    out = _holdout_curve(bars)
    assert out is not None
    assert set(out) == {"split_date", "front", "back"}
    assert set(out["front"]) == {"mdd_pct", "sharpe"}
    assert out["front"]["mdd_pct"] > 0


def test_same_function_as_the_preview_modal_route():
    """★셈이 두 벌이 되면 두 백테스트가 조용히 갈린다★ — 같은 함수여야 한다."""
    bars = _bars([100, 120, 90, 130, 110, 140, 100, 150, 120, 160])
    direct = holdout_curve_stats([b["date"] for b in bars], [float(b["value"]) for b in bars], "1d")
    assert _holdout_curve(bars) == direct


def test_split_is_the_same_place_the_front_end_cuts():
    """자르는 자리는 **시각** 70:30 이고 프론트의 `splitDate` 와 같아야 한다."""
    assert HOLDOUT_FRONT_RATIO == 0.7
    bars = _bars([100 + i for i in range(11)])  # 01-01 ~ 01-11
    out = _holdout_curve(bars)
    assert out is not None
    # 01-01 + (01-11 - 01-01) * 0.7 = 01-08
    assert out["split_date"] == "2026-01-08"


def test_scale_of_the_curve_does_not_move_either_number():
    """MDD 는 peak 대비 비율 · 샤프는 봉간 비율이라 **스케일 불변**이다."""
    values = [100, 120, 90, 130, 110, 140, 100, 150, 120, 160]
    a = _holdout_curve(_bars(values))
    b = _holdout_curve(_bars([v * 7.3 for v in values]))
    assert a is not None and b is not None
    assert a == b


def test_silent_when_the_shape_is_not_what_we_can_read():
    """§178 — 반쪽만 내려보내면 화면이 「뒤 구간 낙폭 0%」 를 ⟪낙폭 없음⟫ 으로 읽는다."""
    assert _holdout_curve(None) is None
    assert _holdout_curve([]) is None
    assert _holdout_curve([{"date": "2026-01-01", "value": 100}]) is None  # 봉 하나
    assert _holdout_curve(_bars([100, 110]) + [None]) is None              # 줄 모양이 다르다
    assert _holdout_curve([{"value": 100}, {"value": 110}]) is None        # 날짜가 없다
    assert _holdout_curve([{"date": "", "value": 100}, {"date": "2026-01-02", "value": 110}]) is None
    assert _holdout_curve([{"date": "2026-01-01", "value": "100"},
                           {"date": "2026-01-02", "value": 110}]) is None  # 금액이 글자다
    assert _holdout_curve([{"date": "2026-01-01", "value": True},
                           {"date": "2026-01-02", "value": 110}]) is None  # bool 은 금액이 아니다


def test_silent_when_every_bar_is_the_same_day():
    """구간을 가를 수 없는 회 — 통째로 침묵이다(한쪽 구간이 빈다)."""
    bars = [{"date": "2026-01-01", "value": 100}, {"date": "2026-01-01", "value": 110}]
    assert _holdout_curve(bars) is None


def test_sharpe_is_annualised_as_daily_bars():
    """이 엔진은 FDR **일봉**으로 돈다 — 주기를 모르면 샤프가 null 로 나간다(§178)."""
    bars = _bars([100, 102, 101, 104, 103, 106, 105, 108, 107, 110])
    out = _holdout_curve(bars)
    assert out is not None
    assert out["front"]["sharpe"] is not None
    assert out["back"]["sharpe"] is not None
