"""백테스트 「앞 구간 / 뒤 구간」 의 MDD·샤프 — `engine.holdout_curve_stats`.

★왜 백엔드가 재는가★ 승률·평균·누적은 거래 목록만으로 갈라져 프론트가 재지만
(백엔드 0줄), MDD·샤프는 **봉 단위 자산곡선**에서 나오고 그 곡선은 응답에 실리지
않는다. 곡선을 실으면 셈이 파이썬·TS 두 벌이 되므로 여기서 재서 내려준다.

이 시험이 못박는 것 ::
  ⑴ 자른 자리가 **시각** 70:30 이다(봉 개수가 아니다 — 휴장으로 봉이 비면 어긋난다)
  ⑵ 스케일 불변 — 곡선을 통째로 곱해도 두 구간의 MDD·샤프가 한 자리도 안 바뀐다
     (그래서 「조각 시작을 1.0 으로 되돌릴지」 가 애초에 물음이 아니다)
  ⑶ 모르면 침묵한다(§178) — 날짜를 못 읽은 봉·한쪽이 빈 구간·봉 둘 미만은 **None**
  ⑷ 응답에 실리는 자리와 모양
"""
import pytest

from app.services.backtest.engine import (
    HOLDOUT_FRONT_RATIO,
    holdout_curve_stats,
    max_drawdown_pct,
    _sharpe,
)

# 10 영업일 · 뒤 구간에만 깊은 낙폭을 둔다(앞은 얕다).
DATES = [f"2026-01-{i:02d}" for i in range(1, 11)]
EQUITY = [1.00, 1.05, 1.03, 1.10, 1.12, 1.15, 1.14, 0.90, 0.95, 0.92]


def test_비율은_프론트와_같은_070이다():
    assert HOLDOUT_FRONT_RATIO == 0.7


def test_시각으로_자르고_그_날짜를_함께_내려준다():
    out = holdout_curve_stats(DATES, EQUITY, "1d")
    assert out is not None
    # 2026-01-01 ~ 2026-01-10 = 9일 · 70% = 6.3일 → 01-07
    assert out["split_date"] == "2026-01-07"


def test_구간별_MDD는_그_구간의_곡선으로_잰_값이다():
    out = holdout_curve_stats(DATES, EQUITY, "1d")
    assert out is not None
    # 자른 점은 01-07T07:12(= 01-01 + 9일*0.7)이라 **01-07 봉은 앞 구간**이다 —
    # 경계 봉이 어느 쪽인지는 프론트의 `at < splitAt` 과 같은 규칙이다.
    front, back = EQUITY[:7], EQUITY[7:]
    assert out["front"]["mdd_pct"] == max_drawdown_pct(front)
    assert out["back"]["mdd_pct"] == max_drawdown_pct(back)
    assert out["front"]["sharpe"] == _sharpe(front, "1d")
    assert out["back"]["sharpe"] == _sharpe(back, "1d")
    # ★뒤 구간이 더 깊다 — 이 화면이 보여 주려는 바로 그것★
    assert out["back"]["mdd_pct"] > out["front"]["mdd_pct"]


def test_봉_개수가_아니라_시각으로_자른다():
    """휴장으로 봉이 비면 개수 70% 와 시각 70% 가 어긋난다 — 시각을 쓴다."""
    dates = ["2026-01-01", "2026-01-02", "2026-01-03", "2026-03-01"]
    out = holdout_curve_stats(dates, [1.0, 1.1, 1.2, 1.3], "1d")
    assert out is not None
    # 개수로 잘랐다면 3번째 봉(01-03)이 경계인데, 시각으로는 2월 중순이다
    assert out["split_date"].startswith("2026-02")
    # 그래서 앞 구간에 봉 셋이 들어간다(개수 70% 라면 둘이다)
    assert out["front"]["mdd_pct"] == max_drawdown_pct([1.0, 1.1, 1.2])


def test_스케일_불변_정규화는_물음이_아니다():
    """곡선을 통째로 곱해도 두 구간의 MDD·샤프가 안 바뀐다.

    `max_drawdown_pct` 는 peak 대비 비율 · `_sharpe` 는 봉간 비율이라 그렇다.
    그래서 자른 조각의 시작을 1.0 으로 되돌릴지 **정할 일이 없다**.
    """
    base = holdout_curve_stats(DATES, EQUITY, "1d")
    scaled = holdout_curve_stats(DATES, [v * 7.3 for v in EQUITY], "1d")
    assert base == scaled


def test_날짜를_못_읽은_봉이_하나라도_있으면_통째로_침묵한다():
    bad = list(DATES)
    bad[4] = "언제인지 모름"
    assert holdout_curve_stats(bad, EQUITY, "1d") is None


@pytest.mark.parametrize(
    "dates, equity",
    [
        (["2026-01-01"], [1.0]),                      # 봉 하나
        ([], []),                                      # 봉 0개
        (["2026-01-01", "2026-01-01"], [1.0, 1.1]),    # 기간 폭 0 — 가를 자리가 없다
    ],
)
def test_가를_수_없으면_None_이다(dates, equity):
    assert holdout_curve_stats(dates, equity, "1d") is None


def test_주기를_모르면_샤프는_None_이고_MDD는_그대로_낸다():
    """연율화가 불명확한 주기에 샤프를 지어내지 않는다 — MDD 는 주기와 무관하다."""
    out = holdout_curve_stats(DATES, EQUITY, "5m")
    assert out is not None
    assert out["front"]["sharpe"] is None
    assert out["back"]["sharpe"] is None
    assert out["front"]["mdd_pct"] == max_drawdown_pct(EQUITY[:7])


def test_응답에_실린다_그리고_못_가른_회에는_칸이_없다():
    from app.services.backtest.engine import run_backtest

    # 오르락내리락하는 실캔들 60봉 — 조건 백테스트가 거래를 만든다.
    candles = []
    price = 1000.0
    for i in range(60):
        price = price * (1.03 if i % 3 else 0.97)
        candles.append({
            "date": f"2026-{(i // 28) + 1:02d}-{(i % 28) + 1:02d}",
            "open": price, "high": price * 1.01, "low": price * 0.99,
            "close": price, "volume": 1000.0,
        })
    out = run_backtest(
        candles,
        {"type": "strategy", "entry": {"type": "market"},
         "target_profit_pct": 2.0, "stop_loss_pct": 2.0},
        "1d",
    )
    assert out["status"] == "ok"
    hc = out["holdout_curve"]
    assert set(hc) == {"split_date", "front", "back"}
    assert set(hc["front"]) == {"mdd_pct", "sharpe"}
    assert isinstance(hc["front"]["mdd_pct"], float)

    # ★날짜가 없는 캔들로 돌리면 칸이 아예 없다★ 빈 값을 내려 「낙폭 0%」 로
    #   읽히게 하지 않는다 — 화면은 그 회에 0픽셀이다(§178).
    nodate = [dict(c, date="") for c in candles]
    out2 = run_backtest(
        nodate,
        {"type": "strategy", "entry": {"type": "market"},
         "target_profit_pct": 2.0, "stop_loss_pct": 2.0},
        "1d",
    )
    assert out2["status"] == "ok"
    assert "holdout_curve" not in out2
